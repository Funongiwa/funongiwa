import type { Server as HttpServer } from 'node:http';
import { serve } from '@hono/node-server';
import { PARAMS } from '@funongiwa/config';
import { ceilDiv, curveSpotPriceWei, floorPriceWei } from '@funongiwa/sdk/math';
import { createApiApp } from './app.js';
import { MemoryCache, RedisCache } from './services/cache.js';
import { HttpIpfsPinner } from './services/ipfs.js';
import { MemoryApiRepository, PostgresApiRepository } from './services/repository.js';
import { computeTrustScore } from './services/trust.js';
import { RealtimeHub } from './ws.js';

const port = Number(process.env['PORT'] ?? '4000');
const chainId = Number(process.env['CHAIN_ID'] ?? '31337');
const databaseUrl = process.env['DATABASE_URL'];
const ponderSchema = process.env['PONDER_SCHEMA'] ?? 'public';
const redisUrl = process.env['REDIS_URL'];
const adminAuthSecret = process.env['ADMIN_AUTH_SECRET'] ?? 'dev-admin-secret';
const adminAllowlist = (process.env['ADMIN_ALLOWLIST_ADDRESSES'] ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const memRepo = new MemoryApiRepository();
if (!databaseUrl && process.env['API_SEED_DEMO'] === 'true') {
  seedDemoTokens(memRepo);
}
const repo = databaseUrl ? new PostgresApiRepository(databaseUrl, ponderSchema) : memRepo;
const cache = redisUrl ? new RedisCache(redisUrl) : new MemoryCache();
const pinner = new HttpIpfsPinner(process.env['IPFS_API_URL'], process.env['IPFS_API_KEY']);

function preBondCurveState(tokensSold: bigint, totalSupply: bigint, seedWei: bigint) {
  const ethReserve = ceilDiv(PARAMS.K, PARAMS.Y0 - tokensSold) - PARAMS.X0;
  const lastPriceWei = curveSpotPriceWei(ethReserve, tokensSold);
  const fdvWei = (lastPriceWei * totalSupply) / PARAMS.WAD;
  const bondingProgressBps = Number((tokensSold * 10000n) / PARAMS.CURVE_TOKENS);
  const floorWei = floorPriceWei(seedWei, tokensSold);
  return {
    tokensSold: tokensSold.toString(),
    ethReserve: ethReserve.toString(),
    bondingProgressBps,
    lastPriceWei: lastPriceWei.toString(),
    fdvWei: fdvWei.toString(),
    floorPriceWei: floorWei.toString(),
    tvlWei: (ethReserve + seedWei).toString(),
  };
}

function buildDemoCandles(basePrice: number) {
  const now = Math.floor(Date.now() / 1000);
  return Array.from({ length: 12 }).map((_, idx) => {
    const p = Math.round(basePrice * (0.9 + idx * 0.01));
    return {
      bucket: now - (12 - idx) * 900,
      open: String(p),
      high: String(Math.round(p * 1.03)),
      low: String(Math.round(p * 0.98)),
      close: String(Math.round(p * 1.015)),
      volumeEth: '250000000000000000',
      trades: 6 + idx,
    };
  });
}

function seedDemoTokens(target: MemoryApiRepository): void {
  const nowSec = Math.floor(Date.now() / 1000);
  const gradTrust = computeTrustScore({
    phase: 'graduated',
    floorRatio: 0.18,
    retentionBps: 7600,
    seedWei: PARAMS.SEED_TIER_DEEP,
    creatorAllocTokens: 20_000_000n * PARAMS.WAD,
    creatorBoughtTokens: 0n,
    creatorSoldTokens: 0n,
    top10Share: 0.21,
    healthState: 'Healthy',
  });
  target.seedToken(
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
      poolEth: '4200000000000000000',
      poolToken: '130000000000000000000000000',
      vaultEth: '4650000000000000000',
      floorPriceWei: '5812500000',
      floorRatioBps: 1800,
      lastPriceWei: '32307692307',
      priceChange24hBps: 420,
      fdvWei: '31338461537790000000',
      lastTradeAt: nowSec - 120,
      holderCount: 184,
      volume24h: '8200000000000000000',
      trades24h: 216,
      retentionBps: 7600,
      trustScore: gradTrust.score,
      trustGrade: gradTrust.grade,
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
      trust: gradTrust,
      health: {
        state: 'Healthy',
        sinceTs: 1_764_020_000,
        daysToNextState: null,
        avgVol7Wei: '1900000000000000000',
        avgTraders7: 28,
        tvlWei: '8850000000000000000',
        payoutPerTokenWei: null,
      },
      floor: {
        vaultEth: '4650000000000000000',
        floorPriceWei: '5812500000',
        floorRatioBps: 1800,
        dailyCapLeftWei: '465000000000000000',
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
        accruedFeesWei: '140000000000000000',
        claimedFeesWei: '280000000000000000',
      },
    },
    {
      candles: buildDemoCandles(32_307_692_307),
      holders: [
        {
          address: '0x5555555555555555555555555555555555555555',
          balance: PARAMS.POOL_TOKENS.toString(),
          shareBps: 1500,
          label: 'pool',
          firstSeenAt: 1_764_000_000,
        },
        {
          address: '0x2222222222222222222222222222222222222222',
          balance: '20000000000000000000000000',
          shareBps: 200,
          label: 'creator',
          firstSeenAt: 1_764_000_000,
        },
      ],
      activity: [
        {
          id: 'demo-trade-1',
          type: 'buy',
          txHash: '0x' + 'a'.repeat(64),
          token: '0x1111111111111111111111111111111111111111',
          actor: '0x3333333333333333333333333333333333333333',
          ethAmount: '250000000000000000',
          tokenAmount: '7738095238000000000000000',
          timestamp: nowSec - 120,
        },
      ],
    },
  );

  const preTrust = computeTrustScore({
    phase: 'active',
    floorRatio: 0,
    retentionBps: 0,
    seedWei: PARAMS.SEED_TIER_STANDARD,
    creatorAllocTokens: 0n,
    creatorBoughtTokens: 0n,
    creatorSoldTokens: 0n,
    top10Share: 0.19,
    healthState: 'PreBond',
  });
  const cldnCurve = preBondCurveState(
    520_000_000n * PARAMS.WAD,
    950_000_000n * PARAMS.WAD,
    PARAMS.SEED_TIER_STANDARD,
  );
  target.seedToken(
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
      tokensSold: cldnCurve.tokensSold,
      ethReserve: cldnCurve.ethReserve,
      bondingProgressBps: cldnCurve.bondingProgressBps,
      poolEth: '0',
      poolToken: '0',
      vaultEth: PARAMS.SEED_TIER_STANDARD.toString(),
      floorPriceWei: cldnCurve.floorPriceWei,
      floorRatioBps: 0,
      lastPriceWei: cldnCurve.lastPriceWei,
      priceChange24hBps: 1240,
      fdvWei: cldnCurve.fdvWei,
      lastTradeAt: nowSec - 90,
      holderCount: 64,
      volume24h: cldnCurve.ethReserve,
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
      circulatingSupply: cldnCurve.tokensSold,
      trust: preTrust,
      health: {
        state: 'PreBond',
        sinceTs: 1_764_850_000,
        daysToNextState: null,
        avgVol7Wei: cldnCurve.ethReserve,
        avgTraders7: 64,
        tvlWei: cldnCurve.tvlWei,
        payoutPerTokenWei: null,
      },
      floor: {
        vaultEth: PARAMS.SEED_TIER_STANDARD.toString(),
        floorPriceWei: cldnCurve.floorPriceWei,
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
        accruedFeesWei: '5500000000000000',
        claimedFeesWei: '0',
      },
    },
    {
      candles: buildDemoCandles(Number(cldnCurve.lastPriceWei)),
      holders: [
        {
          address: '0xcccccccccccccccccccccccccccccccccccccccc',
          balance: '280000000000000000000000000',
          shareBps: 2800,
          label: 'curve',
          firstSeenAt: 1_764_850_000,
        },
      ],
      activity: [
        {
          id: 'demo-trade-2',
          type: 'buy',
          txHash: '0x' + 'b'.repeat(64),
          token: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          actor: '0x4444444444444444444444444444444444444444',
          ethAmount: '100000000000000000',
          tokenAmount: '9968847352000000000000000',
          timestamp: nowSec - 90,
        },
      ],
    },
  );

  // 3. About to graduate (91.5%)
  const clayTrust = computeTrustScore({
    phase: 'active',
    floorRatio: 0,
    retentionBps: 0,
    seedWei: PARAMS.SEED_TIER_DEEP,
    creatorAllocTokens: 10_000_000n * PARAMS.WAD,
    creatorBoughtTokens: 0n,
    creatorSoldTokens: 0n,
    top10Share: 0.24,
    healthState: 'PreBond',
  });
  const clayCurve = preBondCurveState(
    732_000_000n * PARAMS.WAD,
    960_000_000n * PARAMS.WAD,
    PARAMS.SEED_TIER_DEEP,
  );
  target.seedToken(
    {
      address: '0x2222222222222222222222222222222222222222',
      creator: '0x2323232323232323232323232323232323232323',
      name: 'Seoul Clay',
      symbol: 'CLAY',
      metadataUri: 'ipfs://bafkreidemo3',
      imageUrl: null,
      createdAt: nowSec - 14_400,
      seedWei: PARAMS.SEED_TIER_DEEP.toString(),
      seedTier: 'deep',
      creatorAllocBps: 100,
      phase: 'active',
      healthState: 'PreBond',
      graduatedAt: null,
      tokensSold: clayCurve.tokensSold,
      ethReserve: clayCurve.ethReserve,
      bondingProgressBps: clayCurve.bondingProgressBps,
      poolEth: '0',
      poolToken: '0',
      vaultEth: PARAMS.SEED_TIER_DEEP.toString(),
      floorPriceWei: clayCurve.floorPriceWei,
      floorRatioBps: 0,
      lastPriceWei: clayCurve.lastPriceWei,
      priceChange24hBps: 2840,
      fdvWei: clayCurve.fdvWei,
      lastTradeAt: nowSec - 45,
      holderCount: 142,
      volume24h: clayCurve.ethReserve,
      trades24h: 174,
      retentionBps: 0,
      trustScore: null,
      trustGrade: null,
      description: 'Deep-seeded ceramic guild curve approaching its 6 ETH graduation mark.',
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
      circulatingSupply: clayCurve.tokensSold,
      trust: clayTrust,
      health: {
        state: 'PreBond',
        sinceTs: nowSec - 14_400,
        daysToNextState: null,
        avgVol7Wei: clayCurve.ethReserve,
        avgTraders7: 142,
        tvlWei: clayCurve.tvlWei,
        payoutPerTokenWei: null,
      },
      floor: {
        vaultEth: PARAMS.SEED_TIER_DEEP.toString(),
        floorPriceWei: clayCurve.floorPriceWei,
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
        accruedFeesWei: '21000000000000000',
        claimedFeesWei: '0',
      },
    },
    { candles: buildDemoCandles(Number(clayCurve.lastPriceWei)) },
  );

  // 4. Graduated Healthy Trust B (74)
  const sunhTrust = computeTrustScore({
    phase: 'graduated',
    floorRatio: 0.145,
    retentionBps: 6100,
    seedWei: PARAMS.SEED_TIER_STANDARD,
    creatorAllocTokens: 15_000_000n * PARAMS.WAD,
    creatorBoughtTokens: 0n,
    creatorSoldTokens: 0n,
    top10Share: 0.27,
    healthState: 'Healthy',
  });
  target.seedToken(
    {
      address: '0x3333333333333333333333333333333333333333',
      creator: '0x3434343434343434343434343434343434343434',
      name: 'Hanok Sun',
      symbol: 'SUNH',
      metadataUri: 'ipfs://bafkreidemo4',
      imageUrl: null,
      createdAt: nowSec - 864_000,
      seedWei: PARAMS.SEED_TIER_STANDARD.toString(),
      seedTier: 'standard',
      creatorAllocBps: 150,
      phase: 'graduated',
      healthState: 'Healthy',
      graduatedAt: nowSec - 820_000,
      tokensSold: PARAMS.CURVE_TOKENS.toString(),
      ethReserve: '0',
      bondingProgressBps: 10000,
      poolEth: '3850000000000000000',
      poolToken: '140000000000000000000000000',
      vaultEth: '3180000000000000000',
      floorPriceWei: '3975000000',
      floorRatioBps: 1450,
      lastPriceWei: '27500000000',
      priceChange24hBps: 680,
      fdvWei: '26537500000000000000',
      lastTradeAt: nowSec - 320,
      holderCount: 98,
      volume24h: '4150000000000000000',
      trades24h: 112,
      retentionBps: 6100,
      trustScore: sunhTrust.score,
      trustGrade: sunhTrust.grade,
      description: 'Courtyard architecture collective trading in its protocol-owned Giwa pool.',
      links: {},
      contracts: {
        curve: '0x3535353535353535353535353535353535353535',
        pool: '0x3636363636363636363636363636363636363636',
        vault: '0x3737373737373737373737373737373737373737',
        vesting: '0x3838383838383838383838383838383838383838',
        rewards: '0x3939393939393939393939393939393939393939',
        health: '0x3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a',
      },
      totalSupply: '965000000000000000000000000',
      circulatingSupply: PARAMS.CURVE_TOKENS.toString(),
      trust: sunhTrust,
      health: {
        state: 'Healthy',
        sinceTs: nowSec - 820_000,
        daysToNextState: null,
        avgVol7Wei: '1150000000000000000',
        avgTraders7: 19,
        tvlWei: '7030000000000000000',
        payoutPerTokenWei: null,
      },
      floor: {
        vaultEth: '3180000000000000000',
        floorPriceWei: '3975000000',
        floorRatioBps: 1450,
        dailyCapLeftWei: '318000000000000000',
      },
      vesting: {
        totalWei: '15000000000000000000000000',
        releasedWei: '1500000000000000000000000',
        releasableWei: '250000000000000000000000',
        startTs: nowSec - 820_000,
        endTs: nowSec - 820_000 + PARAMS.VESTING_DURATION,
      },
      creatorPanel: {
        address: '0x3434343434343434343434343434343434343434',
        displayName: 'Hanok Works',
        verified: false,
        seedTier: 'standard',
        holdingsWei: '1500000000000000000000000',
        retentionBps: 6100,
        creatorFeeShareBps: 1830,
        accruedFeesWei: '62000000000000000',
        claimedFeesWei: '95000000000000000',
      },
    },
    { candles: buildDemoCandles(27_500_000_000) },
  );

  // 5. Fresh new launch (14% bonding)
  const kilnTrust = computeTrustScore({
    phase: 'active',
    floorRatio: 0,
    retentionBps: 0,
    seedWei: PARAMS.MIN_SEED,
    creatorAllocTokens: 0n,
    creatorBoughtTokens: 0n,
    creatorSoldTokens: 0n,
    top10Share: 0.34,
    healthState: 'PreBond',
  });
  const kilnCurve = preBondCurveState(
    112_000_000n * PARAMS.WAD,
    950_000_000n * PARAMS.WAD,
    PARAMS.MIN_SEED,
  );
  target.seedToken(
    {
      address: '0x4444444444444444444444444444444444444444',
      creator: '0x4545454545454545454545454545454545454545',
      name: 'Kiln Spark',
      symbol: 'KILN',
      metadataUri: 'ipfs://bafkreidemo5',
      imageUrl: null,
      createdAt: nowSec - 1_800,
      seedWei: PARAMS.MIN_SEED.toString(),
      seedTier: 'starter',
      creatorAllocBps: 0,
      phase: 'active',
      healthState: 'PreBond',
      graduatedAt: null,
      tokensSold: kilnCurve.tokensSold,
      ethReserve: kilnCurve.ethReserve,
      bondingProgressBps: kilnCurve.bondingProgressBps,
      poolEth: '0',
      poolToken: '0',
      vaultEth: PARAMS.MIN_SEED.toString(),
      floorPriceWei: kilnCurve.floorPriceWei,
      floorRatioBps: 0,
      lastPriceWei: kilnCurve.lastPriceWei,
      priceChange24hBps: 4500,
      fdvWei: kilnCurve.fdvWei,
      lastTradeAt: nowSec - 20,
      holderCount: 29,
      volume24h: kilnCurve.ethReserve,
      trades24h: 34,
      retentionBps: 0,
      trustScore: null,
      trustGrade: null,
      description:
        'Freshly launched bonding curve with zero creator allocation and 0.1 ETH vault seed.',
      links: {},
      contracts: {
        curve: '0x4646464646464646464646464646464646464646',
        pool: '0x4747474747474747474747474747474747474747',
        vault: '0x4848484848484848484848484848484848484848',
        vesting: '0x4949494949494949494949494949494949494949',
        rewards: '0x4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a',
        health: '0x4b4b4b4b4b4b4b4b4b4b4b4b4b4b4b4b4b4b4b4b',
      },
      totalSupply: '950000000000000000000000000',
      circulatingSupply: kilnCurve.tokensSold,
      trust: kilnTrust,
      health: {
        state: 'PreBond',
        sinceTs: nowSec - 1_800,
        daysToNextState: null,
        avgVol7Wei: kilnCurve.ethReserve,
        avgTraders7: 29,
        tvlWei: kilnCurve.tvlWei,
        payoutPerTokenWei: null,
      },
      floor: {
        vaultEth: PARAMS.MIN_SEED.toString(),
        floorPriceWei: kilnCurve.floorPriceWei,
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
        address: '0x4545454545454545454545454545454545454545',
        displayName: null,
        verified: false,
        seedTier: 'starter',
        holdingsWei: '0',
        retentionBps: 0,
        creatorFeeShareBps: 1500,
        accruedFeesWei: '1260000000000000',
        claimedFeesWei: '0',
      },
    },
    { candles: buildDemoCandles(Number(kilnCurve.lastPriceWei)) },
  );

  // 6. Watch state (Winding down tab)
  const embrTrust = computeTrustScore({
    phase: 'graduated',
    floorRatio: 0.312,
    retentionBps: 2400,
    seedWei: PARAMS.MIN_SEED,
    creatorAllocTokens: 40_000_000n * PARAMS.WAD,
    creatorBoughtTokens: 0n,
    creatorSoldTokens: 15_000_000n * PARAMS.WAD,
    top10Share: 0.44,
    healthState: 'Watch',
  });
  target.seedToken(
    {
      address: '0x5555555555555555555555555555555555555555',
      creator: '0x5656565656565656565656565656565656565656',
      name: 'Drift Ember',
      symbol: 'EMBR',
      metadataUri: 'ipfs://bafkreidemo6',
      imageUrl: null,
      createdAt: nowSec - 5_400_000,
      seedWei: PARAMS.MIN_SEED.toString(),
      seedTier: 'starter',
      creatorAllocBps: 400,
      phase: 'graduated',
      healthState: 'Watch',
      graduatedAt: nowSec - 5_350_000,
      tokensSold: PARAMS.CURVE_TOKENS.toString(),
      ethReserve: '0',
      bondingProgressBps: 10000,
      poolEth: '1620000000000000000',
      poolToken: '152000000000000000000000000',
      vaultEth: '2650000000000000000',
      floorPriceWei: '3312500000',
      floorRatioBps: 3120,
      lastPriceWei: '10657894736',
      priceChange24hBps: -840,
      fdvWei: '10551315788640000000',
      lastTradeAt: nowSec - 18_000,
      holderCount: 53,
      volume24h: '40000000000000000',
      trades24h: 2,
      retentionBps: 2400,
      trustScore: embrTrust.score,
      trustGrade: embrTrust.grade,
      description:
        'Low-activity pool currently in Watch health state; floor vault redemption remains open.',
      links: {},
      contracts: {
        curve: '0x5757575757575757575757575757575757575757',
        pool: '0x5858585858585858585858585858585858585858',
        vault: '0x5959595959595959595959595959595959595959',
        vesting: '0x5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a',
        rewards: '0x5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b5b',
        health: '0x5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c',
      },
      totalSupply: '990000000000000000000000000',
      circulatingSupply: PARAMS.CURVE_TOKENS.toString(),
      trust: embrTrust,
      health: {
        state: 'Watch',
        sinceTs: nowSec - 5 * 86400,
        daysToNextState: 9,
        avgVol7Wei: '30000000000000000',
        avgTraders7: 2,
        tvlWei: '4270000000000000000',
        payoutPerTokenWei: null,
      },
      floor: {
        vaultEth: '2650000000000000000',
        floorPriceWei: '3312500000',
        floorRatioBps: 3120,
        dailyCapLeftWei: '265000000000000000',
      },
      vesting: {
        totalWei: '40000000000000000000000000',
        releasedWei: '25000000000000000000000000',
        releasableWei: '1200000000000000000000000',
        startTs: nowSec - 5_350_000,
        endTs: nowSec - 5_350_000 + PARAMS.VESTING_DURATION,
      },
      creatorPanel: {
        address: '0x5656565656565656565656565656565656565656',
        displayName: null,
        verified: false,
        seedTier: 'starter',
        holdingsWei: '10000000000000000000000000',
        retentionBps: 2400,
        creatorFeeShareBps: 720,
        accruedFeesWei: '4000000000000000',
        claimedFeesWei: '52000000000000000',
      },
    },
    { candles: buildDemoCandles(10_657_894_736) },
  );
}

const app = createApiApp({
  repo,
  cache,
  pinner,
  chainId,
  adminAuthSecret,
  adminAllowlist,
});

const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, (info) => {
  console.log(`FunOnGiwa API listening on http://0.0.0.0:${info.port} (chainId=${chainId})`);
});

const hub = new RealtimeHub();
hub.attach(server as unknown as HttpServer);
if (redisUrl) {
  hub.attachRedis(redisUrl);
}

const shutdown = () => {
  hub.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
