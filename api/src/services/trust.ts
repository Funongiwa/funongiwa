import { getSeedTier } from '@funongiwa/sdk/math';
import type { HealthState, TokenPhase, TrustBreakdown, TrustGrade } from '@funongiwa/sdk/types';

export interface TrustScoreInput {
  phase: TokenPhase;
  floorRatio: number; // floorPrice / lastPrice (0..infinity)
  retentionBps: number; // 0..10000
  seedWei: bigint;
  creatorAllocTokens: bigint;
  creatorBoughtTokens: bigint;
  creatorSoldTokens: bigint;
  top10Share: number; // 0..1 excluding pool, vault, vesting, curve
  healthState: HealthState;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function gradeFromScore(score: number): TrustGrade {
  if (score >= 80) return 'A';
  if (score >= 65) return 'B';
  if (score >= 50) return 'C';
  if (score >= 35) return 'D';
  return 'E';
}

/**
 * Computes the Section 7.4 composite Trust Score (0-100, formula `trust-v1`).
 * Pre-bond tokens return applicable components with `score: null` and `grade: null`.
 */
export function computeTrustScore(input: TrustScoreInput): TrustBreakdown {
  const seedTier = getSeedTier(input.seedWei);
  const seedPoints = seedTier === 'deep' ? 15 : seedTier === 'standard' ? 10 : 5;

  const creatorDenom = input.creatorAllocTokens + input.creatorBoughtTokens;
  const soldFraction =
    creatorDenom > 0n
      ? clamp(Number((input.creatorSoldTokens * 10000n) / creatorDenom) / 10000, 0, 1)
      : 0;
  const creatorConduct = round2(15 * (1 - soldFraction));

  const holderDistribution = round2(15 * clamp((0.6 - input.top10Share) / 0.45, 0, 1));

  const floorPoints =
    input.phase === 'active' ? 0 : round2(25 * Math.min(1, Math.max(0, input.floorRatio) / 0.25));
  const retentionPoints =
    input.phase === 'active' ? 0 : round2((20 * clamp(input.retentionBps, 0, 10000)) / 10000);

  const healthPoints =
    input.healthState === 'Healthy'
      ? 10
      : input.healthState === 'Watch'
        ? 6
        : input.healthState === 'Warning'
          ? 2
          : 0;

  const components = {
    floorRatio: floorPoints,
    retention: retentionPoints,
    seedTier: seedPoints,
    creatorConduct,
    holderDistribution,
    health: healthPoints,
  };

  if (input.phase === 'active') {
    return {
      version: 'trust-v1',
      score: null,
      grade: null,
      components,
      inputs: {
        floorRatio: input.floorRatio,
        retentionBps: input.retentionBps,
        seedTier,
        soldFraction,
        top10Share: input.top10Share,
        healthState: input.healthState,
      },
    };
  }

  const rawScore = Math.round(
    components.floorRatio +
      components.retention +
      components.seedTier +
      components.creatorConduct +
      components.holderDistribution +
      components.health,
  );
  const score = clamp(rawScore, 0, 100);

  return {
    version: 'trust-v1',
    score,
    grade: gradeFromScore(score),
    components,
    inputs: {
      floorRatio: input.floorRatio,
      retentionBps: input.retentionBps,
      seedTier,
      soldFraction,
      top10Share: input.top10Share,
      healthState: input.healthState,
    },
  };
}
