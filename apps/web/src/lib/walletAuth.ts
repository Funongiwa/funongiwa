import { toHex, type Address, type Chain } from 'viem';
import type { Connector } from 'wagmi';

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

/**
 * Ensures the connected wallet has authorized the active account and is on the expected chain
 * before sending a contract write transaction. Prevents EIP-1193 4100 ("method and/or account
 * has not been authorized") when SSR/cookie state restores a locked or switched account.
 */
export async function ensureAuthorizedWallet(
  connector: Connector | undefined,
  fallbackAccount: Address,
  expectedChain: Chain,
): Promise<Address> {
  if (!connector) return fallbackAccount;

  let provider: Eip1193Provider | undefined;
  try {
    provider = (await connector.getProvider()) as Eip1193Provider | undefined;
  } catch {
    return fallbackAccount;
  }
  if (!provider?.request) return fallbackAccount;

  let activeAccount: Address = fallbackAccount;

  // 1. Verify account authorization on the live EIP-1193 provider.
  try {
    const existing = (await provider.request({ method: 'eth_accounts' })) as string[] | undefined;
    const list = Array.isArray(existing) ? existing : [];
    const matched = list.find((a) => a.toLowerCase() === fallbackAccount.toLowerCase());

    if (matched) {
      activeAccount = matched as Address;
    } else {
      // Account is locked or switched since session restore — prompt wallet authorization.
      try {
        const requested = (await provider.request({ method: 'eth_requestAccounts' })) as
          string[] | undefined;
        const reqList = Array.isArray(requested) ? requested : [];
        const reqMatched = reqList.find((a) => a.toLowerCase() === fallbackAccount.toLowerCase());
        if (reqMatched) {
          activeAccount = reqMatched as Address;
        } else if (reqList[0]) {
          activeAccount = reqList[0] as Address;
        }
      } catch {
        // WalletConnect sessions may not support eth_requestAccounts; fall back to first live account.
        if (list[0]) {
          activeAccount = list[0] as Address;
        }
      }
    }
  } catch {
    // Non-standard provider; proceed with fallbackAccount.
  }

  // 2. Ensure the live provider is switched to the expected chain (adding Giwa Sepolia if missing).
  try {
    const liveChainHex = (await provider.request({ method: 'eth_chainId' })) as string | undefined;
    const liveChainId = typeof liveChainHex === 'string' ? Number.parseInt(liveChainHex, 16) : null;
    if (liveChainId !== null && !Number.isNaN(liveChainId) && liveChainId !== expectedChain.id) {
      const targetHex = toHex(expectedChain.id);
      try {
        await provider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: targetHex }],
        });
      } catch {
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: targetHex,
              chainName: expectedChain.name,
              nativeCurrency: expectedChain.nativeCurrency,
              rpcUrls: [...expectedChain.rpcUrls.default.http],
              ...(expectedChain.blockExplorers?.default.url
                ? { blockExplorerUrls: [expectedChain.blockExplorers.default.url] }
                : {}),
            },
          ],
        });
      }
    }
  } catch {
    // Let writeContractAsync surface any network rejection cleanly.
  }

  return activeAccount;
}
