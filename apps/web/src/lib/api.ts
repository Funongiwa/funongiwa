import { PARAMS } from '@funongiwa/config';
import { ceilDiv, curveSpotPriceWei, floorPriceWei } from '@funongiwa/sdk/math';
import type {
  ActivityItem,
  Candle,
  CandleInterval,
  CreatorDashboard,
  EthUsdPrice,
  GlobalStats,
  Holder,
  LeaderboardKind,
  LeaderboardRow,
  PaginatedResponse,
  Portfolio,
  TokenDetail,
  TokenSort,
  TokenSummary,
} from '@funongiwa/sdk/types';

const isRailwayServer =
  typeof window === 'undefined' &&
  Boolean(process.env['RAILWAY_ENVIRONMENT'] || process.env['RAILWAY_SERVICE_ID']);
const isRemoteBrowser =
  typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';

const LIVE_TESTNET_API_FALLBACK = 'https://api-production-cdf9c643.up.railway.app';
const LIVE_TESTNET_WS_FALLBACK = 'wss://api-production-cdf9c643.up.railway.app/ws';

export const API_URL =
  process.env['NEXT_PUBLIC_API_URL'] ??
  (isRemoteBrowser || isRailwayServer ? LIVE_TESTNET_API_FALLBACK : 'http://127.0.0.1:4000');
export const WS_URL =
  process.env['NEXT_PUBLIC_WS_URL'] ??
  (isRemoteBrowser || isRailwayServer ? LIVE_TESTNET_WS_FALLBACK : 'ws://127.0.0.1:4000/ws');
export const IS_LOCAL_API = API_URL.includes('127.0.0.1') || API_URL.includes('localhost');

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }
  return (await res.json()) as T;
}

export async function listTokens(params: {
  sort: TokenSort;
  q?: string;
  cursor?: string;
  limit?: number;
}): Promise<PaginatedResponse<TokenSummary>> {
  const qs = new URLSearchParams({
    sort: params.sort,
    limit: String(params.limit ?? 24),
  });
  if (params.q) qs.set('q', params.q);
  if (params.cursor) qs.set('cursor', params.cursor);
  return fetchJson<PaginatedResponse<TokenSummary>>(`/v1/tokens?${qs.toString()}`);
}

export async function getTokenDetail(address: string): Promise<TokenDetail> {
  return fetchJson<TokenDetail>(`/v1/tokens/${address}`);
}

export async function getTokenCandles(
  address: string,
  interval: CandleInterval,
): Promise<Candle[]> {
  return fetchJson<Candle[]>(`/v1/tokens/${address}/candles?interval=${interval}`);
}

export async function getTokenHolders(address: string): Promise<Holder[]> {
  return fetchJson<Holder[]>(`/v1/tokens/${address}/holders`);
}

export async function getTokenActivity(address: string): Promise<ActivityItem[]> {
  return fetchJson<ActivityItem[]>(`/v1/tokens/${address}/activity`);
}

export async function getPortfolio(address: string): Promise<Portfolio> {
  return fetchJson<Portfolio>(`/v1/accounts/${address}/portfolio`);
}

export async function getCreatorDashboard(address: string): Promise<CreatorDashboard> {
  return fetchJson<CreatorDashboard>(`/v1/creators/${address}/dashboard`);
}

export async function getLeaderboard(kind: LeaderboardKind): Promise<LeaderboardRow[]> {
  return fetchJson<LeaderboardRow[]>(`/v1/leaderboards/${kind}`);
}

export async function getGlobalStats(): Promise<GlobalStats> {
  return fetchJson<GlobalStats>('/v1/stats/global');
}

export async function getEthUsdPrice(): Promise<EthUsdPrice> {
  return fetchJson<EthUsdPrice>('/v1/price/eth-usd');
}

export function isDemoTokenAddress(address: string): boolean {
  const lower = address.toLowerCase();
  return DEMO_TOKENS.some((tok) => tok.address.toLowerCase() === lower);
}

export async function uploadMetadata(formData: FormData): Promise<{
  metadataURI: string;
  metadataHash: `0x${string}`;
  imageURI: string;
}> {
  const res = await fetch(`${API_URL}/v1/metadata`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? 'Metadata upload failed');
  }
  return (await res.json()) as {
    metadataURI: string;
    metadataHash: `0x${string}`;
    imageURI: string;
  };
}

