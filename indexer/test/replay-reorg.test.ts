import { describe, expect, it } from 'vitest';
import { PARAMS } from '@funongiwa/config';
import {
  balances,
  candles,
  dailyStats,
  dailyTraders,
  healthEvents,
  holderDays,
  redemptions,
  tokens,
  trades,
  vaultDeposits,
} from '../ponder.schema.js';
import { handleLaunched, type PonderEventContext } from '../src/handlers/factory.js';
import { handleTransfer } from '../src/handlers/token.js';
import { handleGraduated, handleTrade } from '../src/handlers/trading.js';
import {
  handleRedeemed,
  handleStateChanged,
  handleVaultDeposit,
} from '../src/handlers/lifecycle.js';
import { computeRetentionBps, utcDayBucket } from '../src/lib/derived.js';

type Row = Record<string, unknown>;

const TABLE_KEYS = new Map<unknown, string[]>([
  [tokens, ['address']],
  [trades, ['id']],
  [balances, ['token', 'holder']],
  [candles, ['token', 'interval', 'bucket']],
  [holderDays, ['token', 'holder', 'day']],
  [dailyStats, ['token', 'day']],
  [dailyTraders, ['token', 'day', 'trader']],
  [vaultDeposits, ['id']],
  [redemptions, ['id']],
  [healthEvents, ['id']],
]);

function keyOf(table: unknown, obj: Row): string {
  const cols = TABLE_KEYS.get(table) ?? ['id'];
  return cols.map((c) => String(obj[c] ?? '').toLowerCase()).join('|');
}

function cloneTableMap(src: Map<unknown, Map<string, Row>>): Map<unknown, Map<string, Row>> {
  const out = new Map<unknown, Map<string, Row>>();
  for (const [table, rows] of src.entries()) {
    const copy = new Map<string, Row>();
    for (const [k, v] of rows.entries()) {
      copy.set(k, { ...v });
    }
    out.set(table, copy);
  }
  return out;
}

class ReorgablePonderDb {
  private tables = new Map<unknown, Map<string, Row>>();
  private snapshots = new Map<number, Map<unknown, Map<string, Row>>>();

  private getTable(table: unknown): Map<string, Row> {
    let m = this.tables.get(table);
    if (!m) {
      m = new Map<string, Row>();
      this.tables.set(table, m);
    }
    return m;
  }

  checkpoint(blockNumber: number): void {
    this.snapshots.set(blockNumber, cloneTableMap(this.tables));
  }

  rollbackTo(blockNumber: number): void {
    const snap = this.snapshots.get(blockNumber);
    if (!snap) throw new Error(`Missing checkpoint for block ${blockNumber}`);
    this.tables = cloneTableMap(snap);
    for (const bn of Array.from(this.snapshots.keys())) {
      if (bn > blockNumber) this.snapshots.delete(bn);
    }
  }

  rowsOf(table: unknown): Row[] {
    return Array.from(this.getTable(table).values());
  }

  serializeAll(): Record<string, Row[]> {
    const entries: Array<[string, unknown]> = [
      ['tokens', tokens],
      ['trades', trades],
      ['balances', balances],
      ['candles', candles],
      ['holderDays', holderDays],
      ['dailyStats', dailyStats],
      ['vaultDeposits', vaultDeposits],
      ['redemptions', redemptions],
      ['healthEvents', healthEvents],
    ];
    const result: Record<string, Row[]> = {};
    for (const [name, tbl] of entries) {
      result[name] = this.rowsOf(tbl).sort((a, b) => keyOf(tbl, a).localeCompare(keyOf(tbl, b)));
    }
    return result;
  }

