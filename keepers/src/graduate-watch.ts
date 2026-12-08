import { PARAMS } from '@funongiwa/config';

export interface GraduationWatchToken {
  token: string;
  symbol: string;
  phase: string;
  ethReserveWei: bigint;
}

export interface GraduationAlert {
  token: string;
  symbol: string;
  progressBps: number;
}

export function findNearGraduation(
  tokens: readonly GraduationWatchToken[],
  thresholdBps = 8500,
): GraduationAlert[] {
  const alerts: GraduationAlert[] = [];
  for (const t of tokens) {
    if (t.phase !== 'active') continue;
    const progressBps = Number((t.ethReserveWei * BigInt(PARAMS.BPS_DENOM)) / PARAMS.GRAD_RAISE);
    if (progressBps >= thresholdBps) {
      alerts.push({ token: t.token, symbol: t.symbol, progressBps });
    }
  }
  return alerts;
}
