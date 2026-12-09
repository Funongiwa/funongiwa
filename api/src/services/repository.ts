import pg from 'pg';
import { PARAMS } from '@funongiwa/config';
import { creatorShareBps, getSeedTier, quoteFloorRedeem } from '@funongiwa/sdk/math';
import {
  HEALTH_STATE_BY_ENUM,
  type ActivityItem,
  type ActivityType,
  type Candle,
  type CandleInterval,
  type CreatorDashboard,
  type GlobalStats,
  type HealthState,
  type Holder,
  type LeaderboardKind,
  type LeaderboardRow,
  type ModerationItem,
  type PaginatedResponse,
  type Portfolio,
  type TokenDetail,
  type TokenLinks,
  type TokenPhase,
  type TokenSort,
  type TokenSummary,
  type Trade,
  type TrustBreakdown,
} from '@funongiwa/sdk/types';
import { computeTrustScore } from './trust.js';

export interface PgQueryExecutor {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

const ZERO_ADDR = '0x0000000000000000000000000000000000000000';
const DEAD_ADDR = '0x000000000000000000000000000000000000dead';

function computeDaysToNextState(
  state: HealthState,
  sinceTs: number,
  nowSec = Math.floor(Date.now() / 1000),
): number | null {
  if (state === 'Watch') {
    const end = sinceTs + PARAMS.WATCH_DAYS * PARAMS.SECONDS_PER_DAY;
    return Math.max(0, Math.ceil((end - nowSec) / PARAMS.SECONDS_PER_DAY));
  }
  if (state === 'Warning') {
    const end = sinceTs + PARAMS.WARNING_DAYS * PARAMS.SECONDS_PER_DAY;
    return Math.max(0, Math.ceil((end - nowSec) / PARAMS.SECONDS_PER_DAY));
  }
  return null;
}

function computeLinearVested(
  totalAlloc: bigint,
  graduatedAt: number | null,
  nowSec = Math.floor(Date.now() / 1000),
): bigint {
  if (!graduatedAt || totalAlloc <= 0n || nowSec <= graduatedAt) return 0n;
  const elapsed = nowSec - graduatedAt;
  if (elapsed >= PARAMS.VESTING_DURATION) return totalAlloc;
  return (totalAlloc * BigInt(elapsed)) / BigInt(PARAMS.VESTING_DURATION);
}

export interface NotificationSubInput {
  account: string;
  channel: 'telegram' | 'email' | 'push';
  target: string;
  categories: string[];
}

export interface TokenMetadataCacheInput {
  metadataUri: string;
  metadataHash: string;
  imageUrl: string | null;
  description: string | null;
  links: TokenLinks;
}

export interface ApiRepository {
  listTokens(params: {
    sort: TokenSort;
    q?: string;
    cursor?: string;
    limit: number;
  }): Promise<PaginatedResponse<TokenSummary>>;
  getTokenDetail(address: string): Promise<TokenDetail | null>;
  getTokenTrades(address: string, limit: number): Promise<Trade[]>;
  getTokenCandles(
    address: string,
    interval: CandleInterval,
    from: number,
    to: number,
  ): Promise<Candle[]>;
  getTokenHolders(address: string, limit: number): Promise<Holder[]>;
  getTokenActivity(address: string, limit: number): Promise<ActivityItem[]>;
  getTokenTrust(address: string): Promise<TrustBreakdown | null>;
  getPortfolio(account: string): Promise<Portfolio>;
  getCreatorDashboard(creator: string): Promise<CreatorDashboard>;
  getLeaderboard(kind: LeaderboardKind, limit: number): Promise<LeaderboardRow[]>;
  getGlobalStats(): Promise<GlobalStats>;
  subscribeNotifications(sub: NotificationSubInput): Promise<void>;
  listModeration(): Promise<ModerationItem[]>;
  setModeration(
    token: string,
    status: 'visible' | 'hidden',
    reason: string | null,
    updatedBy: string,
  ): Promise<ModerationItem>;
  saveTokenMetadataCache(entry: TokenMetadataCacheInput): Promise<void>;
  getTokenMetadataImage(metadataUri: string): Promise<string | null>;
}

/**
 * In-memory repository used in tests and zero-dependency local dev fallback.
 */
export class MemoryApiRepository implements ApiRepository {
  private tokensMap = new Map<string, TokenDetail>();
  private tradesMap = new Map<string, Trade[]>();
  private candlesMap = new Map<string, Candle[]>();
  private holdersMap = new Map<string, Holder[]>();
  private activityMap = new Map<string, ActivityItem[]>();
  private moderationMap = new Map<string, ModerationItem>();
  private metadataCacheMap = new Map<string, TokenMetadataCacheInput>();
  private subscriptions: NotificationSubInput[] = [];

  seedToken(
    detail: TokenDetail,
    extra?: {
      trades?: Trade[];
      candles?: Candle[];
      holders?: Holder[];
      activity?: ActivityItem[];
    },
  ): void {
    const key = detail.address.toLowerCase();
    this.tokensMap.set(key, detail);
    if (extra?.trades) this.tradesMap.set(key, extra.trades);
    if (extra?.candles) this.candlesMap.set(key, extra.candles);
    if (extra?.holders) this.holdersMap.set(key, extra.holders);
    if (extra?.activity) this.activityMap.set(key, extra.activity);
  }