export async function subscribeNotifications(payload: {
  account: string;
  channel: 'telegram' | 'email' | 'push';
  target: string;
  categories: Array<'graduation' | 'health' | 'buyback' | 'rewards' | 'trades'>;
}): Promise<{ ok: boolean }> {
  const res = await fetch(`${API_URL}/v1/notifications/subscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('Subscription failed');
  }
  return (await res.json()) as { ok: boolean };
}

const DEMO_UNIT = PARAMS.GRAD_RAISE / 60n; // 0.1 ETH on prod, 0.0001 ETH on testnet
const TILE_POOL_ETH = DEMO_UNIT * 42n;
const TILE_POOL_TOK = 130_000_000n * PARAMS.WAD;
const TILE_VAULT_ETH = PARAMS.SEED_TIER_DEEP + (DEMO_UNIT * 265n) / 10n;
const TILE_PRICE = (TILE_POOL_ETH * PARAMS.WAD) / TILE_POOL_TOK;
const TILE_FLOOR = floorPriceWei(TILE_VAULT_ETH, PARAMS.CURVE_TOKENS);
const TILE_FLOOR_RATIO_BPS =
  TILE_PRICE > 0n ? Number((TILE_FLOOR * BigInt(PARAMS.BPS_DENOM)) / TILE_PRICE) : 0;

const CLDN_SOLD = 520_000_000n * PARAMS.WAD;
const CLDN_ETH_RES = ceilDiv(PARAMS.K, PARAMS.Y0 - CLDN_SOLD) - PARAMS.X0;
const CLDN_PRICE = curveSpotPriceWei(CLDN_ETH_RES, CLDN_SOLD);
const CLDN_FLOOR = floorPriceWei(PARAMS.SEED_TIER_STANDARD, CLDN_SOLD);

const CLAY_SOLD = 732_000_000n * PARAMS.WAD;
const CLAY_ETH_RES = ceilDiv(PARAMS.K, PARAMS.Y0 - CLAY_SOLD) - PARAMS.X0;
const CLAY_PRICE = curveSpotPriceWei(CLAY_ETH_RES, CLAY_SOLD);
const CLAY_FLOOR = floorPriceWei(PARAMS.SEED_TIER_DEEP, CLAY_SOLD);

export const DEMO_TOKENS: readonly TokenDetail[] = [
  {
    address: '0x1111111111111111111111111111111111111111',
    creator: '0x2222222222222222222222222222222222222222',
    name: 'Giwa Roof Tile',
    symbol: 'TILE',
    metadataUri: 'ipfs://bafkreidemo1',
    imageUrl: null,
    createdAt: 1_764_000_000,
    seedWei: PARAMS.SEED_TIER_DEEP.toString(),
    seedTier: 'deep',
    creatorAllocBps: 200,
    phase: 'graduated',
    healthState: 'Healthy',
    graduatedAt: 1_764_020_000,
    tokensSold: PARAMS.CURVE_TOKENS.toString(),
    ethReserve: '0',
    bondingProgressBps: 10000,
    poolEth: TILE_POOL_ETH.toString(),
    poolToken: TILE_POOL_TOK.toString(),
    vaultEth: TILE_VAULT_ETH.toString(),
    floorPriceWei: TILE_FLOOR.toString(),
    floorRatioBps: TILE_FLOOR_RATIO_BPS,
    lastPriceWei: TILE_PRICE.toString(),
    priceChange24hBps: 420,
    fdvWei: ((TILE_PRICE * 970_000_000n * PARAMS.WAD) / PARAMS.WAD).toString(),
    lastTradeAt: 1_764_900_000,
    holderCount: 184,
    volume24h: (DEMO_UNIT * 82n).toString(),
    trades24h: 216,
    retentionBps: 7600,
    trustScore: 86,
    trustGrade: 'A',
    description: 'Community roof-tile token with deep floor seed on Giwa.',
    links: { website: 'https://giwa.io' },
    contracts: {
      curve: '0x4444444444444444444444444444444444444444',
      pool: '0x5555555555555555555555555555555555555555',
      vault: '0x6666666666666666666666666666666666666666',
      vesting: '0x7777777777777777777777777777777777777777',
      rewards: '0x8888888888888888888888888888888888888888',
      health: '0x9999999999999999999999999999999999999999',
    },
    totalSupply: '970000000000000000000000000',
    circulatingSupply: PARAMS.CURVE_TOKENS.toString(),
    trust: {
      version: 'trust-v1',
      score: 86,
      grade: 'A',
      components: {
        floorRatio: 18,
        retention: 15.2,
        seedTier: 15,
        creatorConduct: 15,
        holderDistribution: 12.8,
        health: 10,
      },
      inputs: {
        floorRatio: 0.18,
        retentionBps: 7600,
        seedTier: 'deep',
        soldFraction: 0,
        top10Share: 0.21,
        healthState: 'Healthy',
      },
    },
    health: {
      state: 'Healthy',
      sinceTs: 1_764_020_000,
      daysToNextState: null,
      avgVol7Wei: (DEMO_UNIT * 19n).toString(),
      avgTraders7: 28,
      tvlWei: (TILE_POOL_ETH + TILE_VAULT_ETH).toString(),
      payoutPerTokenWei: null,
    },
    floor: {
      vaultEth: TILE_VAULT_ETH.toString(),
      floorPriceWei: TILE_FLOOR.toString(),
      floorRatioBps: TILE_FLOOR_RATIO_BPS,
      dailyCapLeftWei: (
        (TILE_VAULT_ETH * BigInt(PARAMS.REDEEM_DAILY_CAP_BPS)) /
        BigInt(PARAMS.BPS_DENOM)
      ).toString(),
    },
    vesting: {
      totalWei: '20000000000000000000000000',
      releasedWei: '4000000000000000000000000',
      releasableWei: '500000000000000000000000',
      startTs: 1_764_020_000,
      endTs: 1_764_020_000 + PARAMS.VESTING_DURATION,
    },
    creatorPanel: {
      address: '0x2222222222222222222222222222222222222222',
      displayName: 'Giwa Guild',
      verified: true,
      seedTier: 'deep',
      holdingsWei: '4000000000000000000000000',
      retentionBps: 7600,
      creatorFeeShareBps: 2280,
      accruedFeesWei: ((DEMO_UNIT * 14n) / 10n).toString(),
      claimedFeesWei: ((DEMO_UNIT * 28n) / 10n).toString(),
    },
  },
  {
    address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    creator: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    name: 'Celadon Cat',
    symbol: 'CLDN',
    metadataUri: 'ipfs://bafkreidemo2',
    imageUrl: null,
    createdAt: 1_764_850_000,
    seedWei: PARAMS.SEED_TIER_STANDARD.toString(),
    seedTier: 'standard',
    creatorAllocBps: 0,
    phase: 'active',
    healthState: 'PreBond',
    graduatedAt: null,
    tokensSold: CLDN_SOLD.toString(),
    ethReserve: CLDN_ETH_RES.toString(),
    bondingProgressBps: 6500,
    poolEth: '0',
    poolToken: '0',
    vaultEth: PARAMS.SEED_TIER_STANDARD.toString(),
    floorPriceWei: CLDN_FLOOR.toString(),
    floorRatioBps: 0,
    lastPriceWei: CLDN_PRICE.toString(),
    priceChange24hBps: 1240,
    fdvWei: ((CLDN_PRICE * 950_000_000n * PARAMS.WAD) / PARAMS.WAD).toString(),
    lastTradeAt: 1_764_905_000,
    holderCount: 64,
    volume24h: ((DEMO_UNIT * 372n) / 10n).toString(),
    trades24h: 89,
    retentionBps: 0,
    trustScore: null,
    trustGrade: null,
    description: 'Zero creator allocation bonding curve launch approaching graduation.',
    links: {},
    contracts: {
      curve: '0xcccccccccccccccccccccccccccccccccccccccc',
      pool: '0xdddddddddddddddddddddddddddddddddddddddd',
      vault: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      vesting: '0xffffffffffffffffffffffffffffffffffffffff',
      rewards: '0x1212121212121212121212121212121212121212',
      health: '0x1313131313131313131313131313131313131313',
    },
    totalSupply: '950000000000000000000000000',
    circulatingSupply: '520000000000000000000000000',
    trust: {
      version: 'trust-v1',
      score: null,
      grade: null,
      components: {
        floorRatio: 0,
        retention: 0,
        seedTier: 10,
        creatorConduct: 15,
        holderDistribution: 13.5,
        health: 0,
      },
      inputs: {
        floorRatio: 0,
        retentionBps: 0,
        seedTier: 'standard',
        soldFraction: 0,
        top10Share: 0.19,
        healthState: 'PreBond',
      },
    },
    health: {
      state: 'PreBond',
      sinceTs: 1_764_850_000,
      daysToNextState: null,
      avgVol7Wei: ((DEMO_UNIT * 372n) / 10n).toString(),
      avgTraders7: 64,
      tvlWei: (CLDN_ETH_RES + PARAMS.SEED_TIER_STANDARD).toString(),
      payoutPerTokenWei: null,
    },
    floor: {
      vaultEth: PARAMS.SEED_TIER_STANDARD.toString(),
      floorPriceWei: CLDN_FLOOR.toString(),
      floorRatioBps: 0,
      dailyCapLeftWei: '0',
    },
    vesting: {
      totalWei: '0',
      releasedWei: '0',
      releasableWei: '0',
      startTs: null,
      endTs: null,
    },
    creatorPanel: {
      address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      displayName: null,
      verified: false,
      seedTier: 'standard',
      holdingsWei: '0',
      retentionBps: 0,
      creatorFeeShareBps: 1500,
      accruedFeesWei: ((DEMO_UNIT * 55n) / 1000n).toString(),
      claimedFeesWei: '0',
    },
  },
  {
    address: '0x2222222222222222222222222222222222222222',
    creator: '0x2323232323232323232323232323232323232323',
    name: 'Seoul Clay',
    symbol: 'CLAY',
    metadataUri: 'ipfs://bafkreidemo3',
    imageUrl: null,
    createdAt: 1_764_890_000,
    seedWei: PARAMS.SEED_TIER_DEEP.toString(),
    seedTier: 'deep',
    creatorAllocBps: 100,
    phase: 'active',
    healthState: 'PreBond',
    graduatedAt: null,
    tokensSold: CLAY_SOLD.toString(),
    ethReserve: CLAY_ETH_RES.toString(),
    bondingProgressBps: 9150,
    poolEth: '0',
    poolToken: '0',
    vaultEth: PARAMS.SEED_TIER_DEEP.toString(),
    floorPriceWei: CLAY_FLOOR.toString(),
    floorRatioBps: 0,
    lastPriceWei: CLAY_PRICE.toString(),
    priceChange24hBps: 2840,
    fdvWei: ((CLAY_PRICE * 960_000_000n * PARAMS.WAD) / PARAMS.WAD).toString(),
    lastTradeAt: 1_764_905_900,
    holderCount: 142,
    volume24h: ((DEMO_UNIT * 549n) / 10n).toString(),
    trades24h: 174,
    retentionBps: 0,
    trustScore: null,
    trustGrade: null,
    description: 'Deep-seeded ceramic guild curve approaching its graduation mark.',
    links: {},
    contracts: {
      curve: '0x2424242424242424242424242424242424242424',
      pool: '0x2525252525252525252525252525252525252525',
      vault: '0x2626262626262626262626262626262626262626',
      vesting: '0x2727272727272727272727272727272727272727',
      rewards: '0x2828282828282828282828282828282828282828',
      health: '0x2929292929292929292929292929292929292929',
    },
    totalSupply: '960000000000000000000000000',
    circulatingSupply: '732000000000000000000000000',
    trust: {
      version: 'trust-v1',
      score: null,
      grade: null,
      components: {
        floorRatio: 0,
        retention: 0,
        seedTier: 15,
        creatorConduct: 15,
        holderDistribution: 12,
        health: 0,
      },
      inputs: {
        floorRatio: 0,
        retentionBps: 0,
        seedTier: 'deep',
        soldFraction: 0,
        top10Share: 0.24,
        healthState: 'PreBond',
      },
    },
    health: {
      state: 'PreBond',
      sinceTs: 1_764_890_000,
      daysToNextState: null,
      avgVol7Wei: ((DEMO_UNIT * 549n) / 10n).toString(),
      avgTraders7: 142,
      tvlWei: (CLAY_ETH_RES + PARAMS.SEED_TIER_DEEP).toString(),
      payoutPerTokenWei: null,
    },
    floor: {
      vaultEth: PARAMS.SEED_TIER_DEEP.toString(),
      floorPriceWei: CLAY_FLOOR.toString(),
      floorRatioBps: 0,
      dailyCapLeftWei: '0',
    },
    vesting: {
      totalWei: '10000000000000000000000000',
      releasedWei: '0',
      releasableWei: '0',
      startTs: null,
      endTs: null,
    },
    creatorPanel: {
      address: '0x2323232323232323232323232323232323232323',
      displayName: 'Ceramic Studio',
      verified: false,
      seedTier: 'deep',
      holdingsWei: '0',
      retentionBps: 0,
      creatorFeeShareBps: 1500,
      accruedFeesWei: ((DEMO_UNIT * 21n) / 100n).toString(),
      claimedFeesWei: '0',
    },
  },
];
