import type { Abi, Account, Chain, Hex, PublicClient, Transport, WalletClient } from 'viem';
import { CircuitBreaker, NonceManager, PerTokenLock } from './safety.js';

export interface KeeperTxExecutorConfig {
  publicClient: PublicClient<Transport, Chain>;
  walletClient: WalletClient<Transport, Chain, Account>;
  maxGasPriceWei: bigint;
  dryRun: boolean;
}

export interface ExecutionOutcome {
  status: 'sent' | 'dry_run' | 'skipped_revert' | 'skipped_locked' | 'skipped_gas' | 'circuit_open';
  txHash?: Hex;
  reason?: string;
}

export class SafeKeeperExecutor {
  private readonly lock = new PerTokenLock();
  private readonly breaker = new CircuitBreaker(5);
  private readonly nonces: NonceManager;

  constructor(private readonly cfg: KeeperTxExecutorConfig) {
    this.nonces = new NonceManager(async () =>
      cfg.publicClient.getTransactionCount({ address: cfg.walletClient.account.address }),
    );
  }

  async simulateAndSend(params: {
    tokenKey: string;
    address: Hex;
    abi: Abi;
    functionName: string;
    args?: readonly unknown[];
  }): Promise<ExecutionOutcome> {
    if (this.breaker.isOpen()) {
      return {
        status: 'circuit_open',
        reason: 'Circuit breaker open after 5 consecutive failures',
      };
    }

    const res = await this.lock.runExclusive(
      params.tokenKey,
      async (): Promise<ExecutionOutcome> => {
        const gasPrice = await this.cfg.publicClient.getGasPrice();
        if (gasPrice > this.cfg.maxGasPriceWei) {
          return { status: 'skipped_gas', reason: `Gas price ${gasPrice} exceeds cap` };
        }

        try {
          await this.cfg.publicClient.simulateContract({
            address: params.address,
            abi: params.abi,
            functionName: params.functionName,
            args: params.args ?? [],
            account: this.cfg.walletClient.account,
          });
        } catch (err) {
          return {
            status: 'skipped_revert',
            reason: err instanceof Error ? err.message : 'Simulation reverted',
          };
        }

        if (this.cfg.dryRun) {
          this.breaker.recordSuccess();
          return { status: 'dry_run' };
        }

        try {
          const nonce = await this.nonces.allocate();
          const txHash = await this.cfg.walletClient.writeContract({
            address: params.address,
            abi: params.abi,
            functionName: params.functionName,
            args: params.args ?? [],
            nonce,
            account: this.cfg.walletClient.account,
            chain: this.cfg.walletClient.chain,
          });
          this.breaker.recordSuccess();
          return { status: 'sent', txHash };
        } catch (err) {
          this.nonces.reset();
          this.breaker.recordFailure();
          throw err;
        }
      },
    );

    return res ?? { status: 'skipped_locked', reason: 'Per-token lock held' };
  }
}
