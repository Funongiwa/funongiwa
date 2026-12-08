import { healthMonitorAbi } from '@funongiwa/sdk/abi';
import type { Hex } from 'viem';
import type { ExecutionOutcome, SafeKeeperExecutor } from './lib/tx.js';

export interface FinalizeCandidate {
  token: Hex;
  health: Hex;
  healthState: string;
}

export async function runFinalizeKeeper(
  candidates: readonly FinalizeCandidate[],
  executor: SafeKeeperExecutor,
): Promise<Map<string, ExecutionOutcome>> {
  const results = new Map<string, ExecutionOutcome>();
  for (const c of candidates) {
    if (c.healthState !== 'WindDown') continue;
    const out = await executor.simulateAndSend({
      tokenKey: `finalize:${c.token}`,
      address: c.health,
      abi: healthMonitorAbi,
      functionName: 'finalize',
    });
    results.set(c.token, out);
  }
  return results;
}
