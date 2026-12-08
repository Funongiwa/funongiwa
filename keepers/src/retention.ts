import { retentionOracleAbi } from '@funongiwa/sdk/abi';
import type { Hex } from 'viem';
import { clampRetentionStep } from './lib/safety.js';
import type { ExecutionOutcome, SafeKeeperExecutor } from './lib/tx.js';

export interface RetentionCandidate {
  token: Hex;
  previousScoreBps: number | null;
  computedScoreBps: number;
  nextEpoch: number;
}

export async function runRetentionKeeper(
  oracleAddress: Hex,
  candidates: readonly RetentionCandidate[],
  publisherExecutor: SafeKeeperExecutor,
): Promise<
  Map<string, { outcome: ExecutionOutcome; publishedScoreBps: number; clamped: boolean }>
> {
  const results = new Map<
    string,
    { outcome: ExecutionOutcome; publishedScoreBps: number; clamped: boolean }
  >();

  for (const c of candidates) {
    const { scoreBps, clamped } = clampRetentionStep(c.previousScoreBps, c.computedScoreBps);
    if (clamped) {
      console.warn(
        `[retention-keeper] Clamped token=${c.token} candidate=${c.computedScoreBps} -> ${scoreBps}`,
      );
    }
    const outcome = await publisherExecutor.simulateAndSend({
      tokenKey: `retention:${c.token}`,
      address: oracleAddress,
      abi: retentionOracleAbi,
      functionName: 'publish',
      args: [c.token, scoreBps, c.nextEpoch],
    });
    results.set(c.token, { outcome, publishedScoreBps: scoreBps, clamped });
  }
  return results;
}
