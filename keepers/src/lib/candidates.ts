import pg from 'pg';
import type { Hex } from 'viem';
import { PARAMS } from '@funongiwa/config';
import { buybackExecutorAbi, feeSplitterAbi, healthMonitorAbi } from '@funongiwa/sdk/abi';
import type { PokeCandidate } from '../poke.js';
import type { BuybackCandidate } from '../buyback.js';
import type { FinalizeCandidate } from '../finalize.js';
import type { ExpireCandidate } from '../expire.js';
import type { RetentionCandidate } from '../retention.js';
import type { NotificationSubscriber } from '../notifier.js';

export interface KeeperDb {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export interface KeeperChainReader {
  readContract(args: {
    address: Hex;
    abi: readonly unknown[];
    functionName: string;
    args?: readonly unknown[];
  }): Promise<unknown>;
}

/**
 * Loads live keeper job candidates from Postgres (Ponder + app tables)
 * enriched with authoritative on-chain state reads.
 */
export class KeeperCandidateSource {
  private readonly db: KeeperDb;

  constructor(
    databaseUrlOrDb: string | KeeperDb,
    private readonly reader: KeeperChainReader,
  ) {
    this.db =
      typeof databaseUrlOrDb === 'string'
        ? new pg.Pool({ connectionString: databaseUrlOrDb })
        : databaseUrlOrDb;
  }

  async fetchPokeCandidates(): Promise<PokeCandidate[]> {
    const res = await this.db.query(
      `SELECT address, health, health_state, graduated_at
       FROM tokens
       WHERE phase = 'graduated'
         AND graduated_at IS NOT NULL
         AND health_state IN ('Healthy', 'Watch', 'Warning')`,
    );

    const out: PokeCandidate[] = [];
    for (const r of res.rows) {
      const health = String(r['health']) as Hex;
      let lastPokeAt = 0;
      try {
        lastPokeAt = Number(
          await this.reader.readContract({
            address: health,
            abi: healthMonitorAbi,
            functionName: 'lastPokeAt',
          }),
        );
      } catch {
        continue;
      }
      out.push({
        token: String(r['address']) as Hex,
        health,
        healthState: String(r['health_state']),
        graduatedAt: Number(r['graduated_at']),
        lastPokeAt,
      });
    }
    return out;
  }

  async fetchBuybackCandidates(
    feeSplitterAddr: Hex,
    buybackExecutorAddr: Hex,
  ): Promise<BuybackCandidate[]> {
    const res = await this.db.query(
      `SELECT address, phase, health_state
       FROM tokens
       WHERE phase = 'graduated'
         AND health_state IN ('Healthy', 'Watch', 'Warning')`,
    );

    const out: BuybackCandidate[] = [];
    for (const r of res.rows) {
      const token = String(r['address']) as Hex;
      try {
        const [escrow, lastAt] = await Promise.all([
          this.reader.readContract({
            address: feeSplitterAddr,
            abi: feeSplitterAbi,
            functionName: 'buybackEscrow',
            args: [token],
          }),
          this.reader.readContract({
            address: buybackExecutorAddr,
            abi: buybackExecutorAbi,
            functionName: 'lastBuybackAt',
            args: [token],
          }),
        ]);
        out.push({
          token,
          phase: String(r['phase']),
          healthState: String(r['health_state']),
          escrowWei: BigInt(escrow as bigint),
          lastBuybackAt: Number(lastAt),
        });
      } catch {
        continue;
      }
    }
    return out;
  }

  async fetchFinalizeCandidates(): Promise<FinalizeCandidate[]> {
    const res = await this.db.query(
      `SELECT address, health, health_state
       FROM tokens
       WHERE health_state = 'WindDown'`,
    );
    return res.rows.map((r) => ({
      token: String(r['address']) as Hex,
      health: String(r['health']) as Hex,
      healthState: String(r['health_state']),
    }));
  }

  async fetchExpireCandidates(nowSec = Math.floor(Date.now() / 1000)): Promise<ExpireCandidate[]> {
    const cutoff = nowSec - PARAMS.EXPIRY_DAYS * PARAMS.SECONDS_PER_DAY;
    const res = await this.db.query(
      `SELECT address, curve, phase, last_trade_at
       FROM tokens
       WHERE phase = 'active' AND last_trade_at <= $1`,
      [cutoff],
    );
    return res.rows.map((r) => ({
      token: String(r['address']) as Hex,
      curve: String(r['curve']) as Hex,
      phase: String(r['phase']),
      lastTradeAt: Number(r['last_trade_at']),
    }));
  }

  async fetchRetentionCandidates(): Promise<RetentionCandidate[]> {
    const res = await this.db.query(
      `SELECT rc.token,
              rc.retention_bps AS computed_bps,
              prev.score_bps AS prev_bps,
              COALESCE(prev.epoch, 0) AS prev_epoch
       FROM app.retention_computed rc
       INNER JOIN tokens t ON LOWER(t.address) = LOWER(rc.token)
       LEFT JOIN (
         SELECT DISTINCT ON (token) token, score_bps, epoch
         FROM retention_scores
         ORDER BY token, epoch DESC
       ) prev ON LOWER(prev.token) = LOWER(rc.token)
       WHERE t.phase = 'graduated'`,
    );
    return res.rows.map((r) => ({
      token: String(r['token']) as Hex,
      previousScoreBps: r['prev_bps'] != null ? Number(r['prev_bps']) : null,
      computedScoreBps: Number(r['computed_bps']),
      nextEpoch: Number(r['prev_epoch'] ?? 0) + 1,
    }));
  }

  async fetchNotificationSubscribers(category: string): Promise<NotificationSubscriber[]> {
    const res = await this.db.query(
      `SELECT account, channel, target, categories
       FROM app.notification_subscriptions
       WHERE categories ? $1`,
      [category],
    );
    return res.rows.map((r) => ({
      account: String(r['account']),
      channel: String(r['channel']) as 'telegram' | 'email' | 'push',
      target: String(r['target']),
      categories: Array.isArray(r['categories']) ? (r['categories'] as string[]) : [],
    }));
  }
}
