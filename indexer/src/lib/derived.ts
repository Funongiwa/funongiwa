import { PARAMS } from '@funongiwa/config';
import { floorPriceWei } from '@funongiwa/sdk/math';
import type { CandleInterval } from '@funongiwa/sdk/types';

export const CANDLE_INTERVAL_SECONDS: Readonly<Record<CandleInterval, number>> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

export const ALL_CANDLE_INTERVALS: readonly CandleInterval[] = [
  '1m',
  '5m',
  '15m',
  '1h',
  '4h',
  '1d',
] as const;

export function tradePriceWei(ethGross: bigint, tokenAmount: bigint): bigint {
  if (tokenAmount <= 0n) return 0n;
  return (ethGross * PARAMS.WAD) / tokenAmount;
}

export function fdvWei(priceWei: bigint, totalSupply: bigint): bigint {
  return (priceWei * totalSupply) / PARAMS.WAD;
}

export function candleBucket(timestampSeconds: number, interval: CandleInterval): number {
  const step = CANDLE_INTERVAL_SECONDS[interval];
  return Math.floor(timestampSeconds / step) * step;
}

export function utcDayBucket(timestampSeconds: number): number {
  return Math.floor(timestampSeconds / PARAMS.SECONDS_PER_DAY);
}

export function computeFloorMetrics(
  vaultEth: bigint,
  circulating: bigint,
  lastPriceWei: bigint,
): { floorPriceWei: bigint; floorRatioBps: number } {
  const floor = floorPriceWei(vaultEth, circulating);
  if (lastPriceWei <= 0n) {
    return { floorPriceWei: floor, floorRatioBps: 0 };
  }
  const ratioBps = Number((floor * BigInt(PARAMS.BPS_DENOM)) / lastPriceWei);
  return { floorPriceWei: floor, floorRatioBps: ratioBps };
}

export interface HolderDaySnapshot {
  holder: string;
  day: number;
  minBalance: bigint;
  endBalance: bigint;
}

export interface RetentionInput {
  nowTs: number;
  graduatedAt: number | null;
  circulating: bigint;
  excludedWallets: ReadonlySet<string>; // excluded contracts + creator + creator-linked wallets
  currentBalances: ReadonlyMap<string, bigint>;
  holderDays: readonly HolderDaySnapshot[];
}

/**
 * Computes retention score in basis points (0..10000) per Section 7.3:
 * - Returns 0 if token has been graduated for less than RETENTION_WINDOW_DAYS (30 days).
 * - For every non-excluded wallet, takes the minimum balance held across the full 30-day window.
 * - Divides sum of retained minimums by eligible circulating supply.
 */
export function computeRetentionBps(input: RetentionInput): number {
  if (!input.graduatedAt) return 0;
  const windowSeconds = PARAMS.RETENTION_WINDOW_DAYS * PARAMS.SECONDS_PER_DAY;
  if (input.nowTs - input.graduatedAt < windowSeconds) return 0;

  const endDay = utcDayBucket(input.nowTs);
  const startDay = endDay - PARAMS.RETENTION_WINDOW_DAYS + 1;

  // Group holder_days by lowercase holder address
  const byHolder = new Map<string, Map<number, HolderDaySnapshot>>();
  for (const snap of input.holderDays) {
    const h = snap.holder.toLowerCase();
    if (input.excludedWallets.has(h)) continue;
    let map = byHolder.get(h);
    if (!map) {
      map = new Map();
      byHolder.set(h, map);
    }
    map.set(snap.day, snap);
  }

  let excludedSupply = 0n;
  for (const [holder, bal] of input.currentBalances) {
    if (input.excludedWallets.has(holder.toLowerCase())) {
      excludedSupply += bal;
    }
  }
  const eligibleCirculating =
    input.circulating > excludedSupply ? input.circulating - excludedSupply : 0n;
  if (eligibleCirculating === 0n) return 0;

  let retainedSum = 0n;

  for (const [holder, currentBal] of input.currentBalances) {
    const h = holder.toLowerCase();
    if (input.excludedWallets.has(h) || currentBal <= 0n) continue;

    const snaps = byHolder.get(h);
    if (!snaps) continue;

    // Walk backwards/forwards across the 30-day window carrying forward last known endBalance
    // Find latest snapshot at or before startDay to know opening balance on startDay.
    let priorDay = -1;
    let runningBalance = 0n;
    for (const [d, s] of snaps) {
      if (d < startDay && d > priorDay) {
        priorDay = d;
        runningBalance = s.endBalance;
      }
    }

    let min30 = runningBalance;
    const hasStartBalance = priorDay !== -1 || snaps.has(startDay);
    if (!hasStartBalance) {
      // Wallet only acquired tokens after startDay, so its minimum during the 30-day window is 0
      continue;
    }

    for (let d = startDay; d <= endDay; d++) {
      const s = snaps.get(d);
      if (s) {
        if (d === startDay && priorDay === -1) {
          min30 = s.minBalance;
        } else if (s.minBalance < min30) {
          min30 = s.minBalance;
        }
        runningBalance = s.endBalance;
      } else if (runningBalance < min30) {
        min30 = runningBalance;
      }
    }

    if (min30 > 0n) {
      retainedSum += min30;
    }
  }

  const bps = Number((retainedSum * BigInt(PARAMS.BPS_DENOM)) / eligibleCirculating);
  return Math.min(PARAMS.BPS_DENOM, Math.max(0, bps));
}
