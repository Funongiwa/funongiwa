import { PARAMS } from '@funongiwa/config';
import { buybackExecutorAbi } from '@funongiwa/sdk/abi';
import type { Hex } from 'viem';
import type { ExecutionOutcome, SafeKeeperExecutor } from './lib/tx.js';

export interface BuybackCandidate {
  token: Hex;
  phase: string;
  healthState: string;
  escrowWei: bigint;
  lastBuybackAt: number;
}

export function isBuybackEligible(c: BuybackCandidate, nowSec: number): boolean {
  if (c.phase !== 'graduated') return false;
  if (c.healthState !== 'Healthy' && c.healthState !== 'Watch' && c.healthState !== 'Warning') {
    return false;
  }
  if (c.escrowWei < PARAMS.BUYBACK_MIN_ESCROW) return false;
  if (c.lastBuybackAt > 0 && nowSec < c.lastBuybackAt + PARAMS.BUYBACK_INTERVAL) return false;
  return true;
}

export async function runBuybackKeeper(
  buybackExecutorAddress: Hex,
  candidates: readonly BuybackCandidate[],
  executor: SafeKeeperExecutor,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<Map<string, ExecutionOutcome>> {
  const results = new Map<string, ExecutionOutcome>();
  for (const c of candidates) {
    if (!isBuybackEligible(c, nowSec)) continue;
    const out = await executor.simulateAndSend({
      tokenKey: `buyback:${c.token}`,
      address: buybackExecutorAddress,
      abi: buybackExecutorAbi,
      functionName: 'execute',
      args: [c.token],
    });
    results.set(c.token, out);
  }
  return results;
}
