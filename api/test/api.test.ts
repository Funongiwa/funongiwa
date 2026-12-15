import { describe, expect, it } from 'vitest';
import { PARAMS } from '@funongiwa/config';
import type { TokenDetail } from '@funongiwa/sdk/types';
import { createApiApp } from '../src/app.js';
import { MemoryCache } from '../src/services/cache.js';
import { LiveEthPriceProvider } from '../src/services/ethPrice.js';
import { HttpIpfsPinner, validateImageBuffer } from '../src/services/ipfs.js';
import { MemoryApiRepository } from '../src/services/repository.js';
import { computeTrustScore } from '../src/services/trust.js';
import { RealtimeHub } from '../src/ws.js';

const TOKEN_A = '0x1111111111111111111111111111111111111111';
const CREATOR_A = '0x2222222222222222222222222222222222222222';
const TRADER_A = '0x3333333333333333333333333333333333333333';

function makeSampleToken(address: string, symbol: string, graduated: boolean): TokenDetail {
  const trust = computeTrustScore({
    phase: graduated ? 'graduated' : 'active',
    floorRatio: graduated ? 0.2 : 0,
    retentionBps: graduated ? 7500 : 0,
    seedWei: PARAMS.SEED_TIER_STANDARD,
    creatorAllocTokens: 20_000_000n * PARAMS.WAD,
    creatorBoughtTokens: 0n,
    creatorSoldTokens: 0n,
    top10Share: 0.2,
    healthState: graduated ? 'Healthy' : 'PreBond',
  });
  return {
    address,
    creator: CREATOR_A,
    name: `Token ${symbol}`,
    symbol,
    metadataUri: 'ipfs://bafkreitest',
    imageUrl: null,
    createdAt: 1_700_000_000,
    seedWei: PARAMS.SEED_TIER_STANDARD.toString(),
    seedTier: 'standard',
    creatorAllocBps: 200,
    phase: graduated ? 'graduated' : 'active',
    healthState: graduated ? 'Healthy' : 'PreBond',
    graduatedAt: graduated ? 1_700_010_000 : null,
    tokensSold: PARAMS.CURVE_TOKENS.toString(),
    ethReserve: graduated ? '0' : '3000000000000000000',
    bondingProgressBps: graduated ? 10000 : 5000,
    poolEth: graduated ? '3600000000000000000' : '0',
    poolToken: graduated ? PARAMS.POOL_TOKENS.toString() : '0',
    vaultEth: graduated ? '2900000000000000000' : PARAMS.SEED_TIER_STANDARD.toString(),
    floorPriceWei: '3625000000',
    floorRatioBps: graduated ? 2000 : 0,
    lastPriceWei: '24000000000',
    priceChange24hBps: 310,
    fdvWei: '24000000000000000000',
    lastTradeAt: 1_700_020_000,
    holderCount: 42,
    volume24h: '4500000000000000000',
    trades24h: 120,
    retentionBps: graduated ? 7500 : 0,
    trustScore: trust.score,
    trustGrade: trust.grade,
    description: 'Roof tile community token on Giwa',
    links: { website: 'https://giwa.io' },
    contracts: {
      curve: '0x4444444444444444444444444444444444444444',
      pool: '0x5555555555555555555555555555555555555555',
      vault: '0x6666666666666666666666666666666666666666',
      vesting: '0x7777777777777777777777777777777777777777',
      rewards: '0x8888888888888888888888888888888888888888',
      health: '0x9999999999999999999999999999999999999999',
    },
    totalSupply: PARAMS.REF_SUPPLY.toString(),
    circulatingSupply: PARAMS.CURVE_TOKENS.toString(),
    trust,
    health: {
      state: graduated ? 'Healthy' : 'PreBond',
      sinceTs: 1_700_010_000,
      daysToNextState: null,
      avgVol7Wei: '1000000000000000000',
      avgTraders7: 15,
      tvlWei: '6500000000000000000',
      payoutPerTokenWei: null,
    },
    floor: {
      vaultEth: '2900000000000000000',
      floorPriceWei: '3625000000',
      floorRatioBps: 2000,
      dailyCapLeftWei: '290000000000000000',
    },
    vesting: {
      totalWei: (20_000_000n * PARAMS.WAD).toString(),
      releasedWei: '0',
      releasableWei: '0',
      startTs: 1_700_010_000,
      endTs: 1_700_010_000 + PARAMS.VESTING_DURATION,
    },
    creatorPanel: {
      address: CREATOR_A,
      displayName: 'Giwa Builder',
      verified: true,
      seedTier: 'standard',
      holdingsWei: '0',
      retentionBps: 7500,
      creatorFeeShareBps: 1500,
      accruedFeesWei: '50000000000000000',
      claimedFeesWei: '10000000000000000',
    },
  };
}