  asContext(launchMeta: {
    vesting: `0x${string}`;
    rewards: `0x${string}`;
    health: `0x${string}`;
  }): PonderEventContext {
    return {
      db: {
        insert: (table: unknown) => ({
          values: (row: Row) => {
            const k = keyOf(table, row);
            const p = Promise.resolve().then(() => {
              this.getTable(table).set(k, { ...row });
            });
            return Object.assign(p, {
              onConflictDoNothing: async () => {
                if (!this.getTable(table).has(k)) this.getTable(table).set(k, { ...row });
              },
              onConflictDoUpdate: async (fn: (existing: Row) => Row) => {
                const prev = this.getTable(table).get(k);
                this.getTable(table).set(k, prev ? { ...prev, ...fn(prev) } : { ...row });
              },
            });
          },
        }),
        find: async (table: unknown, key: Row) => {
          const found = this.getTable(table).get(keyOf(table, key));
          return found ? { ...found } : null;
        },
        update: (table: unknown, key: Row) => ({
          set: async (patch: Row | ((row: Row) => Row)) => {
            const k = keyOf(table, key);
            const prev = this.getTable(table).get(k);
            if (!prev) return;
            const next = typeof patch === 'function' ? patch(prev) : patch;
            this.getTable(table).set(k, { ...prev, ...next });
          },
        }),
      },
      client: {
        readContract: async () => launchMeta,
      },
    };
  }
}

type RecordedLog = {
  blockNumber: number;
  timestamp: number;
  apply: (ctx: PonderEventContext) => Promise<void>;
};

const FACTORY = '0x000000000000000000000000000000000000f001' as const;
const TOKEN = '0x1111111111111111111111111111111111111111' as const;
const CREATOR = '0x2222222222222222222222222222222222222222' as const;
const CURVE = '0x3333333333333333333333333333333333333333' as const;
const POOL = '0x4444444444444444444444444444444444444444' as const;
const VAULT = '0x5555555555555555555555555555555555555555' as const;
const VESTING = '0x6666666666666666666666666666666666666666' as const;
const REWARDS = '0x7777777777777777777777777777777777777777' as const;
const HEALTH = '0x8888888888888888888888888888888888888888' as const;
const ALICE = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
const BOB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;
const ZERO = '0x0000000000000000000000000000000000000000' as const;

const T0 = 1_760_000_000;

function makeRecordedBaseBlocks(): RecordedLog[] {
  return [
    {
      blockNumber: 100,
      timestamp: T0,
      apply: async (ctx) => {
        await handleLaunched(
          {
            args: {
              token: TOKEN,
              creator: CREATOR,
              curve: CURVE,
              pool: POOL,
              vault: VAULT,
              name: 'Replay Token',
              symbol: 'RPLY',
              metadataURI: 'ipfs://bafkreireplay',
              seedWei: PARAMS.MIN_SEED,
              creatorAllocBps: 0,
            },
            block: { timestamp: BigInt(T0) },
            log: { address: FACTORY },
          },
          ctx,
        );
        await handleTransfer(
          {
            args: { from: ZERO, to: CURVE, amount: PARAMS.CURVE_TOKENS + PARAMS.POOL_TOKENS },
            block: { timestamp: BigInt(T0) },
            log: { address: TOKEN },
          },
          ctx,
        );
      },
    },
    {
      blockNumber: 101,
      timestamp: T0 + 120,
      apply: async (ctx) => {
        const out = 40_000_000n * PARAMS.WAD;
        await handleTransfer(
          {
            args: { from: CURVE, to: ALICE, amount: out },
            block: { timestamp: BigInt(T0 + 120) },
            log: { address: TOKEN },
          },
          ctx,
        );
        await handleTrade(
          {
            args: {
              token: TOKEN,
              trader: ALICE,
              isBuy: true,
              ethGross: 100_000_000_000_000_000n,
              tokenAmount: out,
              feeEth: 6_000_000_000_000_000n,
              ethReserve: 94_000_000_000_000_000n,
              tokensSold: out,
              venue: 0,
            },
            block: { number: 101n, timestamp: BigInt(T0 + 120) },
            transaction: { hash: `0x${'1'.repeat(64)}` },
            log: { logIndex: 0 },
          },
          ctx,
        );
      },
    },
    {
      blockNumber: 102,
      timestamp: T0 + 240,
      apply: async (ctx) => {
        const out = 60_000_000n * PARAMS.WAD;
        await handleTransfer(
          {
            args: { from: CURVE, to: BOB, amount: out },
            block: { timestamp: BigInt(T0 + 240) },
            log: { address: TOKEN },
          },
          ctx,
        );
        await handleTrade(
          {
            args: {
              token: TOKEN,
              trader: BOB,
              isBuy: true,
              ethGross: 200_000_000_000_000_000n,
              tokenAmount: out,
              feeEth: 5_000_000_000_000_000n,
              ethReserve: 289_000_000_000_000_000n,
              tokensSold: 100_000_000n * PARAMS.WAD,
              venue: 0,
            },
            block: { number: 102n, timestamp: BigInt(T0 + 240) },
            transaction: { hash: `0x${'2'.repeat(64)}` },
            log: { logIndex: 0 },
          },
          ctx,
        );
      },
    },
    {
      blockNumber: 103,
      timestamp: T0 + 600,
      apply: async (ctx) => {
        await handleVaultDeposit(
          {
            args: {
              token: TOKEN,
              from: CURVE,
              amount: 2_400_000_000_000_000_000n,
              kind: 1,
            },
            block: { timestamp: BigInt(T0 + 600) },
            transaction: { hash: `0x${'3'.repeat(64)}` },
            log: { address: VAULT, logIndex: 1 },
          },
          ctx,
        );
        await handleGraduated(
          {
            args: {
              token: TOKEN,
              raise: PARAMS.GRAD_RAISE,
              poolEth: 3_600_000_000_000_000_000n,
              vaultEth: 2_400_000_000_000_000_000n,
              poolTokens: PARAMS.POOL_TOKENS,
            },
            block: { timestamp: BigInt(T0 + 600) },
            transaction: { hash: `0x${'3'.repeat(64)}` },
            log: { logIndex: 2 },
          },
          ctx,
        );
      },
    },
  ];
}

