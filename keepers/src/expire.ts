import { PARAMS } from '@funongiwa/config';
import { bondingCurveAbi } from '@funongiwa/sdk/abi';
import type { Hex } from 'viem';
import type { ExecutionOutcome, SafeKeeperExecutor } from './lib/tx.js';

export interface ExpireCandidate {
  token: Hex;
  curve: Hex;
  phase: string;
  lastTradeAt: number;
}

export function isExpireEligible(c: ExpireCandidate, nowSec: number): boolean {
  if (c.phase !== 'active') return false;
  return nowSec >= c.lastTradeAt + PARAMS.EXPIRY_DAYS * PARAMS.SECONDS_PER_DAY;
}

export async function runExpireKeeper(
  candidates: readonly ExpireCandidate[],
  executor: SafeKeeperExecutor,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<Map<string, ExecutionOutcome>> {
  const results = new Map<string, ExecutionOutcome>();
  for (const c of candidates) {
    if (!isExpireEligible(c, nowSec)) continue;
    const out = await executor.simulateAndSend({
      tokenKey: `expire:${c.token}`,
      address: c.curve,
      abi: bondingCurveAbi,
      functionName: 'expire',
    });
    results.set(c.token, out);
  }
  return results;
}
