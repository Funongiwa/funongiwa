import pg from 'pg';
import { PARAMS } from '@funongiwa/config';
import { computeRetentionBps, utcDayBucket, type HolderDaySnapshot } from '../lib/derived.js';

export interface RetentionJobDb {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export interface ComputedRetentionResult {
  token: string;
  retentionBps: number;
  computedAt: number;
}

const ZERO_ADDR = '0x0000000000000000000000000000000000000000';
const DEAD_ADDR = '0x000000000000000000000000000000000000dead';

/**
 * Daily retention computation job (Section 7.3):
 * Computes 30-day non-creator holder retention for all graduated tokens and persists
 * the latest computed values to `app.retention_computed` for the weekly oracle keeper.
 */
export async function runDailyRetentionJob(
  db: RetentionJobDb,
  nowTs = Math.floor(Date.now() / 1000),
): Promise<ComputedRetentionResult[]> {
  await db.query(`
    CREATE SCHEMA IF NOT EXISTS app;
    CREATE TABLE IF NOT EXISTS app.retention_computed (
      token TEXT PRIMARY KEY,
      retention_bps INTEGER NOT NULL,
      computed_at INTEGER NOT NULL
    );
  `);

  const tokRes = await db.query(
    `SELECT address, creator, curve, pool, vault, vesting, rewards, health, graduated_at, total_supply
     FROM tokens
     WHERE phase = 'graduated' AND graduated_at IS NOT NULL`,
  );

  const today = utcDayBucket(nowTs);
  const windowStartDay = today - PARAMS.RETENTION_WINDOW_DAYS;
  const results: ComputedRetentionResult[] = [];

  for (const tok of tokRes.rows) {
    const tokenAddr = String(tok['address']);
    const graduatedAt = Number(tok['graduated_at']);

    const [balRes, daysRes, linksRes] = await Promise.all([
      db.query(
        `SELECT holder, balance::text AS balance FROM balances WHERE LOWER(token) = LOWER($1) AND balance > 0`,
        [tokenAddr],
      ),
      db.query(
        `SELECT holder, day, min_balance::text AS min_balance, end_balance::text AS end_balance
         FROM holder_days
         WHERE LOWER(token) = LOWER($1) AND day >= $2`,
        [tokenAddr, windowStartDay - 30],
      ),
      db.query(`SELECT wallet FROM creator_links WHERE LOWER(token) = LOWER($1)`, [tokenAddr]),
    ]);

    const contractExcluded = new Set<string>([
      ZERO_ADDR,
      DEAD_ADDR,
      String(tok['curve']).toLowerCase(),
      String(tok['pool']).toLowerCase(),
      String(tok['vault']).toLowerCase(),
      String(tok['vesting']).toLowerCase(),
      String(tok['rewards']).toLowerCase(),
      String(tok['health']).toLowerCase(),
    ]);

    const retentionExcluded = new Set<string>([
      ...contractExcluded,
      String(tok['creator']).toLowerCase(),
      ...linksRes.rows.map((r) => String(r['wallet']).toLowerCase()),
    ]);

    const currentBalances = new Map<string, bigint>();
    let contractSum = 0n;
    for (const b of balRes.rows) {
      const holder = String(b['holder']).toLowerCase();
      const bal = BigInt(String(b['balance']));
      currentBalances.set(holder, bal);
      if (contractExcluded.has(holder)) contractSum += bal;
    }

    const totalSupply = BigInt(String(tok['total_supply'] ?? '0'));
    const circulating = totalSupply > contractSum ? totalSupply - contractSum : 0n;

    const holderDays: HolderDaySnapshot[] = daysRes.rows.map((d) => ({
      holder: String(d['holder']),
      day: Number(d['day']),
      minBalance: BigInt(String(d['min_balance'])),
      endBalance: BigInt(String(d['end_balance'])),
    }));

    const retentionBps = computeRetentionBps({
      nowTs,
      graduatedAt,
      circulating,
      excludedWallets: retentionExcluded,
      currentBalances,
      holderDays,
    });

    await db.query(
      `INSERT INTO app.retention_computed (token, retention_bps, computed_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (token)
       DO UPDATE SET retention_bps = EXCLUDED.retention_bps, computed_at = EXCLUDED.computed_at`,
      [tokenAddr.toLowerCase(), retentionBps, nowTs],
    );

    results.push({ token: tokenAddr, retentionBps, computedAt: nowTs });
  }

  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dbUrl = process.env['DATABASE_URL'];
  if (!dbUrl) {
    console.error('DATABASE_URL is required for retention job');
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: dbUrl });
  runDailyRetentionJob(pool)
    .then((res) => {
      console.log(`Computed retention for ${res.length} graduated tokens.`);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