function makeOrphanedForkBlocks104To108(): RecordedLog[] {
  return [104, 105, 106, 107, 108].map((bn, i) => ({
    blockNumber: bn,
    timestamp: T0 + 900 + i * 60,
    apply: async (ctx) => {
      await handleTrade(
        {
          args: {
            token: TOKEN,
            trader: BOB,
            isBuy: true,
            ethGross: 500_000_000_000_000_000n,
            tokenAmount: 20_000_000n * PARAMS.WAD,
            feeEth: 5_000_000_000_000_000n,
            ethReserve: 4_100_000_000_000_000_000n + BigInt(i) * 100_000_000_000_000_000n,
            tokensSold: PARAMS.POOL_TOKENS - BigInt(i + 1) * 10_000_000n * PARAMS.WAD,
            venue: 1,
          },
          block: { number: BigInt(bn), timestamp: BigInt(T0 + 900 + i * 60) },
          transaction: { hash: `0x${String(bn).padStart(64, 'e')}` },
          log: { logIndex: 0 },
        },
        ctx,
      );
      if (bn === 108) {
        await handleStateChanged(
          {
            args: { token: TOKEN, from: 1, to: 2, at: BigInt(T0 + 900 + i * 60) },
            block: { timestamp: BigInt(T0 + 900 + i * 60) },
            transaction: { hash: `0x${'f'.repeat(64)}` },
            log: { address: HEALTH, logIndex: 1 },
          },
          ctx,
        );
      }
    },
  }));
}

function makeCanonicalBlocks104To108(): RecordedLog[] {
  return [
    {
      blockNumber: 104,
      timestamp: T0 + 4200,
      apply: async (ctx) => {
        const redeemedTokens = 10_000_000n * PARAMS.WAD;
        await handleTransfer(
          {
            args: { from: ALICE, to: ZERO, amount: redeemedTokens },
            block: { timestamp: BigInt(T0 + 4200) },
            log: { address: TOKEN },
          },
          ctx,
        );
        await handleRedeemed(
          {
            args: {
              token: TOKEN,
              holder: ALICE,
              tokens: redeemedTokens,
              ethOut: 30_625_000_000_000_000n,
              feeKept: 625_000_000_000_000n,
              floorPriceAfter: 3_150_000_000n,
            },
            block: { timestamp: BigInt(T0 + 4200) },
            transaction: { hash: `0x${'c'.repeat(64)}` },
            log: { address: VAULT, logIndex: 0 },
          },
          ctx,
        );
      },
    },
    {
      blockNumber: 105,
      timestamp: T0 + 4300,
      apply: async (ctx) => {
        await handleTrade(
          {
            args: {
              token: TOKEN,
              trader: ALICE,
              isBuy: true,
              ethGross: 150_000_000_000_000_000n,
              tokenAmount: 6_000_000n * PARAMS.WAD,
              feeEth: 1_500_000_000_000_000n,
              ethReserve: 3_748_500_000_000_000_000n,
              tokensSold: PARAMS.POOL_TOKENS - 6_000_000n * PARAMS.WAD,
              venue: 1,
            },
            block: { number: 105n, timestamp: BigInt(T0 + 4300) },
            transaction: { hash: `0x${'d'.repeat(64)}` },
            log: { logIndex: 0 },
          },
          ctx,
        );
      },
    },
  ];
}

