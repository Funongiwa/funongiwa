import { PARAMS } from '@funongiwa/config';
import { healthMonitorAbi } from '@funongiwa/sdk/abi';
import type { Hex } from 'viem';
import type { ExecutionOutcome, SafeKeeperExecutor } from './lib/tx.js';

export interface PokeCandidate {
  token: Hex;
  health: Hex;
  healthState: string;
  graduatedAt: number | null;
  lastPokeAt: number;
}

export function isPokeEligible(c: PokeCandidate, nowSec: number): boolean {
  if (!c.graduatedAt) return false;
  if (c.healthState !== 'Healthy' && c.healthState !== 'Watch' && c.healthState !== 'Warning') {
    return false;
  }
  const graceEnd = c.graduatedAt + PARAMS.GRACE_DAYS * PARAMS.SECONDS_PER_DAY;
  if (nowSec < graceEnd) return false;
  if (c.lastPokeAt > 0 && nowSec < c.lastPokeAt + PARAMS.POKE_COOLDOWN) return false;
  return true;
}

export async function runPokeKeeper(
  candidates: readonly PokeCandidate[],
  executor: SafeKeeperExecutor,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<Map<string, ExecutionOutcome>> {
  const results = new Map<string, ExecutionOutcome>();
  for (const c of candidates) {
    if (!isPokeEligible(c, nowSec)) continue;
    const out = await executor.simulateAndSend({
      tokenKey: `poke:${c.token}`,
      address: c.health,
      abi: healthMonitorAbi,
      functionName: 'poke',
    });
    results.set(c.token, out);
  }
  return results;
}
