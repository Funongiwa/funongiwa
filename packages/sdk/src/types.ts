import { z } from 'zod';
import type { SeedTier } from './math/floor.js';

export const HexAddressSchema = z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid EVM address');
export type HexAddress = `0x${string}`;

export const DecimalStringSchema = z.string().regex(/^\d+$/, 'Must be an unsigned integer string');

export const TokenPhaseSchema = z.enum(['active', 'graduated', 'expired']);
export type TokenPhase = z.infer<typeof TokenPhaseSchema>;

export const HealthStateSchema = z.enum([
  'PreBond',
  'Healthy',
  'Watch',
  'Warning',
  'WindDown',
  'Closed',
  'Expired',
]);
export type HealthState = z.infer<typeof HealthStateSchema>;

export const HEALTH_STATE_BY_ENUM: readonly HealthState[] = [
  'PreBond',
  'Healthy',
  'Watch',
  'Warning',
  'WindDown',
  'Closed',
  'Expired',
] as const;

export const TrustGradeSchema = z.enum(['A', 'B', 'C', 'D', 'E']).nullable();
export type TrustGrade = z.infer<typeof TrustGradeSchema>;

export const CandleIntervalSchema = z.enum(['1m', '5m', '15m', '1h', '4h', '1d']);
export type CandleInterval = z.infer<typeof CandleIntervalSchema>;

export const TokenSortSchema = z.enum([
  'trending',
  'new',
  'graduating',
  'graduated',
  'trust',
  'winding',
]);
export type TokenSort = z.infer<typeof TokenSortSchema>;

export const LeaderboardKindSchema = z.enum(['launches', 'trust', 'retention']);
export type LeaderboardKind = z.infer<typeof LeaderboardKindSchema>;

export interface TrustComponents {
  floorRatio: number;
  retention: number;
  seedTier: number;
  creatorConduct: number;
  holderDistribution: number;
  health: number;
}

export interface TrustBreakdown {
  version: 'trust-v1';
  score: number | null;
  grade: TrustGrade;
  components: TrustComponents;
  inputs: {
    floorRatio: number;
    retentionBps: number;
    seedTier: SeedTier;
    soldFraction: number;
    top10Share: number;
    healthState: HealthState;
  };
}

export interface TokenLinks {
  x?: string;
  telegram?: string;
  website?: string;
}

export interface TokenSummary {
  address: string;
  creator: string;
  name: string;
  symbol: string;
  metadataUri: string;
  imageUrl: string | null;
  createdAt: number;
  seedWei: string;
  seedTier: SeedTier;
  creatorAllocBps: number;
  phase: TokenPhase;
  healthState: HealthState;
  graduatedAt: number | null;
  tokensSold: string;
  ethReserve: string;
  bondingProgressBps: number;
  poolEth: string;
  poolToken: string;
  vaultEth: string;
  floorPriceWei: string;
  floorRatioBps: number;
  lastPriceWei: string;
  priceChange24hBps: number;
  fdvWei: string;
  lastTradeAt: number;
  holderCount: number;
  volume24h: string;
  trades24h: number;
  retentionBps: number;
  trustScore: number | null;
  trustGrade: TrustGrade;
  hidden?: boolean;
  hiddenReason?: string | null;
}

export interface TokenDetail extends TokenSummary {
  description: string | null;
  links: TokenLinks;
  contracts: {
    curve: string;
    pool: string;
    vault: string;
    vesting: string;
    rewards: string;
    health: string;
  };
  totalSupply: string;
  circulatingSupply: string;
  trust: TrustBreakdown;
  health: {
    state: HealthState;
    sinceTs: number;
    daysToNextState: number | null;
    avgVol7Wei: string;
    avgTraders7: number;
    tvlWei: string;
    payoutPerTokenWei: string | null;
  };
  floor: {
    vaultEth: string;
    floorPriceWei: string;
    floorRatioBps: number;
    dailyCapLeftWei: string;
  };
  vesting: {
    totalWei: string;
    releasedWei: string;
    releasableWei: string;
    startTs: number | null;
    endTs: number | null;
  };
  creatorPanel: {
    address: string;
    displayName: string | null;
    verified: boolean;
    seedTier: SeedTier;
    holdingsWei: string;
    retentionBps: number;
    creatorFeeShareBps: number;
    accruedFeesWei: string;
    claimedFeesWei: string;
  };
}

export interface Trade {
  id: string;
  txHash: string;
  token: string;
  trader: string;
  isBuy: boolean;
  venue: 0 | 1;
  ethGross: string;
  tokenAmount: string;
  feeEth: string;
  priceWei: string;
  blockNumber: number;
  timestamp: number;
}

export interface Candle {
  bucket: number;
  open: string;
  high: string;
  low: string;
  close: string;
  volumeEth: string;
  trades: number;
}

export type HolderLabel = 'pool' | 'vault' | 'vesting' | 'curve' | 'creator' | 'health' | null;

export interface Holder {
  address: string;
  balance: string;
  shareBps: number;
  label: HolderLabel;
  firstSeenAt: number;
}

export type ActivityType =
  'buy' | 'sell' | 'redeem' | 'buyback' | 'state_change' | 'graduation' | 'expired';

export interface ActivityItem {
  id: string;
  type: ActivityType;
  txHash: string;
  token: string;
  actor: string | null;
  ethAmount: string | null;
  tokenAmount: string | null;
  actorHoldingBps?: number | null;
  fromState?: HealthState;
  toState?: HealthState;
  timestamp: number;
}

export interface PortfolioHolding {
  token: TokenSummary;
  balance: string;
  valueWei: string;
  redeemableWei: string;
  claimableRewardsWei: string;
  payoutClaimableWei: string;
  alert: string | null;
}

export interface Portfolio {
  account: string;
  totalValueWei: string;
  totalRedeemableWei: string;
  totalClaimableRewardsWei: string;
  holdings: PortfolioHolding[];
  recentActivity: ActivityItem[];
}

export interface CreatorTokenStats {
  token: TokenSummary;
  accruedFeesWei: string;
  claimedFeesWei: string;
  unearnedFeesToVaultWei: string;
  retentionBps: number;
  creatorFeeShareBps: number;
  healthState: HealthState;
  daysToNextState: number | null;
  vestedWei: string;
  unvestedWei: string;
}

export interface CreatorDashboard {
  creator: string;
  totalEarnedWei: string;
  totalClaimableWei: string;
  totalUnearnedToVaultWei: string;
  tokens: CreatorTokenStats[];
}

export interface LeaderboardRow {
  rank: number;
  token: TokenSummary;
  metricValue: string;
  metricLabel: string;
  rewardWei: string | null;
}

export interface GlobalStats {
  totalTokens: number;
  graduatedTokens: number;
  totalVolumeWei: string;
  volume24hWei: string;
  trades24h: number;
  totalVaultEthWei: string;
  totalPoolEthWei: string;
}

export interface EthUsdPrice {
  ethUsd: number | null;
  updatedAt: number;
  source: string;
}

export interface PublicConfig {
  chainId: number;
  paramsVersion: string;
  deployments: {
    protocolConfig: string;
    timelock: string;
    factory: string;
    feeSplitter: string;
    buybackExecutor: string;
    retentionOracle: string;
  };
}

export interface ModerationItem {
  token: string;
  status: 'visible' | 'hidden';
  reason: string | null;
  updatedBy: string;
  updatedAt: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

export interface WsMessage<T = unknown> {
  channel: string;
  type: string;
  id?: string;
  data: T;
}
