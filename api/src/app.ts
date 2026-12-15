import { createHash } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { keccak256, toHex } from 'viem';
import { z } from 'zod';
import { getDeployment, PARAMS } from '@funongiwa/config';
import {
  CandleIntervalSchema,
  HexAddressSchema,
  LeaderboardKindSchema,
  TokenSortSchema,
  type PublicConfig,
} from '@funongiwa/sdk/types';
import type { ApiRepository } from './services/repository.js';
import type { CacheClient } from './services/cache.js';
import { rateLimitMiddleware } from './services/rateLimit.js';
import { MetadataFieldsSchema, validateImageBuffer, type IpfsPinner } from './services/ipfs.js';
import { LiveEthPriceProvider, type EthPriceProvider } from './services/ethPrice.js';

export interface AppDependencies {
  repo: ApiRepository;
  cache: CacheClient;
  pinner: IpfsPinner;
  chainId: number;
  adminAuthSecret: string;
  adminAllowlist?: readonly string[];
  ethPrice?: EthPriceProvider;
}

const ListTokensQuerySchema = z.object({
  sort: TokenSortSchema.default('trending'),
  q: z.string().max(64).optional(),
  cursor: z.string().max(32).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});

const LimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

const CandlesQuerySchema = z.object({
  interval: CandleIntervalSchema.default('15m'),
  from: z.coerce.number().int().nonnegative().default(0),
  to: z.coerce
    .number()
    .int()
    .nonnegative()
    .default(() => Math.floor(Date.now() / 1000) + 86400),
});

const SubscribeSchema = z.object({
  account: HexAddressSchema,
  channel: z.enum(['telegram', 'email', 'push']),
  target: z.string().trim().min(3).max(256),
  categories: z
    .array(z.enum(['graduation', 'health', 'buyback', 'rewards', 'trades']))
    .min(1)
    .max(5),
});

const ModerationBodySchema = z.object({
  status: z.enum(['visible', 'hidden']),
  reason: z.string().trim().max(300).nullable().default(null),
  updatedBy: z.string().trim().min(2).max(100),
});

function apiError(code: string, message: string) {
  return { error: { code, message } };
}

function getPublicOrigin(c: Context): string {
  const url = new URL(c.req.url);
  const proto = c.req.header('x-forwarded-proto') ?? url.protocol.replace(/:$/, '');
  const host = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? url.host;
  return `${proto}://${host}`;
}

function normalizeCachedImageUrl(
  metadataUri: string | undefined,
  imageUrl: string | null,
  origin: string,
): string | null {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('data:') && metadataUri?.startsWith('ipfs://')) {
    const cid = metadataUri.slice('ipfs://'.length);
    if (cid) return `${origin}/v1/media/${encodeURIComponent(cid)}`;
  }
  return imageUrl;
}

