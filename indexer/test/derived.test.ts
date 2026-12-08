import { describe, expect, it } from 'vitest';
import { PARAMS } from '@funongiwa/config';
import * as schema from '../ponder.schema.js';
import {
  candleBucket,
  computeFloorMetrics,
  computeRetentionBps,
  fdvWei,
  tradePriceWei,
  utcDayBucket,
} from '../src/lib/derived.js';
import { runDailyRetentionJob, type RetentionJobDb } from '../src/jobs/retentionJob.js';

describe('@funongiwa/indexer derived calculations', () => {
  it('computes trade price, FDV, candle buckets, and floor metrics', () => {
    const price = tradePriceWei(1_000_000_000_000_000_000n, 40_000_000n * PARAMS.WAD);
    expect(price).toBe(25_000_000_000n); // 2.5e-8 ETH/token
    expect(fdvWei(price, PARAMS.REF_SUPPLY)).toBe(25_000_000_000_000_000_000n); // 25 ETH FDV

    expect(candleBucket(1_700_000_123, '1m')).toBe(1_700_000_100);
    expect(candleBucket(1_700_000_123, '5m')).toBe(1_700_000_100);
    expect(candleBucket(1_700_000_123, '1h')).toBe(1_699_999_200);

    const floor = computeFloorMetrics(
      2_500_000_000_000_000_000n,
      PARAMS.CURVE_TOKENS,
      24_000_000_000n,
    );
    expect(floor.floorPriceWei).toBe(3_125_000_000n);
    expect(floor.floorRatioBps).toBe(1302);
  });

  it('computes 30-day holder retention excluding creator and creator-linked wallets', () => {
    const gradTs = 1_700_000_000;
    const nowTs = gradTs + 35 * 86400;
    const endDay = utcDayBucket(nowTs);
    const startDay = endDay - 29;

    // Under 30 days returns 0
    expect(
      computeRetentionBps({
        nowTs: gradTs + 20 * 86400,
        graduatedAt: gradTs,
        circulating: 1000n,
        excludedWallets: new Set(),
        currentBalances: new Map([['0xa', 1000n]]),
        holderDays: [],
      }),
    ).toBe(0);

    // 3 wallets: Alice held 400 steadily (min 300), Bob bought only 5 days ago (0 retained),
    // Creator holds 200 (excluded from both numerator and denominator)
    const bps = computeRetentionBps({
      nowTs,
      graduatedAt: gradTs,
      circulating: 1000n,
      excludedWallets: new Set(['0xcreator']),
      currentBalances: new Map([
        ['0xalice', 400n],
        ['0xbob', 400n],
        ['0xcreator', 200n],
      ]),
      holderDays: [
        { holder: '0xalice', day: startDay - 2, minBalance: 400n, endBalance: 400n },
        { holder: '0xalice', day: startDay + 10, minBalance: 300n, endBalance: 400n },
        { holder: '0xbob', day: endDay - 5, minBalance: 400n, endBalance: 400n },
      ],
    });
    // Eligible circulating = 1000 - 200 = 800; retained = 300 -> 300/800 = 3750 bps
    expect(bps).toBe(3750);
  });

  it('persists computed retention scores in runDailyRetentionJob', async () => {
    const gradTs = 1_700_000_000;
    const nowTs = gradTs + 40 * 86400;
    const endDay = utcDayBucket(nowTs);
    const startDay = endDay - 29;
    const persisted: Array<{ token: string; bps: number }> = [];

    const db: RetentionJobDb = {
      async query(sql, params) {
        if (sql.includes('FROM tokens')) {
          return {
            rows: [
              {
                address: '0x1111111111111111111111111111111111111111',
                creator: '0x2222222222222222222222222222222222222222',
                curve: '0x3333333333333333333333333333333333333333',
                pool: '0x4444444444444444444444444444444444444444',
                vault: '0x5555555555555555555555555555555555555555',
                vesting: '0x6666666666666666666666666666666666666666',
                rewards: '0x7777777777777777777777777777777777777777',
                health: '0x8888888888888888888888888888888888888888',
                graduated_at: gradTs,
                total_supply: '1000',
              },
            ],
          };
        }
        if (sql.includes('FROM balances')) {
          return {
            rows: [
              { holder: '0x4444444444444444444444444444444444444444', balance: '200' }, // pool
              { holder: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', balance: '800' },
            ],
          };
        }
        if (sql.includes('FROM holder_days')) {
          return {
            rows: [
              {
                holder: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                day: startDay - 1,
                min_balance: '800',
                end_balance: '800',
              },
            ],
          };
        }
        if (sql.includes('INSERT INTO app.retention_computed')) {
          persisted.push({ token: String(params?.[0]), bps: Number(params?.[1]) });
        }
        return { rows: [] };
      },
    };

    const res = await runDailyRetentionJob(db, nowTs);
    expect(res).toHaveLength(1);
    expect(res[0]?.retentionBps).toBe(10000);
    expect(persisted).toEqual([
      { token: '0x1111111111111111111111111111111111111111', bps: 10000 },
    ]);
  });

  it('uses explicit snake_case Postgres column names across all Ponder tables', () => {
    for (const [tblName, tbl] of Object.entries(schema)) {
      for (const col of Object.values(tbl as unknown as Record<string, { name?: string }>)) {
        if (col && typeof col === 'object' && typeof col.name === 'string') {
          expect(
            col.name,
            `Table ${tblName} has non-snake_case Postgres column "${col.name}"`,
          ).toMatch(/^[a-z][a-z0-9_]*$/);
        }
      }
    }
  });
});
