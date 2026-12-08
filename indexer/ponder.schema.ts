import { index, onchainTable, primaryKey } from 'ponder';

export const tokens = onchainTable(
  'tokens',
  (t) => ({
    address: t.hex('address').primaryKey(),
    creator: t.hex('creator').notNull(),
    name: t.text('name').notNull(),
    symbol: t.text('symbol').notNull(),
    metadataUri: t.text('metadata_uri').notNull(),
    metadataHash: t.hex('metadata_hash').notNull(),
    createdAt: t.integer('created_at').notNull(),
    seedWei: t.bigint('seed_wei').notNull(),
    creatorAllocBps: t.integer('creator_alloc_bps').notNull(),
    curve: t.hex('curve').notNull(),
    pool: t.hex('pool').notNull(),
    vault: t.hex('vault').notNull(),
    vesting: t.hex('vesting').notNull(),
    rewards: t.hex('rewards').notNull(),
    health: t.hex('health').notNull(),
    phase: t.text('phase').notNull(), // active | graduated | expired
    healthState: t.text('health_state').notNull(), // PreBond | Healthy | Watch | Warning | WindDown | Closed | Expired
    graduatedAt: t.integer('graduated_at'),
    totalSupply: t.bigint('total_supply').notNull(),
    tokensSold: t.bigint('tokens_sold').notNull(),
    ethReserve: t.bigint('eth_reserve').notNull(),
    poolEth: t.bigint('pool_eth').notNull(),
    poolToken: t.bigint('pool_token').notNull(),
    vaultEth: t.bigint('vault_eth').notNull(),
    floorPriceWei: t.bigint('floor_price_wei').notNull(),
    lastPriceWei: t.bigint('last_price_wei').notNull(),
    lastTradeAt: t.integer('last_trade_at').notNull(),
    holderCount: t.integer('holder_count').notNull(),
    volume24h: t.bigint('volume_24h').notNull(),
    trades24h: t.integer('trades_24h').notNull(),
    retentionBps: t.integer('retention_bps').notNull(),
    payoutPerTokenWei: t.bigint('payout_per_token_wei').notNull(),
    trustScore: t.integer('trust_score'),
    trustGrade: t.text('trust_grade'),
  }),
  (table) => ({
    creatorIdx: index().on(table.creator),
    phaseIdx: index().on(table.phase),
    createdIdx: index().on(table.createdAt),
  }),
);

export const trades = onchainTable(
  'trades',
  (t) => ({
    id: t.text('id').primaryKey(), // txHash-logIndex
    txHash: t.hex('tx_hash').notNull(),
    token: t.hex('token').notNull(),
    trader: t.hex('trader').notNull(),
    isBuy: t.boolean('is_buy').notNull(),
    venue: t.integer('venue').notNull(), // 0 curve, 1 pool
    ethGross: t.bigint('eth_gross').notNull(),
    tokenAmount: t.bigint('token_amount').notNull(),
    feeEth: t.bigint('fee_eth').notNull(),
    priceWei: t.bigint('price_wei').notNull(),
    blockNumber: t.bigint('block_number').notNull(),
    timestamp: t.integer('timestamp').notNull(),
  }),
  (table) => ({
    tokenTsIdx: index().on(table.token, table.timestamp),
    traderIdx: index().on(table.trader),
  }),
);

export const balances = onchainTable(
  'balances',
  (t) => ({
    token: t.hex('token').notNull(),
    holder: t.hex('holder').notNull(),
    balance: t.bigint('balance').notNull(),
    firstSeenAt: t.integer('first_seen_at').notNull(),
    lastAcquiredAt: t.integer('last_acquired_at').notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.token, table.holder] }),
    holderIdx: index().on(table.holder),
  }),
);

export const holderDays = onchainTable(
  'holder_days',
  (t) => ({
    token: t.hex('token').notNull(),
    holder: t.hex('holder').notNull(),
    day: t.integer('day').notNull(),
    minBalance: t.bigint('min_balance').notNull(),
    endBalance: t.bigint('end_balance').notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.token, table.holder, table.day] }),
  }),
);

export const creatorLinks = onchainTable(
  'creator_links',
  (t) => ({
    token: t.hex('token').notNull(),
    wallet: t.hex('wallet').notNull(),
    linkedAt: t.integer('linked_at').notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.token, table.wallet] }),
  }),
);

export const candles = onchainTable(
  'candles',
  (t) => ({
    token: t.hex('token').notNull(),
    interval: t.text('interval').notNull(), // 1m, 5m, 15m, 1h, 4h, 1d
    bucket: t.integer('bucket').notNull(),
    open: t.bigint('open').notNull(),
    high: t.bigint('high').notNull(),
    low: t.bigint('low').notNull(),
    close: t.bigint('close').notNull(),
    volumeEth: t.bigint('volume_eth').notNull(),
    trades: t.integer('trades').notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.token, table.interval, table.bucket] }),
  }),
);

export const feeEvents = onchainTable('fee_events', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  total: t.bigint('total').notNull(),
  creator: t.bigint('creator').notNull(),
  holders: t.bigint('holders').notNull(),
  floor: t.bigint('floor').notNull(),
  buyback: t.bigint('buyback').notNull(),
  treasury: t.bigint('treasury').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const redemptions = onchainTable('redemptions', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  holder: t.hex('holder').notNull(),
  tokens: t.bigint('tokens').notNull(),
  ethOut: t.bigint('eth_out').notNull(),
  feeKept: t.bigint('fee_kept').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const vaultDeposits = onchainTable('vault_deposits', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  from: t.hex('from').notNull(),
  amount: t.bigint('amount').notNull(),
  kind: t.integer('kind').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const rewardClaims = onchainTable('reward_claims', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  account: t.hex('account').notNull(),
  amount: t.bigint('amount').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const creatorClaims = onchainTable('creator_claims', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  account: t.hex('account').notNull(),
  amount: t.bigint('amount').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const buybacks = onchainTable('buybacks', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  ethSpent: t.bigint('eth_spent').notNull(),
  tokensBurned: t.bigint('tokens_burned').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const payoutClaims = onchainTable('payout_claims', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  account: t.hex('account').notNull(),
  tokens: t.bigint('tokens').notNull(),
  eth: t.bigint('eth').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const vestingEvents = onchainTable('vesting_events', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  kind: t.text('kind').notNull(), // started | released
  amount: t.bigint('amount').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const healthEvents = onchainTable('health_events', (t) => ({
  id: t.text('id').primaryKey(),
  txHash: t.hex('tx_hash').notNull(),
  token: t.hex('token').notNull(),
  fromState: t.integer('from_state').notNull(),
  toState: t.integer('to_state').notNull(),
  timestamp: t.integer('timestamp').notNull(),
}));

export const retentionScores = onchainTable(
  'retention_scores',
  (t) => ({
    token: t.hex('token').notNull(),
    epoch: t.integer('epoch').notNull(),
    scoreBps: t.integer('score_bps').notNull(),
    publishedAt: t.integer('published_at').notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.token, table.epoch] }),
  }),
);

export const dailyStats = onchainTable(
  'daily_stats',
  (t) => ({
    token: t.hex('token').notNull(),
    day: t.integer('day').notNull(),
    volumeEth: t.bigint('volume_eth').notNull(),
    trades: t.integer('trades').notNull(),
    distinctTraders: t.integer('distinct_traders').notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.token, table.day] }),
  }),
);

export const dailyTraders = onchainTable(
  'daily_traders',
  (t) => ({
    token: t.hex('token').notNull(),
    day: t.integer('day').notNull(),
    trader: t.hex('trader').notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.token, table.day, table.trader] }),
  }),
);