describe('@funongiwa/api Trust Score & REST endpoints', () => {
  it('computes Section 7.4 Trust Score accurately for graduated and pre-bond tokens', () => {
    const pre = computeTrustScore({
      phase: 'active',
      floorRatio: 0,
      retentionBps: 0,
      seedWei: PARAMS.MIN_SEED,
      creatorAllocTokens: 0n,
      creatorBoughtTokens: 0n,
      creatorSoldTokens: 0n,
      top10Share: 0.15,
      healthState: 'PreBond',
    });
    expect(pre.version).toBe('trust-v1');
    expect(pre.grade).toBeNull();
    expect(pre.score).toBeNull();
    expect(pre.components.seedTier).toBe(5);

    const gradA = computeTrustScore({
      phase: 'graduated',
      floorRatio: 0.25, // 25 pts
      retentionBps: 8000, // 16 pts
      seedWei: PARAMS.SEED_TIER_DEEP, // 15 pts
      creatorAllocTokens: 100n,
      creatorBoughtTokens: 0n,
      creatorSoldTokens: 0n, // 15 pts
      top10Share: 0.15, // 15 pts
      healthState: 'Healthy', // 10 pts
    });
    expect(gradA.score).toBe(96);
    expect(gradA.grade).toBe('A');
  });

  it('serves token lists, moderation hiding rule, config, and metadata validation', async () => {
    const repo = new MemoryApiRepository();
    repo.seedToken(makeSampleToken(TOKEN_A, 'TILE', true), {
      holders: [
        {
          address: TRADER_A,
          balance: (10_000_000n * PARAMS.WAD).toString(),
          shareBps: 100,
          label: null,
          firstSeenAt: 1_700_000_100,
        },
      ],
    });

    const app = createApiApp({
      repo,
      cache: new MemoryCache(),
      pinner: new HttpIpfsPinner(),
      chainId: 31337,
      adminAuthSecret: 'secret-123',
      ethPrice: new LiveEthPriceProvider(new MemoryCache(), fetch, 2500),
    });

    // Public ETH/USD spot price endpoint
    const priceRes = await app.request('/v1/price/eth-usd');
    expect(priceRes.status).toBe(200);
    const priceBody = (await priceRes.json()) as { ethUsd: number; source: string };
    expect(priceBody.ethUsd).toBe(2500);
    expect(priceBody.source).toBe('override');

    // Public config
    const cfgRes = await app.request('/v1/config');
    expect(cfgRes.status).toBe(200);
    const cfg = (await cfgRes.json()) as { chainId: number; paramsVersion: string };
    expect(cfg.chainId).toBe(31337);
    expect(cfg.paramsVersion).toBe(PARAMS.PARAMS_VERSION);

    // List tokens shows TILE
    const list1 = await app.request('/v1/tokens?sort=trust');
    expect(list1.status).toBe(200);
    const list1Body = (await list1.json()) as { items: TokenDetail[] };
    expect(list1Body.items).toHaveLength(1);

    // Moderation without auth -> 401
    const unauth = await app.request(`/v1/admin/moderation/${TOKEN_A}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'hidden', reason: 'Spam image', updatedBy: 'mod1' }),
    });
    expect(unauth.status).toBe(401);

    // Hide token via admin route
    const hide = await app.request(`/v1/admin/moderation/${TOKEN_A}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-secret': 'secret-123' },
      body: JSON.stringify({ status: 'hidden', reason: 'Spam image', updatedBy: 'mod1' }),
    });
    expect(hide.status).toBe(200);

    // Hidden token excluded from lists, STILL resolves by address with hidden: true (Section 8)
    const list2 = await app.request('/v1/tokens?sort=new');
    const list2Body = (await list2.json()) as { items: TokenDetail[] };
    expect(list2Body.items).toHaveLength(0);

    const detailRes = await app.request(`/v1/tokens/${TOKEN_A}`);
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as TokenDetail;
    expect(detail.hidden).toBe(true);
    expect(detail.hiddenReason).toBe('Spam image');

    // Portfolio & creator dashboard
    const portRes = await app.request(`/v1/accounts/${TRADER_A}/portfolio`);
    expect(portRes.status).toBe(200);
    const port = (await portRes.json()) as { holdings: unknown[] };
    expect(port.holdings).toHaveLength(1);

    // Image buffer validator rejects non-image bytes and accepts PNG header
    expect(validateImageBuffer(new Uint8Array([1, 2, 3, 4])).ok).toBe(false);
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(validateImageBuffer(fakePng)).toEqual({ ok: true, mime: 'image/png' });

    // POST /v1/metadata persists image & serves it via GET /v1/media/:cid
    const uploadForm = new FormData();
    uploadForm.append('name', 'Roof Tile');
    uploadForm.append('symbol', 'TILE');
    uploadForm.append('description', 'Cached metadata test');
    uploadForm.append('website', 'https://funongiwa.fun');
    uploadForm.append('image', new File([fakePng], 'tile.png', { type: 'image/png' }));
    const uploadRes = await app.request('/v1/metadata', { method: 'POST', body: uploadForm });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { metadataURI: string; metadataHash: string };
    expect(uploaded.metadataURI.startsWith('ipfs://')).toBe(true);
    const uploadedCid = uploaded.metadataURI.slice('ipfs://'.length);
    const mediaRes = await app.request(`/v1/media/${uploadedCid}`);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await mediaRes.arrayBuffer())).toEqual(fakePng);

    // POST /v1/metadata also allows metadata-only uploads without an image
    const metaOnlyForm = new FormData();
    metaOnlyForm.append('name', 'Text Only');
    metaOnlyForm.append('symbol', 'TXT');
    metaOnlyForm.append('description', 'Description without logo');
    const metaOnlyRes = await app.request('/v1/metadata', { method: 'POST', body: metaOnlyForm });
    expect(metaOnlyRes.status).toBe(201);

    // Redis -> WebSocket bridge validates and ingests realtime payloads
    const hub = new RealtimeHub();
    expect(
      hub.ingestRedisMessage(
        JSON.stringify({ channel: 'feed:new', type: 'launched', data: { symbol: 'TILE' } }),
      ),
    ).toBe(true);
    expect(hub.ingestRedisMessage('not-json')).toBe(false);
    hub.close();
  });
});
