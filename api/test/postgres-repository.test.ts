import { describe, expect, it } from 'vitest';
import { PARAMS } from '@funongiwa/config';
import { PostgresApiRepository, type PgQueryExecutor } from '../src/services/repository.js';

const TOKEN = '0x1111111111111111111111111111111111111111';
const CREATOR = '0x2222222222222222222222222222222222222222';
const HOLDER = '0x3333333333333333333333333333333333333333';

function sampleTokenRow() {
  return {
    address: TOKEN,
    creator: CREATOR,
    name: 'Giwa Tile',
    symbol: 'TILE',
    metadata_uri: 'ipfs://bafkreimeta',
    cached_image_url: 'https://ipfs.io/ipfs/bafkreiimg',
    cached_description: 'Test tile token',
    cached_links: { website: 'https://giwa.io' },
    created_at: 1_700_000_000,
    seed_wei: PARAMS.SEED_TIER_DEEP.toString(),
    creator_alloc_bps: 300,
    curve: '0x4444444444444444444444444444444444444444',
    pool: '0x5555555555555555555555555555555555555555',
    vault: '0x6666666666666666666666666666666666666666',
    vesting: '0x7777777777777777777777777777777777777777',
    rewards: '0x8888888888888888888888888888888888888888',
    health: '0x9999999999999999999999999999999999999999',
    phase: 'graduated',
    health_state: 'Watch',
    graduated_at: 1_700_010_000,
    total_supply: PARAMS.REF_SUPPLY.toString(),
    tokens_sold: PARAMS.CURVE_TOKENS.toString(),
    eth_reserve: '0',
    pool_eth: '3600000000000000000',
    pool_token: PARAMS.POOL_TOKENS.toString(),
    vault_eth: '4400000000000000000',
    floor_price_wei: '5500000000',
    last_price_wei: '24000000000',
    last_trade_at: 1_700_500_000,
    holder_count: 90,
    volume_24h: '2000000000000000000',
    trades_24h: 40,
    retention_bps: 7000,
    payout_per_token_wei: '0',
    trust_score: 82,
    trust_grade: 'A',
    mod_status: null,
    mod_reason: null,
    creator_display_name: 'Giwa Team',
    creator_verified: true,
  };
}

