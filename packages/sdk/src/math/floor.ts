import { PARAMS } from '@funongiwa/config';

const BPS_DENOM = BigInt(PARAMS.BPS_DENOM);

export interface FloorRedeemQuote {
  grossEth: bigint;
  ethOut: bigint;
  feeEth: bigint;
}

export type SeedTier = 'starter' | 'standard' | 'deep';

export function floorDenominator(circulating: bigint): bigint {
  return circulating > PARAMS.FLOOR_MIN_DENOM ? circulating : PARAMS.FLOOR_MIN_DENOM;
}

export function floorPriceWei(vaultEth: bigint, circulating: bigint): bigint {
  if (vaultEth <= 0n) return 0n;
  const denom = floorDenominator(circulating);
  return (vaultEth * PARAMS.WAD) / denom;
}

export function quoteFloorRedeem(
  vaultEth: bigint,
  circulating: bigint,
  tokens: bigint,
): FloorRedeemQuote {
  if (vaultEth <= 0n || tokens <= 0n) {
    return { grossEth: 0n, ethOut: 0n, feeEth: 0n };
  }
  const denom = floorDenominator(circulating);
  const grossEth = (tokens * vaultEth) / denom;
  const ethOut = (grossEth * BigInt(PARAMS.BPS_DENOM - PARAMS.REDEEM_FEE_BPS)) / BPS_DENOM;
  const feeEth = grossEth - ethOut;
  return { grossEth, ethOut, feeEth };
}

export function creatorShareBps(secondsSinceGraduation: number, retentionBps: number): number {
  const fixedWindowSeconds = PARAMS.CREATOR_FIXED_DAYS * PARAMS.SECONDS_PER_DAY;
  if (secondsSinceGraduation < fixedWindowSeconds) {
    return PARAMS.CREATOR_FIXED_BPS;
  }
  const raw = Math.floor((PARAMS.FEE_SPLIT_CREATOR_MAX_BPS * retentionBps) / PARAMS.BPS_DENOM);
  if (raw < PARAMS.CREATOR_MIN_BPS) return PARAMS.CREATOR_MIN_BPS;
  if (raw > PARAMS.FEE_SPLIT_CREATOR_MAX_BPS) return PARAMS.FEE_SPLIT_CREATOR_MAX_BPS;
  return raw;
}

export function getSeedTier(seedWei: bigint): SeedTier {
  if (seedWei >= PARAMS.SEED_TIER_DEEP) return 'deep';
  if (seedWei >= PARAMS.SEED_TIER_STANDARD) return 'standard';
  return 'starter';
}

export function estimatedGraduationFloorRatioBps(seedWei: bigint): number {
  const vaultAtGrad = seedWei + (PARAMS.GRAD_RAISE * BigInt(PARAMS.VAULT_SHARE_BPS)) / BPS_DENOM;
  const poolEthAtGrad = (PARAMS.GRAD_RAISE * BigInt(PARAMS.POOL_SHARE_BPS)) / BPS_DENOM;
  const poolPrice = (poolEthAtGrad * PARAMS.WAD) / PARAMS.POOL_TOKENS;
  const floor = floorPriceWei(vaultAtGrad, PARAMS.CURVE_TOKENS);
  if (poolPrice === 0n) return 0;
  return Number((floor * BPS_DENOM) / poolPrice);
}