async function replay(db: ReorgablePonderDb, logs: RecordedLog[]): Promise<void> {
  const ctx = db.asContext({ vesting: VESTING, rewards: REWARDS, health: HEALTH });
  for (const log of logs) {
    await log.apply(ctx);
    db.checkpoint(log.blockNumber);
  }
}

describe('@funongiwa/indexer log replay and 5-block reorg', () => {
  it('replays recorded Anvil logs into tokens, trades, balances, candles, holder_days, and retention', async () => {
    const db = new ReorgablePonderDb();
    await replay(db, [...makeRecordedBaseBlocks(), ...makeCanonicalBlocks104To108()]);

    const tokenRow = db.rowsOf(tokens)[0]!;
    expect(tokenRow['phase']).toBe('graduated');
    expect(tokenRow['healthState']).toBe('Healthy');
    expect(tokenRow['holderCount']).toBe(2);
    expect(tokenRow['vaultEth']).toBe(
      PARAMS.MIN_SEED + 2_400_000_000_000_000_000n - 30_625_000_000_000_000n,
    );
    expect(db.rowsOf(trades)).toHaveLength(3);
    expect(db.rowsOf(redemptions)).toHaveLength(1);
    expect(db.rowsOf(candles).length).toBeGreaterThanOrEqual(6);

    // Retention 35 days after graduation: Alice held min 30M, Bob held 60M -> 100% of 90M circulating
    const nowTs = T0 + 600 + 35 * 86400;
    const balanceMap = new Map<string, bigint>();
    for (const b of db.rowsOf(balances)) {
      const h = String(b['holder']).toLowerCase();
      if (h === ALICE || h === BOB) balanceMap.set(h, b['balance'] as bigint);
    }
    const hdRows = db
      .rowsOf(holderDays)
      .filter(
        (r) =>
          String(r['holder']).toLowerCase() === ALICE || String(r['holder']).toLowerCase() === BOB,
      )
      .map((r) => ({
        holder: String(r['holder']).toLowerCase(),
        day: Number(r['day']),
        minBalance: r['minBalance'] as bigint,
        endBalance: r['endBalance'] as bigint,
      }));
    const retention = computeRetentionBps({
      nowTs,
      graduatedAt: T0 + 600,
      circulating: 90_000_000n * PARAMS.WAD,
      excludedWallets: new Set([CREATOR]),
      currentBalances: balanceMap,
      holderDays: hdRows,
    });
    expect(utcDayBucket(T0)).toBeLessThan(utcDayBucket(nowTs) - 29);
    expect(retention).toBe(10000);
  });

  it('recovers bit-for-bit identical state after a 5-block reorg rollback (blocks 104-108)', async () => {
    const baseLogs = makeRecordedBaseBlocks();
    const orphanedFork = makeOrphanedForkBlocks104To108();
    const canonicalTail = makeCanonicalBlocks104To108();

    // 1. Indexer follows orphaned fork through block 108, then rolls back 5 blocks to 103
    const reorgDb = new ReorgablePonderDb();
    await replay(reorgDb, [...baseLogs, ...orphanedFork]);
    expect(reorgDb.rowsOf(trades)).toHaveLength(7); // 2 base + 5 orphaned
    expect(reorgDb.rowsOf(tokens)[0]?.['healthState']).toBe('Watch');

    reorgDb.rollbackTo(103);
    expect(reorgDb.rowsOf(trades)).toHaveLength(2);
    expect(reorgDb.rowsOf(tokens)[0]?.['healthState']).toBe('Healthy');

    await replay(reorgDb, canonicalTail);

    // 2. Fresh DB indexing only the canonical chain from genesis
    const freshDb = new ReorgablePonderDb();
    await replay(freshDb, [...baseLogs, ...canonicalTail]);

    expect(reorgDb.serializeAll()).toEqual(freshDb.serializeAll());
  });
});