  async listTokens(params: {
    sort: TokenSort;
    q?: string;
    cursor?: string;
    limit: number;
  }): Promise<PaginatedResponse<TokenSummary>> {
    const query = params.q?.trim().toLowerCase();
    const list = Array.from(this.tokensMap.values()).filter((t) => {
      const mod = this.moderationMap.get(t.address.toLowerCase());
      if (mod?.status === 'hidden') return false;
      if (params.sort === 'graduated' && t.phase !== 'graduated') return false;
      if (params.sort === 'graduating' && t.phase !== 'active') return false;
      if (
        params.sort === 'winding' &&
        t.healthState !== 'Watch' &&
        t.healthState !== 'Warning' &&
        t.healthState !== 'WindDown'
      ) {
        return false;
      }
      if (query) {
        return (
          t.name.toLowerCase().includes(query) ||
          t.symbol.toLowerCase().includes(query) ||
          t.address.toLowerCase().includes(query)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      switch (params.sort) {
        case 'new':
          return b.createdAt - a.createdAt;
        case 'graduating':
          return b.bondingProgressBps - a.bondingProgressBps;
        case 'graduated':
          return (b.graduatedAt ?? 0) - (a.graduatedAt ?? 0);
        case 'trust':
          return (b.trustScore ?? -1) - (a.trustScore ?? -1);
        case 'winding':
          return a.lastTradeAt - b.lastTradeAt;
        case 'trending':
        default:
          return Number(BigInt(b.volume24h) - BigInt(a.volume24h));
      }
    });

    const offset = params.cursor ? Number(params.cursor) || 0 : 0;
    const slice = list.slice(offset, offset + params.limit);
    const nextCursor = offset + params.limit < list.length ? String(offset + params.limit) : null;
    return { items: slice, nextCursor };
  }

  async getTokenDetail(address: string): Promise<TokenDetail | null> {
    const t = this.tokensMap.get(address.toLowerCase());
    if (!t) return null;
    const mod = this.moderationMap.get(address.toLowerCase());
    return {
      ...t,
      hidden: mod?.status === 'hidden',
      hiddenReason: mod?.status === 'hidden' ? mod.reason : null,
    };
  }

  async getTokenTrades(address: string, limit: number): Promise<Trade[]> {
    return (this.tradesMap.get(address.toLowerCase()) ?? []).slice(0, limit);
  }

  async getTokenCandles(
    address: string,
    _interval: CandleInterval,
    from: number,
    to: number,
  ): Promise<Candle[]> {
    return (this.candlesMap.get(address.toLowerCase()) ?? []).filter(
      (c) => c.bucket >= from && c.bucket <= to,
    );
  }

  async getTokenHolders(address: string, limit: number): Promise<Holder[]> {
    return (this.holdersMap.get(address.toLowerCase()) ?? []).slice(0, limit);
  }

  async getTokenActivity(address: string, limit: number): Promise<ActivityItem[]> {
    const key = address.toLowerCase();
    const holders = this.holdersMap.get(key) ?? [];
    const shareByHolder = new Map(holders.map((h) => [h.address.toLowerCase(), h.shareBps]));
    return (this.activityMap.get(key) ?? []).slice(0, limit).map((item) => {
      if (!item.actor || item.actorHoldingBps !== undefined) return item;
      return {
        ...item,
        actorHoldingBps: shareByHolder.get(item.actor.toLowerCase()) ?? 0,
      };
    });
  }

  async getTokenTrust(address: string): Promise<TrustBreakdown | null> {
    const t = this.tokensMap.get(address.toLowerCase());
    return t ? t.trust : null;
  }

  async getPortfolio(account: string): Promise<Portfolio> {
    const lower = account.toLowerCase();
    const holdings: Portfolio['holdings'] = [];
    let totalValue = 0n;
    let totalRedeemable = 0n;

    for (const t of this.tokensMap.values()) {
      const holders = this.holdersMap.get(t.address.toLowerCase()) ?? [];
      const h = holders.find((x) => x.address.toLowerCase() === lower);
      if (!h || BigInt(h.balance) === 0n) continue;
      const bal = BigInt(h.balance);
      const val = (bal * BigInt(t.lastPriceWei)) / PARAMS.WAD;
      const redeemVal =
        t.phase === 'graduated'
          ? (bal * BigInt(t.floorPriceWei) * 9800n) / (PARAMS.WAD * 10000n)
          : 0n;
      totalValue += val;
      totalRedeemable += redeemVal;
      holdings.push({
        token: t,
        balance: h.balance,
        valueWei: val.toString(),
        redeemableWei: redeemVal.toString(),
        claimableRewardsWei: '0',
        payoutClaimableWei:
          t.health.payoutPerTokenWei && (t.healthState === 'Closed' || t.healthState === 'Expired')
            ? ((bal * BigInt(t.health.payoutPerTokenWei)) / PARAMS.WAD).toString()
            : '0',
        alert:
          t.healthState === 'Watch' || t.healthState === 'Warning' || t.healthState === 'WindDown'
            ? t.healthState
            : null,
      });
    }

    return {
      account,
      totalValueWei: totalValue.toString(),
      totalRedeemableWei: totalRedeemable.toString(),
      totalClaimableRewardsWei: '0',
      holdings,
      recentActivity: [],
    };
  }

  async getCreatorDashboard(creator: string): Promise<CreatorDashboard> {
    const lower = creator.toLowerCase();
    const created = Array.from(this.tokensMap.values()).filter(
      (t) => t.creator.toLowerCase() === lower,
    );
    let totalEarned = 0n;
    let totalClaimable = 0n;

    const tokens = created.map((t) => {
      const accrued = BigInt(t.creatorPanel.accruedFeesWei);
      const claimed = BigInt(t.creatorPanel.claimedFeesWei);
      totalEarned += accrued + claimed;
      totalClaimable += accrued;
      const totalV = BigInt(t.vesting.totalWei);
      const releasedV = BigInt(t.vesting.releasedWei);
      return {
        token: t,
        accruedFeesWei: accrued.toString(),
        claimedFeesWei: claimed.toString(),
        unearnedFeesToVaultWei: '0',
        retentionBps: t.retentionBps,
        creatorFeeShareBps: t.creatorPanel.creatorFeeShareBps,
        healthState: t.healthState,
        daysToNextState: t.health.daysToNextState,
        vestedWei: releasedV.toString(),
        unvestedWei: (totalV > releasedV ? totalV - releasedV : 0n).toString(),
      };
    });

    return {
      creator,
      totalEarnedWei: totalEarned.toString(),
      totalClaimableWei: totalClaimable.toString(),
      totalUnearnedToVaultWei: '0',
      tokens,
    };
  }

  async getLeaderboard(kind: LeaderboardKind, limit: number): Promise<LeaderboardRow[]> {
    const visible = Array.from(this.tokensMap.values()).filter(
      (t) => this.moderationMap.get(t.address.toLowerCase())?.status !== 'hidden',
    );
    visible.sort((a, b) => {
      if (kind === 'trust') return (b.trustScore ?? -1) - (a.trustScore ?? -1);
      if (kind === 'retention') return b.retentionBps - a.retentionBps;
      return Number(BigInt(b.volume24h) - BigInt(a.volume24h));
    });
    return visible.slice(0, limit).map((t, idx) => ({
      rank: idx + 1,
      token: t,
      metricValue:
        kind === 'trust'
          ? String(t.trustScore ?? 0)
          : kind === 'retention'
            ? String(t.retentionBps)
            : t.volume24h,
      metricLabel:
        kind === 'trust' ? 'Trust Score' : kind === 'retention' ? 'Retention bps' : '24h Volume',
      rewardWei: null,
    }));
  }

  async getGlobalStats(): Promise<GlobalStats> {
    const all = Array.from(this.tokensMap.values());
    let graduated = 0;
    let vol24 = 0n;
    let trades24 = 0;
    let vault = 0n;
    let pool = 0n;
    for (const t of all) {
      if (t.phase === 'graduated') graduated += 1;
      vol24 += BigInt(t.volume24h);
      trades24 += t.trades24h;
      vault += BigInt(t.vaultEth);
      pool += BigInt(t.poolEth);
    }
    return {
      totalTokens: all.length,
      graduatedTokens: graduated,
      totalVolumeWei: vol24.toString(),
      volume24hWei: vol24.toString(),
      trades24h: trades24,
      totalVaultEthWei: vault.toString(),
      totalPoolEthWei: pool.toString(),
    };
  }

  async subscribeNotifications(sub: NotificationSubInput): Promise<void> {
    this.subscriptions.push(sub);
  }

  async listModeration(): Promise<ModerationItem[]> {
    return Array.from(this.moderationMap.values());
  }

  async setModeration(
    token: string,
    status: 'visible' | 'hidden',
    reason: string | null,
    updatedBy: string,
  ): Promise<ModerationItem> {
    const item: ModerationItem = {
      token: token.toLowerCase(),
      status,
      reason,
      updatedBy,
      updatedAt: Math.floor(Date.now() / 1000),
    };
    this.moderationMap.set(token.toLowerCase(), item);
    return item;
  }

  async saveTokenMetadataCache(entry: TokenMetadataCacheInput): Promise<void> {
    this.metadataCacheMap.set(entry.metadataUri, entry);
  }

  async getTokenMetadataImage(metadataUri: string): Promise<string | null> {
    return this.metadataCacheMap.get(metadataUri)?.imageUrl ?? null;
  }
}

/**
 * Postgres-backed repository querying Ponder indexed tables + Drizzle `app` schema.
 */
export class PostgresApiRepository implements ApiRepository {
  private pool: PgQueryExecutor;

  constructor(databaseUrlOrExecutor: string | PgQueryExecutor, ponderSchema = 'public') {
    if (typeof databaseUrlOrExecutor !== 'string') {
      this.pool = databaseUrlOrExecutor;
      return;
    }
    const safeSchema = /^[a-z_][a-z0-9_]*$/.test(ponderSchema) ? ponderSchema : 'public';
    const rawPool = new pg.Pool({ connectionString: databaseUrlOrExecutor });
    this.pool =
      safeSchema === 'public'
        ? rawPool
        : {
            async query(sql: string, params?: unknown[]) {
              const client = await rawPool.connect();
              try {
                await client.query(`SET search_path TO "${safeSchema}", public`);
                return await client.query(sql, params);
              } finally {
                client.release();
              }
            },
          };
  }

  async listTokens(params: {
    sort: TokenSort;
    q?: string;
    cursor?: string;
    limit: number;
  }): Promise<PaginatedResponse<TokenSummary>> {
    const offset = params.cursor ? Number(params.cursor) || 0 : 0;
    const where: string[] = [`COALESCE(m.status, 'visible') != 'hidden'`];
    const values: unknown[] = [];

    if (params.sort === 'graduated') where.push(`t.phase = 'graduated'`);
    if (params.sort === 'graduating') where.push(`t.phase = 'active'`);
    if (params.sort === 'winding') where.push(`t.health_state IN ('Watch','Warning','WindDown')`);
    if (params.q?.trim()) {
      values.push(`%${params.q.trim().toLowerCase()}%`);
      const idx = values.length;
      where.push(
        `(LOWER(t.name) LIKE $${idx} OR LOWER(t.symbol) LIKE $${idx} OR LOWER(t.address) LIKE $${idx})`,
      );
    }

    const orderBy =
      params.sort === 'new'
        ? 't.created_at DESC'
        : params.sort === 'graduating'
          ? 't.tokens_sold DESC'
          : params.sort === 'graduated'
            ? 'COALESCE(t.graduated_at, 0) DESC'
            : params.sort === 'trust'
              ? 'COALESCE(t.trust_score, -1) DESC'
              : params.sort === 'winding'
                ? 't.last_trade_at ASC'
                : 't.volume_24h DESC';

    values.push(params.limit + 1, offset);
    const sql = `
      SELECT t.*, meta.image_url AS cached_image_url
      FROM tokens t
      LEFT JOIN app.moderation m ON LOWER(m.token) = LOWER(t.address)
      LEFT JOIN app.token_metadata_cache meta ON meta.metadata_uri = t.metadata_uri
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderBy}
      LIMIT $${values.length - 1} OFFSET $${values.length}
    `;
    const res = await this.pool.query(sql, values);
    const hasMore = res.rows.length > params.limit;
    const rows = hasMore ? res.rows.slice(0, params.limit) : res.rows;
    return {
      items: rows.map(mapTokenSummaryRow),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async getTokenDetail(address: string): Promise<TokenDetail | null> {
    const res = await this.pool.query(
      `SELECT t.*,
              m.status AS mod_status,
              m.reason AS mod_reason,
              c.display_name AS creator_display_name,
              c.verified AS creator_verified,
              meta.image_url AS cached_image_url,
              meta.description AS cached_description,
              meta.links AS cached_links
       FROM tokens t
       LEFT JOIN app.moderation m ON LOWER(m.token) = LOWER(t.address)
       LEFT JOIN app.creators c ON LOWER(c.address) = LOWER(t.creator)
       LEFT JOIN app.token_metadata_cache meta ON meta.metadata_uri = t.metadata_uri
       WHERE LOWER(t.address) = LOWER($1) LIMIT 1`,
      [address],
    );
    const row = res.rows[0];
    if (!row) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    const todayDay = Math.floor(nowSec / PARAMS.SECONDS_PER_DAY);
    const todayStartTs = todayDay * PARAMS.SECONDS_PER_DAY;
    const summary = mapTokenSummaryRow(row);
    const totalSupply = BigInt(String(row['total_supply'] ?? '0'));
    const tokensSold = BigInt(String(row['tokens_sold'] ?? '0'));

    const [
      trust,
      dailyRes,
      healthEvtRes,
      redeemTodayRes,
      vestingRes,
      creatorBalRes,
      feesRes,
      claimsRes,
    ] = await Promise.all([
      this.buildTrustForRow(row),
      this.pool.query(
        `SELECT COALESCE(SUM(volume_eth), 0)::text AS sum_vol,
                COALESCE(SUM(distinct_traders), 0)::int AS sum_traders
         FROM daily_stats
         WHERE LOWER(token) = LOWER($1) AND day >= $2 AND day <= $3`,
        [address, todayDay - PARAMS.HEALTH_WINDOW_DAYS + 1, todayDay],
      ),
      this.pool.query(
        `SELECT timestamp FROM health_events
         WHERE LOWER(token) = LOWER($1)
         ORDER BY timestamp DESC LIMIT 1`,
        [address],
      ),
      this.pool.query(
        `SELECT COALESCE(SUM(eth_out), 0)::text AS used_eth
         FROM redemptions
         WHERE LOWER(token) = LOWER($1) AND timestamp >= $2`,
        [address, todayStartTs],
      ),
      this.pool.query(
        `SELECT COALESCE(SUM(amount), 0)::text AS released
         FROM vesting_events
         WHERE LOWER(token) = LOWER($1) AND kind = 'released'`,
        [address],
      ),
      this.pool.query(
        `SELECT COALESCE(balance, 0)::text AS bal
         FROM balances
         WHERE LOWER(token) = LOWER($1) AND LOWER(holder) = LOWER($2) LIMIT 1`,
        [address, summary.creator],
      ),
      this.pool.query(
        `SELECT COALESCE(SUM(creator), 0)::text AS total_creator
         FROM fee_events
         WHERE LOWER(token) = LOWER($1)`,
        [address],
      ),
      this.pool.query(
        `SELECT COALESCE(SUM(amount), 0)::text AS claimed
         FROM creator_claims
         WHERE LOWER(token) = LOWER($1)`,
        [address],
      ),
    ]);

    const excludedBalance = await this.sumExcludedBalances(row);
    const circulating =
      summary.phase === 'active'
        ? tokensSold
        : totalSupply > excludedBalance
          ? totalSupply - excludedBalance
          : 0n;

    const sumVol7 = BigInt(String(dailyRes.rows[0]?.['sum_vol'] ?? '0'));
    const sumTraders7 = Number(dailyRes.rows[0]?.['sum_traders'] ?? 0);
    const sinceTs = Number(
      healthEvtRes.rows[0]?.['timestamp'] ?? row['graduated_at'] ?? row['created_at'] ?? nowSec,
    );

    const vaultEth = BigInt(summary.vaultEth);
    const usedToday = BigInt(String(redeemTodayRes.rows[0]?.['used_eth'] ?? '0'));
    const dailyCap = ((vaultEth + usedToday) * BigInt(PARAMS.REDEEM_DAILY_CAP_BPS)) / 10000n;
    const dailyCapLeft = dailyCap > usedToday ? dailyCap - usedToday : 0n;

    const vestingTotal = (PARAMS.REF_SUPPLY * BigInt(summary.creatorAllocBps)) / 10000n;
    const vestingReleased = BigInt(String(vestingRes.rows[0]?.['released'] ?? '0'));
    const vestedSoFar = computeLinearVested(vestingTotal, summary.graduatedAt, nowSec);
    const vestingReleasable = vestedSoFar > vestingReleased ? vestedSoFar - vestingReleased : 0n;

    const totalCreatorFees = BigInt(String(feesRes.rows[0]?.['total_creator'] ?? '0'));
    const claimedCreatorFees = BigInt(String(claimsRes.rows[0]?.['claimed'] ?? '0'));
    const accruedCreatorFees =
      totalCreatorFees > claimedCreatorFees ? totalCreatorFees - claimedCreatorFees : 0n;
    const elapsedSinceGrad = summary.graduatedAt ? Math.max(0, nowSec - summary.graduatedAt) : 0;
    const cShareBps = summary.graduatedAt
      ? creatorShareBps(elapsedSinceGrad, summary.retentionBps)
      : PARAMS.CREATOR_FIXED_BPS;

    return {
      ...summary,
      trustScore: trust.score,
      trustGrade: trust.grade,
      hidden: row['mod_status'] === 'hidden',
      hiddenReason: row['mod_status'] === 'hidden' ? String(row['mod_reason'] ?? '') || null : null,
      description: row['cached_description'] ? String(row['cached_description']) : null,
      links: (row['cached_links'] as TokenLinks | null) ?? {},
      contracts: {
        curve: String(row['curve']),
        pool: String(row['pool']),
        vault: String(row['vault']),
        vesting: String(row['vesting']),
        rewards: String(row['rewards']),
        health: String(row['health']),
      },
      totalSupply: totalSupply.toString(),
      circulatingSupply: circulating.toString(),
      trust,
      health: {
        state: summary.healthState,
        sinceTs,
        daysToNextState: computeDaysToNextState(summary.healthState, sinceTs, nowSec),
        avgVol7Wei: (sumVol7 / BigInt(PARAMS.HEALTH_WINDOW_DAYS)).toString(),
        avgTraders7: Math.floor(sumTraders7 / PARAMS.HEALTH_WINDOW_DAYS),
        tvlWei: (BigInt(summary.poolEth) + vaultEth).toString(),
        payoutPerTokenWei:
          row['payout_per_token_wei'] && String(row['payout_per_token_wei']) !== '0'
            ? String(row['payout_per_token_wei'])
            : null,
      },
      floor: {
        vaultEth: summary.vaultEth,
        floorPriceWei: summary.floorPriceWei,
        floorRatioBps: summary.floorRatioBps,
        dailyCapLeftWei: dailyCapLeft.toString(),
      },
      vesting: {
        totalWei: vestingTotal.toString(),
        releasedWei: vestingReleased.toString(),
        releasableWei: vestingReleasable.toString(),
        startTs: summary.graduatedAt,
        endTs: summary.graduatedAt ? summary.graduatedAt + PARAMS.VESTING_DURATION : null,
      },
      creatorPanel: {
        address: summary.creator,
        displayName: row['creator_display_name'] ? String(row['creator_display_name']) : null,
        verified: Boolean(row['creator_verified']),
        seedTier: summary.seedTier,
        holdingsWei: String(creatorBalRes.rows[0]?.['bal'] ?? '0'),
        retentionBps: summary.retentionBps,
        creatorFeeShareBps: cShareBps,
        accruedFeesWei: accruedCreatorFees.toString(),
        claimedFeesWei: claimedCreatorFees.toString(),
      },
    };
  }

  async getTokenTrades(address: string, limit: number): Promise<Trade[]> {
    const res = await this.pool.query(
      `SELECT * FROM trades WHERE LOWER(token) = LOWER($1) ORDER BY timestamp DESC, id DESC LIMIT $2`,
      [address, limit],
    );
    return res.rows.map((r) => ({
      id: String(r['id']),
      txHash: String(r['tx_hash']),
      token: String(r['token']),
      trader: String(r['trader']),
      isBuy: Boolean(r['is_buy']),
      venue: Number(r['venue']) as 0 | 1,
      ethGross: String(r['eth_gross']),
      tokenAmount: String(r['token_amount']),
      feeEth: String(r['fee_eth']),
      priceWei: String(r['price_wei']),
      blockNumber: Number(r['block_number']),
      timestamp: Number(r['timestamp']),
    }));
  }

  async getTokenCandles(
    address: string,
    interval: CandleInterval,
    from: number,
    to: number,
  ): Promise<Candle[]> {
    const res = await this.pool.query(
      `SELECT * FROM candles
       WHERE LOWER(token) = LOWER($1) AND interval = $2 AND bucket >= $3 AND bucket <= $4
       ORDER BY bucket ASC`,
      [address, interval, from, to],
    );
    return res.rows.map((r) => ({
      bucket: Number(r['bucket']),
      open: String(r['open']),
      high: String(r['high']),
      low: String(r['low']),
      close: String(r['close']),
      volumeEth: String(r['volume_eth']),
      trades: Number(r['trades']),
    }));
  }

  async getTokenHolders(address: string, limit: number): Promise<Holder[]> {
    const tokRes = await this.pool.query(
      `SELECT creator, curve, pool, vault, vesting, health, total_supply FROM tokens WHERE LOWER(address) = LOWER($1)`,
      [address],
    );
    const tok = tokRes.rows[0];
    if (!tok) return [];
    const supply = BigInt(String(tok['total_supply'] ?? '1'));
    const res = await this.pool.query(
      `SELECT * FROM balances WHERE LOWER(token) = LOWER($1) AND balance > 0 ORDER BY balance DESC LIMIT $2`,
      [address, limit],
    );
    return res.rows.map((r) => {
      const h = String(r['holder']).toLowerCase();
      const label =
        h === String(tok['pool']).toLowerCase()
          ? 'pool'
          : h === String(tok['vault']).toLowerCase()
            ? 'vault'
            : h === String(tok['vesting']).toLowerCase()
              ? 'vesting'
              : h === String(tok['curve']).toLowerCase()
                ? 'curve'
                : h === String(tok['health']).toLowerCase()
                  ? 'health'
                  : h === String(tok['creator']).toLowerCase()
                    ? 'creator'
                    : null;
      const bal = BigInt(String(r['balance']));
      return {
        address: String(r['holder']),
        balance: bal.toString(),
        shareBps: supply > 0n ? Number((bal * 10000n) / supply) : 0,
        label,
        firstSeenAt: Number(r['first_seen_at']),
      };
    });
  }

  async getTokenActivity(address: string, limit: number): Promise<ActivityItem[]> {
    const res = await this.pool.query(
      `SELECT merged.*,
              COALESCE(bal.balance, 0)::text AS actor_balance,
              t.total_supply::text AS total_supply
       FROM (
         SELECT id,
                CASE WHEN is_buy THEN 'buy' ELSE 'sell' END AS kind,
                tx_hash, token, trader AS actor,
                eth_gross::text AS eth_amount,
                token_amount::text AS token_amount,
                NULL::int AS from_state, NULL::int AS to_state,
                timestamp
         FROM trades WHERE LOWER(token) = LOWER($1)
         UNION ALL
         SELECT id, 'redeem' AS kind,
                tx_hash, token, holder AS actor,
                eth_out::text AS eth_amount,
                tokens::text AS token_amount,
                NULL::int AS from_state, NULL::int AS to_state,
                timestamp
         FROM redemptions WHERE LOWER(token) = LOWER($1)
         UNION ALL
         SELECT id, 'buyback' AS kind,
                tx_hash, token, NULL AS actor,
                eth_spent::text AS eth_amount,
                tokens_burned::text AS token_amount,
                NULL::int AS from_state, NULL::int AS to_state,
                timestamp
         FROM buybacks WHERE LOWER(token) = LOWER($1)
         UNION ALL
         SELECT id,
                CASE
                  WHEN from_state = 0 AND to_state = 1 THEN 'graduation'
                  WHEN to_state = 6 THEN 'expired'
                  ELSE 'state_change'
                END AS kind,
                tx_hash, token, NULL AS actor,
                NULL AS eth_amount, NULL AS token_amount,
                from_state, to_state,
                timestamp
         FROM health_events WHERE LOWER(token) = LOWER($1)
       ) merged
       LEFT JOIN tokens t ON LOWER(t.address) = LOWER(merged.token)
       LEFT JOIN balances bal
         ON LOWER(bal.token) = LOWER(merged.token)
        AND merged.actor IS NOT NULL
        AND LOWER(bal.holder) = LOWER(merged.actor)
       ORDER BY merged.timestamp DESC, merged.id DESC
       LIMIT $2`,
      [address, limit],
    );

    return res.rows.map(mapActivityRow);
  }

  async getTokenTrust(address: string): Promise<TrustBreakdown | null> {
    const res = await this.pool.query(
      `SELECT * FROM tokens WHERE LOWER(address) = LOWER($1) LIMIT 1`,
      [address],
    );
    if (!res.rows[0]) return null;
    return this.buildTrustForRow(res.rows[0]);
  }

  async getPortfolio(account: string): Promise<Portfolio> {
    const [holdingsRes, activityRes] = await Promise.all([
      this.pool.query(
        `SELECT b.balance::text AS user_balance,
                t.*,
                meta.image_url AS cached_image_url
         FROM balances b
         INNER JOIN tokens t ON LOWER(t.address) = LOWER(b.token)
         LEFT JOIN app.token_metadata_cache meta ON meta.metadata_uri = t.metadata_uri
         WHERE LOWER(b.holder) = LOWER($1) AND b.balance > 0
         ORDER BY b.balance DESC`,
        [account],
      ),
      this.pool.query(
        `SELECT acct_activity.*,
                COALESCE(bal.balance, 0)::text AS actor_balance,
                t.total_supply::text AS total_supply
         FROM (
           SELECT id,
                  CASE WHEN is_buy THEN 'buy' ELSE 'sell' END AS kind,
                  tx_hash, token, trader AS actor,
                  eth_gross::text AS eth_amount,
                  token_amount::text AS token_amount,
                  NULL::int AS from_state, NULL::int AS to_state,
                  timestamp
           FROM trades WHERE LOWER(trader) = LOWER($1)
           UNION ALL
           SELECT id, 'redeem' AS kind,
                  tx_hash, token, holder AS actor,
                  eth_out::text AS eth_amount,
                  tokens::text AS token_amount,
                  NULL::int AS from_state, NULL::int AS to_state,
                  timestamp
           FROM redemptions WHERE LOWER(holder) = LOWER($1)
         ) acct_activity
         LEFT JOIN tokens t ON LOWER(t.address) = LOWER(acct_activity.token)
         LEFT JOIN balances bal
           ON LOWER(bal.token) = LOWER(acct_activity.token)
          AND acct_activity.actor IS NOT NULL
          AND LOWER(bal.holder) = LOWER(acct_activity.actor)
         ORDER BY acct_activity.timestamp DESC, acct_activity.id DESC
         LIMIT 30`,
        [account],
      ),
    ]);

    let totalValue = 0n;
    let totalRedeemable = 0n;
    const holdings: Portfolio['holdings'] = [];

    for (const row of holdingsRes.rows) {
      const summary = mapTokenSummaryRow(row);
      const bal = BigInt(String(row['user_balance'] ?? '0'));
      const price = BigInt(summary.lastPriceWei);
      const val = (bal * price) / PARAMS.WAD;

      const vaultEth = BigInt(summary.vaultEth);
      const totalSupply = BigInt(String(row['total_supply'] ?? PARAMS.REF_SUPPLY));
      const poolToken = BigInt(summary.poolToken);
      const approxCirc = totalSupply > poolToken ? totalSupply - poolToken : totalSupply;
      const redeemVal =
        summary.phase === 'graduated' ? quoteFloorRedeem(vaultEth, approxCirc, bal).ethOut : 0n;

      const payoutPerTok = BigInt(String(row['payout_per_token_wei'] ?? '0'));
      const payoutClaimable =
        payoutPerTok > 0n && (summary.healthState === 'Closed' || summary.healthState === 'Expired')
          ? (bal * payoutPerTok) / PARAMS.WAD
          : 0n;

      totalValue += val;
      totalRedeemable += redeemVal;

      holdings.push({
        token: summary,
        balance: bal.toString(),
        valueWei: val.toString(),
        redeemableWei: redeemVal.toString(),
        claimableRewardsWei: '0',
        payoutClaimableWei: payoutClaimable.toString(),
        alert:
          summary.healthState === 'Watch' ||
          summary.healthState === 'Warning' ||
          summary.healthState === 'WindDown' ||
          summary.healthState === 'Expired'
            ? summary.healthState
            : null,
      });
    }

    return {
      account,
      totalValueWei: totalValue.toString(),
      totalRedeemableWei: totalRedeemable.toString(),
      totalClaimableRewardsWei: '0',
      holdings,
      recentActivity: activityRes.rows.map(mapActivityRow),
    };
  }

  async getCreatorDashboard(creator: string): Promise<CreatorDashboard> {
    const nowSec = Math.floor(Date.now() / 1000);
    const res = await this.pool.query(
      `SELECT t.*,
              meta.image_url AS cached_image_url,
              COALESCE(fe.creator_fees, 0)::text AS creator_fees_wei,
              COALESCE(fe.max_creator_fees, 0)::text AS max_creator_fees_wei,
              COALESCE(cc.claimed_fees, 0)::text AS claimed_fees_wei,
              COALESCE(ve.released_vesting, 0)::text AS released_vesting_wei,
              he.last_state_ts AS last_state_ts
       FROM tokens t
       LEFT JOIN app.token_metadata_cache meta ON meta.metadata_uri = t.metadata_uri
       LEFT JOIN (
         SELECT token,
                SUM(creator) AS creator_fees,
                SUM((total * ${PARAMS.FEE_SPLIT_CREATOR_MAX_BPS}) / ${PARAMS.BPS_DENOM}) AS max_creator_fees
         FROM fee_events GROUP BY token
       ) fe ON LOWER(fe.token) = LOWER(t.address)
       LEFT JOIN (
         SELECT token, SUM(amount) AS claimed_fees
         FROM creator_claims GROUP BY token
       ) cc ON LOWER(cc.token) = LOWER(t.address)
       LEFT JOIN (
         SELECT token, SUM(amount) AS released_vesting
         FROM vesting_events WHERE kind = 'released' GROUP BY token
       ) ve ON LOWER(ve.token) = LOWER(t.address)
       LEFT JOIN (
         SELECT token, MAX(timestamp) AS last_state_ts
         FROM health_events GROUP BY token
       ) he ON LOWER(he.token) = LOWER(t.address)
       WHERE LOWER(t.creator) = LOWER($1)
       ORDER BY t.created_at DESC`,
      [creator],
    );

    let totalEarned = 0n;
    let totalClaimable = 0n;
    let totalUnearned = 0n;

    const tokens = res.rows.map((row) => {
      const summary = mapTokenSummaryRow(row);
      const earned = BigInt(String(row['creator_fees_wei'] ?? '0'));
      const maxCreator = BigInt(String(row['max_creator_fees_wei'] ?? '0'));
      const claimed = BigInt(String(row['claimed_fees_wei'] ?? '0'));
      const accrued = earned > claimed ? earned - claimed : 0n;
      const unearned = maxCreator > earned ? maxCreator - earned : 0n;

      totalEarned += earned;
      totalClaimable += accrued;
      totalUnearned += unearned;

      const totalV = (PARAMS.REF_SUPPLY * BigInt(summary.creatorAllocBps)) / 10000n;
      const releasedV = BigInt(String(row['released_vesting_wei'] ?? '0'));
      const unvestedV = totalV > releasedV ? totalV - releasedV : 0n;
      const sinceTs = Number(row['last_state_ts'] ?? summary.graduatedAt ?? summary.createdAt);
      const elapsedSinceGrad = summary.graduatedAt ? Math.max(0, nowSec - summary.graduatedAt) : 0;

      return {
        token: summary,
        accruedFeesWei: accrued.toString(),
        claimedFeesWei: claimed.toString(),
        unearnedFeesToVaultWei: unearned.toString(),
        retentionBps: summary.retentionBps,
        creatorFeeShareBps: summary.graduatedAt
          ? creatorShareBps(elapsedSinceGrad, summary.retentionBps)
          : PARAMS.CREATOR_FIXED_BPS,
        healthState: summary.healthState,
        daysToNextState: computeDaysToNextState(summary.healthState, sinceTs, nowSec),
        vestedWei: releasedV.toString(),
        unvestedWei: unvestedV.toString(),
      };
    });

    return {
      creator,
      totalEarnedWei: totalEarned.toString(),
      totalClaimableWei: totalClaimable.toString(),
      totalUnearnedToVaultWei: totalUnearned.toString(),
      tokens,
    };
  }

  async getLeaderboard(kind: LeaderboardKind, limit: number): Promise<LeaderboardRow[]> {
    const orderBy =
      kind === 'trust'
        ? 'COALESCE(t.trust_score, -1) DESC, t.volume_24h DESC'
        : kind === 'retention'
          ? 't.retention_bps DESC, t.volume_24h DESC'
          : 't.volume_24h DESC';

    const res = await this.pool.query(
      `SELECT t.*,
              meta.image_url AS cached_image_url,
              lr.amount AS reward_wei
       FROM tokens t
       LEFT JOIN app.moderation m ON LOWER(m.token) = LOWER(t.address)
       LEFT JOIN app.token_metadata_cache meta ON meta.metadata_uri = t.metadata_uri
       LEFT JOIN (
         SELECT DISTINCT ON (token) token, amount
         FROM app.leaderboard_rewards
         ORDER BY token, week DESC
       ) lr ON LOWER(lr.token) = LOWER(t.address)
       WHERE COALESCE(m.status, 'visible') != 'hidden'
       ORDER BY ${orderBy}
       LIMIT $1`,
      [limit],
    );

    return res.rows.map((r, idx) => {
      const t = mapTokenSummaryRow(r);
      return {
        rank: idx + 1,
        token: t,
        metricValue:
          kind === 'trust'
            ? String(t.trustScore ?? 0)
            : kind === 'retention'
              ? String(t.retentionBps)
              : t.volume24h,
        metricLabel:
          kind === 'trust' ? 'Trust Score' : kind === 'retention' ? 'Retention bps' : '24h Volume',
        rewardWei: r['reward_wei'] ? String(r['reward_wei']) : null,
      };
    });
  }

  async getGlobalStats(): Promise<GlobalStats> {
    const res = await this.pool.query(`
      SELECT
        COUNT(*)::int AS total_tokens,
        COUNT(*) FILTER (WHERE phase = 'graduated')::int AS graduated_tokens,
        COALESCE(SUM(volume_24h), 0)::text AS volume_24h,
        COALESCE(SUM(trades_24h), 0)::int AS trades_24h,
        COALESCE(SUM(vault_eth), 0)::text AS total_vault,
        COALESCE(SUM(pool_eth), 0)::text AS total_pool
      FROM tokens
    `);
    const r = res.rows[0];
    return {
      totalTokens: Number(r?.['total_tokens'] ?? 0),
      graduatedTokens: Number(r?.['graduated_tokens'] ?? 0),
      totalVolumeWei: String(r?.['volume_24h'] ?? '0'),
      volume24hWei: String(r?.['volume_24h'] ?? '0'),
      trades24h: Number(r?.['trades_24h'] ?? 0),
      totalVaultEthWei: String(r?.['total_vault'] ?? '0'),
      totalPoolEthWei: String(r?.['total_pool'] ?? '0'),
    };
  }

  async subscribeNotifications(sub: NotificationSubInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.notification_subscriptions (account, channel, target, categories, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (account, channel, target)
       DO UPDATE SET categories = EXCLUDED.categories, updated_at = EXCLUDED.updated_at`,
      [
        sub.account.toLowerCase(),
        sub.channel,
        sub.target,
        JSON.stringify(sub.categories),
        Math.floor(Date.now() / 1000),
      ],
    );
  }

  async listModeration(): Promise<ModerationItem[]> {
    const res = await this.pool.query(
      `SELECT token, status, reason, updated_by, updated_at FROM app.moderation ORDER BY updated_at DESC`,
    );
    return res.rows.map((r) => ({
      token: String(r['token']),
      status: r['status'] as 'visible' | 'hidden',
      reason: r['reason'] ? String(r['reason']) : null,
      updatedBy: String(r['updated_by']),
      updatedAt: Number(r['updated_at']),
    }));
  }

  async setModeration(
    token: string,
    status: 'visible' | 'hidden',
    reason: string | null,
    updatedBy: string,
  ): Promise<ModerationItem> {
    const now = Math.floor(Date.now() / 1000);
    await this.pool.query(
      `INSERT INTO app.moderation (token, status, reason, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (token)
       DO UPDATE SET status = EXCLUDED.status, reason = EXCLUDED.reason, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
      [token.toLowerCase(), status, reason, updatedBy, now],
    );
    return { token: token.toLowerCase(), status, reason, updatedBy, updatedAt: now };
  }

  async saveTokenMetadataCache(entry: TokenMetadataCacheInput): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    await this.pool.query(
      `INSERT INTO app.token_metadata_cache (metadata_uri, metadata_hash, image_url, description, links, created_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       ON CONFLICT (metadata_uri)
       DO UPDATE SET
         metadata_hash = EXCLUDED.metadata_hash,
         image_url = COALESCE(EXCLUDED.image_url, app.token_metadata_cache.image_url),
         description = COALESCE(EXCLUDED.description, app.token_metadata_cache.description),
         links = COALESCE(EXCLUDED.links, app.token_metadata_cache.links)`,
      [
        entry.metadataUri,
        entry.metadataHash,
        entry.imageUrl,
        entry.description,
        JSON.stringify(entry.links ?? {}),
        now,
      ],
    );
  }

  async getTokenMetadataImage(metadataUri: string): Promise<string | null> {
    const res = await this.pool.query(
      `SELECT image_url FROM app.token_metadata_cache WHERE metadata_uri = $1 LIMIT 1`,
      [metadataUri],
    );
    const val = res.rows[0]?.['image_url'];
    return val ? String(val) : null;
  }

  private async sumExcludedBalances(row: Record<string, unknown>): Promise<bigint> {
    const excluded = [
      String(row['curve'] ?? '').toLowerCase(),
      String(row['pool'] ?? '').toLowerCase(),
      String(row['vault'] ?? '').toLowerCase(),
      String(row['vesting'] ?? '').toLowerCase(),
      String(row['health'] ?? '').toLowerCase(),
      ZERO_ADDR,
      DEAD_ADDR,
    ].filter(Boolean);
    const res = await this.pool.query(
      `SELECT COALESCE(SUM(balance), 0)::text AS excluded_sum
       FROM balances
       WHERE LOWER(token) = LOWER($1) AND LOWER(holder) = ANY($2::text[])`,
      [String(row['address']), excluded],
    );
    return BigInt(String(res.rows[0]?.['excluded_sum'] ?? '0'));
  }

  private async buildTrustForRow(row: Record<string, unknown>): Promise<TrustBreakdown> {
    const tokenAddr = String(row['address']);
    const creatorAddr = String(row['creator']);
    const lastPrice = BigInt(String(row['last_price_wei'] ?? '0'));
    const floorPrice = BigInt(String(row['floor_price_wei'] ?? '0'));
    const floorRatio = lastPrice > 0n ? Number((floorPrice * 10000n) / lastPrice) / 10000 : 0;
    const creatorAlloc =
      (PARAMS.REF_SUPPLY * BigInt(Number(row['creator_alloc_bps'] ?? 0))) / 10000n;

    const excluded = [
      String(row['curve'] ?? '').toLowerCase(),
      String(row['pool'] ?? '').toLowerCase(),
      String(row['vault'] ?? '').toLowerCase(),
      String(row['vesting'] ?? '').toLowerCase(),
      String(row['health'] ?? '').toLowerCase(),
      ZERO_ADDR,
      DEAD_ADDR,
    ].filter(Boolean);

    const [creatorTradesRes, top10Res, totalNonExclRes] = await Promise.all([
      this.pool.query(
        `SELECT
           COALESCE(SUM(token_amount) FILTER (WHERE is_buy), 0)::text AS bought,
           COALESCE(SUM(token_amount) FILTER (WHERE NOT is_buy), 0)::text AS sold
         FROM trades
         WHERE LOWER(token) = LOWER($1) AND LOWER(trader) = LOWER($2)`,
        [tokenAddr, creatorAddr],
      ),
      this.pool.query(
        `SELECT COALESCE(SUM(balance), 0)::text AS top10_sum
         FROM (
           SELECT balance FROM balances
           WHERE LOWER(token) = LOWER($1)
             AND balance > 0
             AND NOT (LOWER(holder) = ANY($2::text[]))
           ORDER BY balance DESC
           LIMIT 10
         ) top10`,
        [tokenAddr, excluded],
      ),
      this.pool.query(
        `SELECT COALESCE(SUM(balance), 0)::text AS total_sum
         FROM balances
         WHERE LOWER(token) = LOWER($1)
           AND balance > 0
           AND NOT (LOWER(holder) = ANY($2::text[]))`,
        [tokenAddr, excluded],
      ),
    ]);

    const creatorBoughtTokens = BigInt(String(creatorTradesRes.rows[0]?.['bought'] ?? '0'));
    const creatorSoldTokens = BigInt(String(creatorTradesRes.rows[0]?.['sold'] ?? '0'));
    const top10Sum = BigInt(String(top10Res.rows[0]?.['top10_sum'] ?? '0'));
    const totalNonExcl = BigInt(String(totalNonExclRes.rows[0]?.['total_sum'] ?? '0'));
    const top10Share = totalNonExcl > 0n ? Number((top10Sum * 10000n) / totalNonExcl) / 10000 : 0;

    return computeTrustScore({
      phase: String(row['phase'] ?? 'active') as TokenPhase,
      floorRatio,
      retentionBps: Number(row['retention_bps'] ?? 0),
      seedWei: BigInt(String(row['seed_wei'] ?? '0')),
      creatorAllocTokens: creatorAlloc,
      creatorBoughtTokens,
      creatorSoldTokens,
      top10Share,
      healthState: String(row['health_state'] ?? 'PreBond') as HealthState,
    });
  }
}

function mapActivityRow(r: Record<string, unknown>): ActivityItem {
  const fromIdx = r['from_state'] != null ? Number(r['from_state']) : undefined;
  const toIdx = r['to_state'] != null ? Number(r['to_state']) : undefined;
  const actor = r['actor'] ? String(r['actor']) : null;
  let actorHoldingBps: number | undefined;
  if (actor && r['total_supply'] != null) {
    const supply = BigInt(String(r['total_supply']));
    const bal = BigInt(String(r['actor_balance'] ?? '0'));
    if (supply <= 0n || bal <= 0n) {
      actorHoldingBps = 0;
    } else {
      const bps = Number((bal * 10000n) / supply);
      actorHoldingBps = bps === 0 ? 0.5 : Math.min(10000, bps);
    }
  }
  return {
    id: String(r['id']),
    type: String(r['kind']) as ActivityType,
    txHash: String(r['tx_hash']),
    token: String(r['token']),
    actor,
    ethAmount: r['eth_amount'] ? String(r['eth_amount']) : null,
    tokenAmount: r['token_amount'] ? String(r['token_amount']) : null,
    ...(actorHoldingBps !== undefined ? { actorHoldingBps } : {}),
    ...(fromIdx !== undefined ? { fromState: HEALTH_STATE_BY_ENUM[fromIdx] } : {}),
    ...(toIdx !== undefined ? { toState: HEALTH_STATE_BY_ENUM[toIdx] } : {}),
    timestamp: Number(r['timestamp']),
  };
}

function mapTokenSummaryRow(r: Record<string, unknown>): TokenSummary {
  const seedWei = BigInt(String(r['seed_wei'] ?? '0'));
  const tokensSold = BigInt(String(r['tokens_sold'] ?? '0'));
  const lastPrice = BigInt(String(r['last_price_wei'] ?? '0'));
  const floorPrice = BigInt(String(r['floor_price_wei'] ?? '0'));
  const totalSupply = BigInt(String(r['total_supply'] ?? PARAMS.REF_SUPPLY));
  const phase = String(r['phase'] ?? 'active') as TokenPhase;
  const fdv = (lastPrice * totalSupply) / PARAMS.WAD;
  const floorRatioBps =
    phase === 'active' && tokensSold === 0n
      ? 0
      : lastPrice > 0n
        ? Math.min(10000, Number((floorPrice * 10000n) / lastPrice))
        : 0;
  const bondingProgressBps = Number((tokensSold * 10000n) / PARAMS.CURVE_TOKENS);

  return {
    address: String(r['address']),
    creator: String(r['creator']),
    name: String(r['name']),
    symbol: String(r['symbol']),
    metadataUri: String(r['metadata_uri'] ?? ''),
    imageUrl: r['cached_image_url'] ? String(r['cached_image_url']) : null,
    createdAt: Number(r['created_at'] ?? 0),
    seedWei: seedWei.toString(),
    seedTier: getSeedTier(seedWei),
    creatorAllocBps: Number(r['creator_alloc_bps'] ?? 0),
    phase: String(r['phase'] ?? 'active') as TokenPhase,
    healthState: String(r['health_state'] ?? 'PreBond') as HealthState,
    graduatedAt: r['graduated_at'] != null ? Number(r['graduated_at']) : null,
    tokensSold: tokensSold.toString(),
    ethReserve: String(r['eth_reserve'] ?? '0'),
    bondingProgressBps: Math.min(10000, Math.max(0, bondingProgressBps)),
    poolEth: String(r['pool_eth'] ?? '0'),
    poolToken: String(r['pool_token'] ?? '0'),
    vaultEth: String(r['vault_eth'] ?? '0'),
    floorPriceWei: floorPrice.toString(),
    floorRatioBps,
    lastPriceWei: lastPrice.toString(),
    priceChange24hBps: 0,
    fdvWei: fdv.toString(),
    lastTradeAt: Number(r['last_trade_at'] ?? 0),
    holderCount: Number(r['holder_count'] ?? 0),
    volume24h: String(r['volume_24h'] ?? '0'),
    trades24h: Number(r['trades_24h'] ?? 0),
    retentionBps: Number(r['retention_bps'] ?? 0),
    trustScore: r['trust_score'] != null ? Number(r['trust_score']) : null,
    trustGrade: (r['trust_grade'] as TokenSummary['trustGrade']) ?? null,
  };
}
