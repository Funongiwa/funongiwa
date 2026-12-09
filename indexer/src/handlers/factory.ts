import { PARAMS } from '@funongiwa/config';
import { curveSpotPriceWei } from '@funongiwa/sdk/math';
import { launchFactoryAbi } from '@funongiwa/sdk/abi';
import { balances, candles, tokens } from '../../ponder.schema.js';
import { ALL_CANDLE_INTERVALS, candleBucket, computeFloorMetrics } from '../lib/derived.js';
import { publishRealtime } from '../lib/pubsub.js';

export interface PonderEventContext {
  db: {
    insert: (table: unknown) => {
      values: (row: Record<string, unknown>) => {
        onConflictDoNothing?: () => Promise<void>;
        onConflictDoUpdate?: (
          fn: (row: Record<string, unknown>) => Record<string, unknown>,
        ) => Promise<void>;
      } & Promise<void>;
    };
    find: (table: unknown, key: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
    update: (
      table: unknown,
      key: Record<string, unknown>,
    ) => {
      set: (
        patch:
          Record<string, unknown> | ((row: Record<string, unknown>) => Record<string, unknown>),
      ) => Promise<void>;
    };
  };
  client: {
    readContract: (args: Record<string, unknown>) => Promise<unknown>;
  };
}

export async function handleLaunched(
  event: {
    args: {
      token: `0x${string}`;
      creator: `0x${string}`;
      curve: `0x${string}`;
      pool: `0x${string}`;
      vault: `0x${string}`;
      name: string;
      symbol: string;
      metadataURI: string;
      seedWei: bigint;
      creatorAllocBps: number;
    };
    block: { timestamp: bigint };
    log: { address: `0x${string}` };
  },
  context: PonderEventContext,
): Promise<void> {
  const { args, block, log } = event;
  const launch = (await context.client.readContract({
    address: log.address,
    abi: launchFactoryAbi,
    functionName: 'launchOf',
    args: [args.token],
  })) as {
    vesting: `0x${string}`;
    rewards: `0x${string}`;
    health: `0x${string}`;
  };

  const creatorAlloc =
    (PARAMS.REF_SUPPLY * BigInt(args.creatorAllocBps)) / BigInt(PARAMS.BPS_DENOM);
  const totalSupply = PARAMS.CURVE_TOKENS + PARAMS.POOL_TOKENS + creatorAlloc;
  const startPrice = curveSpotPriceWei(0n, 0n);
  const { floorPriceWei } = computeFloorMetrics(args.seedWei, 0n, startPrice);
  const ts = Number(block.timestamp);

  await context.db.insert(tokens).values({
    address: args.token,
    creator: args.creator,
    name: args.name,
    symbol: args.symbol,
    metadataUri: args.metadataURI,
    metadataHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
    createdAt: ts,
    seedWei: args.seedWei,
    creatorAllocBps: args.creatorAllocBps,
    curve: args.curve,
    pool: args.pool,
    vault: args.vault,
    vesting: launch.vesting,
    rewards: launch.rewards,
    health: launch.health,
    phase: 'active',
    healthState: 'PreBond',
    graduatedAt: null,
    totalSupply,
    tokensSold: 0n,
    ethReserve: 0n,
    poolEth: 0n,
    poolToken: 0n,
    vaultEth: args.seedWei,
    floorPriceWei,
    lastPriceWei: startPrice,
    lastTradeAt: ts,
    holderCount: 0,
    volume24h: 0n,
    trades24h: 0,
    retentionBps: 0,
    payoutPerTokenWei: 0n,
    trustScore: null,
    trustGrade: null,
  });

  // Seed protocol contract initial balances (on-chain mint Transfer logs fire before Launched).
  const curveInitialBal = PARAMS.CURVE_TOKENS + PARAMS.POOL_TOKENS;
  const existingCurveBal = await context.db.find(balances, {
    token: args.token,
    holder: args.curve,
  });
  if (!existingCurveBal) {
    await context.db.insert(balances).values({
      token: args.token,
      holder: args.curve,
      balance: curveInitialBal,
      firstSeenAt: ts,
      lastAcquiredAt: 0,
    });
  }
  if (creatorAlloc > 0n) {
    const existingVestBal = await context.db.find(balances, {
      token: args.token,
      holder: launch.vesting,
    });
    if (!existingVestBal) {
      await context.db.insert(balances).values({
        token: args.token,
        holder: launch.vesting,
        balance: creatorAlloc,
        firstSeenAt: ts,
        lastAcquiredAt: 0,
      });
    }
  }

  // Seed opening launch-price candle so newly created tokens have an immediate chart baseline.
  for (const interval of ALL_CANDLE_INTERVALS) {
    const bucket = candleBucket(ts, interval);
    const existingCandle = await context.db.find(candles, {
      token: args.token,
      interval,
      bucket,
    });
    if (!existingCandle) {
      await context.db.insert(candles).values({
        token: args.token,
        interval,
        bucket,
        open: startPrice,
        high: startPrice,
        low: startPrice,
        close: startPrice,
        volumeEth: 0n,
        trades: 0,
      });
    }
  }

  await publishRealtime({
    channel: 'feed:new',
    type: 'launched',
    data: {
      address: args.token,
      creator: args.creator,
      name: args.name,
      symbol: args.symbol,
      seedWei: args.seedWei.toString(),
      createdAt: ts,
    },
  });
}