describe('PostgresApiRepository full SQL queries', () => {
  it('merges trades, redemptions, buybacks, and health events in getTokenActivity', async () => {
    const db: PgQueryExecutor = {
      async query(sql) {
        expect(sql).toContain('UNION ALL');
        expect(sql).toContain('FROM redemptions');
        expect(sql).toContain('FROM buybacks');
        expect(sql).toContain('FROM health_events');
        return {
          rows: [
            {
              id: '0x0-0',
              kind: 'buy',
              tx_hash: '0x0',
              token: TOKEN,
              actor: HOLDER,
              eth_amount: '100000000000000000',
              token_amount: '333300000000000000000000000',
              actor_balance: '333300000000000000000000000',
              total_supply: PARAMS.REF_SUPPLY.toString(),
              from_state: null,
              to_state: null,
              timestamp: 1_700_030_000,
            },
            {
              id: '0x1-0',
              kind: 'buyback',
              tx_hash: '0x1',
              token: TOKEN,
              actor: null,
              eth_amount: '10000000000000000',
              token_amount: '400000000000000000000000',
              actor_balance: '0',
              total_supply: PARAMS.REF_SUPPLY.toString(),
              from_state: null,
              to_state: null,
              timestamp: 1_700_020_000,
            },
            {
              id: '0x2-1',
              kind: 'graduation',
              tx_hash: '0x2',
              token: TOKEN,
              actor: null,
              eth_amount: null,
              token_amount: null,
              actor_balance: '0',
              total_supply: PARAMS.REF_SUPPLY.toString(),
              from_state: 0,
              to_state: 1,
              timestamp: 1_700_010_000,
            },
          ],
        };
      },
    };
    const repo = new PostgresApiRepository(db);
    const items = await repo.getTokenActivity(TOKEN, 20);
    expect(items).toHaveLength(3);
    expect(items[0]?.type).toBe('buy');
    expect(items[0]?.actorHoldingBps).toBe(3333);
    expect(items[1]?.type).toBe('buyback');
    expect(items[1]?.actorHoldingBps).toBeUndefined();
    expect(items[2]?.type).toBe('graduation');
    expect(items[2]?.fromState).toBe('PreBond');
    expect(items[2]?.toState).toBe('Healthy');
  });

  it('computes portfolio value, redeemable floor value, and health alerts', async () => {
    const db: PgQueryExecutor = {
      async query(sql) {
        if (sql.includes('FROM balances b')) {
          return {
            rows: [
              {
                ...sampleTokenRow(),
                user_balance: (80_000_000n * PARAMS.WAD).toString(), // 10% of circulating
              },
            ],
          };
        }
        return { rows: [] };
      },
    };

    const repo = new PostgresApiRepository(db);
    const portfolio = await repo.getPortfolio(HOLDER);
    expect(portfolio.holdings).toHaveLength(1);
    expect(BigInt(portfolio.totalValueWei)).toBeGreaterThan(0n);
    expect(BigInt(portfolio.totalRedeemableWei)).toBeGreaterThan(0n);
    expect(portfolio.holdings[0]?.alert).toBe('Watch');
  });

  it('aggregates creator dashboard fees, unearned-to-vault, vesting, and health countdown', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const db: PgQueryExecutor = {
      async query() {
        return {
          rows: [
            {
              ...sampleTokenRow(),
              creator_fees_wei: '150000000000000000',
              max_creator_fees_wei: '300000000000000000',
              claimed_fees_wei: '50000000000000000',
              released_vesting_wei: (10_000_000n * PARAMS.WAD).toString(),
              last_state_ts: nowSec - 4 * 86400, // 4 days into 14d Watch
            },
          ],
        };
      },
    };

    const repo = new PostgresApiRepository(db);
    const dash = await repo.getCreatorDashboard(CREATOR);
    expect(dash.totalEarnedWei).toBe('150000000000000000');
    expect(dash.totalClaimableWei).toBe('100000000000000000');
    expect(dash.totalUnearnedToVaultWei).toBe('150000000000000000');
    expect(dash.tokens[0]?.daysToNextState).toBe(10);
    expect(dash.tokens[0]?.vestedWei).toBe((10_000_000n * PARAMS.WAD).toString());
  });

  it('computes live Trust Score from indexed top10Share and creator trades in getTokenDetail', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const db: PgQueryExecutor = {
      async query(sql) {
        if (sql.includes('LEFT JOIN app.creators')) return { rows: [sampleTokenRow()] };
        if (sql.includes('FILTER (WHERE is_buy)')) {
          return { rows: [{ bought: '0', sold: '0' }] };
        }
        if (sql.includes('top10_sum')) {
          return { rows: [{ top10_sum: (200_000_000n * PARAMS.WAD).toString() }] };
        }
        if (sql.includes('total_sum')) {
          return { rows: [{ total_sum: (800_000_000n * PARAMS.WAD).toString() }] };
        }
        if (sql.includes('FROM daily_stats')) {
          return { rows: [{ sum_vol: '7000000000000000000', sum_traders: 35 }] };
        }
        if (sql.includes('FROM health_events')) {
          return { rows: [{ timestamp: nowSec - 2 * 86400 }] };
        }
        if (sql.includes('FROM redemptions')) {
          return { rows: [{ used_eth: '100000000000000000' }] };
        }
        if (sql.includes('FROM vesting_events')) {
          return { rows: [{ released: '0' }] };
        }
        if (sql.includes('excluded_sum')) {
          return { rows: [{ excluded_sum: (200_000_000n * PARAMS.WAD).toString() }] };
        }
        if (sql.includes('FROM fee_events')) {
          return { rows: [{ total_creator: '80000000000000000' }] };
        }
        if (sql.includes('FROM creator_claims')) {
          return { rows: [{ claimed: '30000000000000000' }] };
        }
        return { rows: [{ bal: '0' }] };
      },
    };

    const repo = new PostgresApiRepository(db);
    const detail = await repo.getTokenDetail(TOKEN);
    expect(detail).not.toBeNull();
    expect(detail!.imageUrl).toBe('https://ipfs.io/ipfs/bafkreiimg');
    expect(detail!.creatorPanel.displayName).toBe('Giwa Team');
    expect(detail!.creatorPanel.accruedFeesWei).toBe('50000000000000000');
    expect(detail!.trust.inputs.top10Share).toBe(0.25);
    expect(detail!.trust.score).toBeGreaterThanOrEqual(75);
    expect(detail!.health.avgTraders7).toBe(5);
    expect(detail!.health.daysToNextState).toBe(12);
  });
});