export function createApiApp(deps: AppDependencies): Hono {
  const app = new Hono();
  const overrideRaw = process.env['ETH_USD_OVERRIDE'];
  const overrideVal = overrideRaw ? Number(overrideRaw) : undefined;
  const ethPriceProvider =
    deps.ethPrice ?? new LiveEthPriceProvider(deps.cache, fetch, overrideVal);

  app.use('*', cors({ origin: '*', allowMethods: ['GET', 'POST', 'OPTIONS'] }));

  app.get('/healthz', (c) => c.json({ ok: true }));

  const v1 = new Hono();
  // Read rate limit: 120 req/min per IP (Section 8)
  v1.use('*', rateLimitMiddleware(deps.cache, 'read', 120, 60));

  v1.get('/config', (c) => {
    const dep = getDeployment(deps.chainId);
    if (!dep) {
      return c.json(apiError('CONFIG_MISSING', `No deployment for chain ${deps.chainId}`), 500);
    }
    const payload: PublicConfig = {
      chainId: deps.chainId,
      paramsVersion: PARAMS.PARAMS_VERSION,
      deployments: {
        protocolConfig: dep.protocolConfig,
        timelock: dep.timelock,
        factory: dep.factory,
        feeSplitter: dep.feeSplitter,
        buybackExecutor: dep.buybackExecutor,
        retentionOracle: dep.retentionOracle,
      },
    };
    return c.json(payload);
  });

  v1.get('/tokens', async (c) => {
    const parsed = ListTokensQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        apiError('INVALID_QUERY', parsed.error.issues[0]?.message ?? 'Invalid query'),
        400,
      );
    }
    const origin = getPublicOrigin(c);
    const cacheKey = `tokens:${JSON.stringify(parsed.data)}`;
    const cached = await deps.cache.get(cacheKey);
    const rawData = cached ? JSON.parse(cached) : await deps.repo.listTokens(parsed.data);
    if (!cached) {
      await deps.cache.set(cacheKey, JSON.stringify(rawData), 5);
    }
    return c.json({
      ...rawData,
      items: (rawData.items as Array<{ metadataUri?: string; imageUrl: string | null }>).map(
        (item) => ({
          ...item,
          imageUrl: normalizeCachedImageUrl(item.metadataUri, item.imageUrl, origin),
        }),
      ),
    });
  });

  v1.get('/tokens/:address', async (c) => {
    const addr = HexAddressSchema.safeParse(c.req.param('address'));
    if (!addr.success) return c.json(apiError('INVALID_ADDRESS', 'Invalid token address'), 400);

    const origin = getPublicOrigin(c);
    const cacheKey = `token:${addr.data.toLowerCase()}`;
    const cached = await deps.cache.get(cacheKey);
    const detail = cached ? JSON.parse(cached) : await deps.repo.getTokenDetail(addr.data);
    if (!detail) return c.json(apiError('NOT_FOUND', 'Token not found'), 404);
    if (!cached) {
      await deps.cache.set(cacheKey, JSON.stringify(detail), 2);
    }
    return c.json({
      ...detail,
      imageUrl: normalizeCachedImageUrl(detail.metadataUri, detail.imageUrl, origin),
    });
  });

  v1.get('/tokens/:address/trades', async (c) => {
    const addr = HexAddressSchema.safeParse(c.req.param('address'));
    const q = LimitQuerySchema.safeParse(c.req.query());
    if (!addr.success || !q.success) {
      return c.json(apiError('INVALID_PARAMS', 'Invalid token address or limit'), 400);
    }
    const trades = await deps.repo.getTokenTrades(addr.data, q.data.limit);
    return c.json(trades);
  });

  v1.get('/tokens/:address/candles', async (c) => {
    const addr = HexAddressSchema.safeParse(c.req.param('address'));
    const q = CandlesQuerySchema.safeParse(c.req.query());
    if (!addr.success || !q.success) {
      return c.json(apiError('INVALID_PARAMS', 'Invalid candle query'), 400);
    }
    const cacheKey = `candles:${addr.data.toLowerCase()}:${q.data.interval}:${q.data.from}:${q.data.to}`;
    const cached = await deps.cache.get(cacheKey);
    if (cached) return c.json(JSON.parse(cached));

    const candles = await deps.repo.getTokenCandles(
      addr.data,
      q.data.interval,
      q.data.from,
      q.data.to,
    );
    await deps.cache.set(cacheKey, JSON.stringify(candles), 10);
    return c.json(candles);
  });

  v1.get('/tokens/:address/holders', async (c) => {
    const addr = HexAddressSchema.safeParse(c.req.param('address'));
    const q = LimitQuerySchema.safeParse(c.req.query());
    if (!addr.success || !q.success) {
      return c.json(apiError('INVALID_PARAMS', 'Invalid token address or limit'), 400);
    }
    const holders = await deps.repo.getTokenHolders(addr.data, q.data.limit);
    return c.json(holders);
  });

  v1.get('/tokens/:address/activity', async (c) => {
    const addr = HexAddressSchema.safeParse(c.req.param('address'));
    const q = LimitQuerySchema.safeParse(c.req.query());
    if (!addr.success || !q.success) {
      return c.json(apiError('INVALID_PARAMS', 'Invalid token address or limit'), 400);
    }
    const activity = await deps.repo.getTokenActivity(addr.data, q.data.limit);
    return c.json(activity);
  });

  v1.get('/tokens/:address/trust', async (c) => {
    const addr = HexAddressSchema.safeParse(c.req.param('address'));
    if (!addr.success) return c.json(apiError('INVALID_ADDRESS', 'Invalid token address'), 400);
    const trust = await deps.repo.getTokenTrust(addr.data);
    if (!trust) return c.json(apiError('NOT_FOUND', 'Token not found'), 404);
    return c.json(trust);
  });

  v1.get('/accounts/:address/portfolio', async (c) => {
    const addr = HexAddressSchema.safeParse(c.req.param('address'));
    if (!addr.success) return c.json(apiError('INVALID_ADDRESS', 'Invalid account address'), 400);
    const origin = getPublicOrigin(c);
    const portfolio = await deps.repo.getPortfolio(addr.data);
    return c.json({
      ...portfolio,
      holdings: portfolio.holdings.map((h) => ({
        ...h,
        token: {
          ...h.token,
          imageUrl: normalizeCachedImageUrl(h.token.metadataUri, h.token.imageUrl, origin),
        },
      })),
    });
  });

  v1.get('/creators/:address/dashboard', async (c) => {
    const addr = HexAddressSchema.safeParse(c.req.param('address'));
    if (!addr.success) return c.json(apiError('INVALID_ADDRESS', 'Invalid creator address'), 400);
    const origin = getPublicOrigin(c);
    const dash = await deps.repo.getCreatorDashboard(addr.data);
    return c.json({
      ...dash,
      tokens: dash.tokens.map((item) => ({
        ...item,
        token: {
          ...item.token,
          imageUrl: normalizeCachedImageUrl(item.token.metadataUri, item.token.imageUrl, origin),
        },
      })),
    });
  });

  v1.get('/leaderboards/:kind', async (c) => {
    const kind = LeaderboardKindSchema.safeParse(c.req.param('kind'));
    const q = LimitQuerySchema.safeParse(c.req.query());
    if (!kind.success || !q.success) {
      return c.json(apiError('INVALID_PARAMS', 'Invalid leaderboard kind'), 400);
    }
    const origin = getPublicOrigin(c);
    const rows = await deps.repo.getLeaderboard(kind.data, q.data.limit);
    return c.json(
      rows.map((row) => ({
        ...row,
        token: {
          ...row.token,
          imageUrl: normalizeCachedImageUrl(row.token.metadataUri, row.token.imageUrl, origin),
        },
      })),
    );
  });

  v1.get('/stats/global', async (c) => {
    const cacheKey = 'stats:global';
    const cached = await deps.cache.get(cacheKey);
    if (cached) return c.json(JSON.parse(cached));

    const stats = await deps.repo.getGlobalStats();
    await deps.cache.set(cacheKey, JSON.stringify(stats), 5);
    return c.json(stats);
  });

  v1.get('/price/eth-usd', async (c) => {
    const price = await ethPriceProvider.getEthUsdPrice();
    return c.json(price);
  });

  v1.get('/media/:cid', async (c) => {
    const cid = c.req.param('cid');
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(cid)) {
      return c.json(apiError('INVALID_CID', 'Invalid media identifier'), 400);
    }
    const stored = await deps.repo.getTokenMetadataImage(`ipfs://${cid}`);
    if (!stored) return c.json(apiError('NOT_FOUND', 'Media not found'), 404);
    const match = stored.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
    if (!match) {
      return c.redirect(stored, 302);
    }
    const mime = match[1]!;
    const bytes = Buffer.from(match[2]!, 'base64');
    return new Response(bytes, {
      status: 200,
      headers: {
        'content-type': mime,
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
  });

  // Metadata upload: 10 uploads/hour per IP (Section 8)
  v1.post('/metadata', rateLimitMiddleware(deps.cache, 'metadata', 10, 3600), async (c) => {
    const form = await c.req.formData().catch(() => null);
    if (!form) {
      return c.json(apiError('INVALID_BODY', 'Expected multipart/form-data'), 400);
    }

    const fields = MetadataFieldsSchema.safeParse({
      name: String(form.get('name') ?? ''),
      symbol: String(form.get('symbol') ?? '').toUpperCase(),
      description: String(form.get('description') ?? ''),
      x: form.get('x') ? String(form.get('x')) : undefined,
      telegram: form.get('telegram') ? String(form.get('telegram')) : undefined,
      website: form.get('website') ? String(form.get('website')) : undefined,
    });

    if (!fields.success) {
      return c.json(
        apiError('INVALID_METADATA', fields.error.issues[0]?.message ?? 'Invalid metadata fields'),
        400,
      );
    }

    const links = {
      ...(fields.data.x ? { x: fields.data.x } : {}),
      ...(fields.data.telegram ? { telegram: fields.data.telegram } : {}),
      ...(fields.data.website ? { website: fields.data.website } : {}),
    };

    const imageFile = form.get('image');
    if (imageFile instanceof File && imageFile.size > 0) {
      const bytes = new Uint8Array(await imageFile.arrayBuffer());
      const imgCheck = validateImageBuffer(bytes);
      if (!imgCheck.ok) {
        return c.json(apiError('INVALID_IMAGE', imgCheck.error), 400);
      }
      const pinned = await deps.pinner.pinMetadata(bytes, imgCheck.mime, fields.data);
      const dataUrl = `data:${imgCheck.mime};base64,${Buffer.from(bytes).toString('base64')}`;
      await deps.repo.saveTokenMetadataCache({
        metadataUri: pinned.metadataURI,
        metadataHash: pinned.metadataHash,
        imageUrl: dataUrl,
        description: fields.data.description || null,
        links,
      });
      return c.json(pinned, 201);
    }

    // Metadata-only upload (description/links without image)
    const metadataPayload = JSON.stringify({
      name: fields.data.name,
      symbol: fields.data.symbol,
      description: fields.data.description,
      links,
    });
    const metadataHash = keccak256(toHex(metadataPayload));
    const metaCid = `bafkrei${createHash('sha256').update(metadataPayload).digest('hex').slice(0, 52)}`;
    const metadataURI = `ipfs://${metaCid}`;
    await deps.repo.saveTokenMetadataCache({
      metadataUri: metadataURI,
      metadataHash,
      imageUrl: null,
      description: fields.data.description || null,
      links,
    });
    return c.json({ metadataURI, metadataHash, imageURI: '' }, 201);
  });

  v1.post('/notifications/subscribe', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = SubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        apiError('INVALID_BODY', parsed.error.issues[0]?.message ?? 'Invalid subscription payload'),
        400,
      );
    }
    await deps.repo.subscribeNotifications(parsed.data);
    return c.json({ ok: true });
  });

  // Admin moderation routes guarded by ADMIN_AUTH_SECRET (+ optional allowlist check)
  const checkAdminAuth = (secretHeader: string | undefined, walletHeader: string | undefined) => {
    if (!deps.adminAuthSecret || secretHeader !== deps.adminAuthSecret) return false;
    if (deps.adminAllowlist && deps.adminAllowlist.length > 0) {
      if (!walletHeader) return false;
      return deps.adminAllowlist.some((w) => w.toLowerCase() === walletHeader.toLowerCase());
    }
    return true;
  };

  v1.get('/admin/moderation', async (c) => {
    if (!checkAdminAuth(c.req.header('x-admin-secret'), c.req.header('x-admin-wallet'))) {
      return c.json(apiError('UNAUTHORIZED', 'Admin authentication required'), 401);
    }
    const list = await deps.repo.listModeration();
    return c.json(list);
  });

  v1.post('/admin/moderation/:token', async (c) => {
    if (!checkAdminAuth(c.req.header('x-admin-secret'), c.req.header('x-admin-wallet'))) {
      return c.json(apiError('UNAUTHORIZED', 'Admin authentication required'), 401);
    }
    const token = HexAddressSchema.safeParse(c.req.param('token'));
    if (!token.success) return c.json(apiError('INVALID_ADDRESS', 'Invalid token address'), 400);

    const body = await c.req.json().catch(() => null);
    const parsed = ModerationBodySchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        apiError('INVALID_BODY', parsed.error.issues[0]?.message ?? 'Invalid moderation body'),
        400,
      );
    }

    const updated = await deps.repo.setModeration(
      token.data,
      parsed.data.status,
      parsed.data.reason,
      parsed.data.updatedBy,
    );
    await deps.cache.del(`token:${token.data.toLowerCase()}`);
    return c.json(updated);
  });

  app.route('/v1', v1);

  app.notFound((c) => c.json(apiError('NOT_FOUND', 'Route not found'), 404));
  app.onError((err, c) => {
    console.error('API unhandled error:', err);
    return c.json(apiError('INTERNAL_ERROR', 'Internal server error'), 500);
  });

  return app;
}
