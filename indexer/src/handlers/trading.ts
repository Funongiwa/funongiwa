import { PARAMS } from '@funongiwa/config';
import { candles, dailyStats, dailyTraders, tokens, trades } from '../../ponder.schema.js';
import {
  ALL_CANDLE_INTERVALS,
  candleBucket,
  computeFloorMetrics,
  tradePriceWei,
  utcDayBucket,
} from '../lib/derived.js';
import { publishNotify, publishRealtime } from '../lib/pubsub.js';
import type { PonderEventContext } from './factory.js';

export async function handleTrade(
  event: {
    args: {
      token: `0x${string}`;
      trader: `0x${string}`;
      isBuy: boolean;
      ethGross: bigint;
      tokenAmount: bigint;
      feeEth: bigint;
      ethReserve: bigint;
      tokensSold: bigint;
      venue: number;
    };
    block: { number: bigint; timestamp: bigint };
    transaction: { hash: `0x${string}` };
    log: { logIndex: number };
  },
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  const ts = Number(block.timestamp);
  const priceWei = tradePriceWei(args.ethGross, args.tokenAmount);
  const id = `${transaction.hash}-${log.logIndex}`;

  await context.db.insert(trades).values({
    id,
    txHash: transaction.hash,
    token: args.token,
    trader: args.trader,
    isBuy: args.isBuy,
    venue: args.venue,
    ethGross: args.ethGross,
    tokenAmount: args.tokenAmount,
    feeEth: args.feeEth,
    priceWei,
    blockNumber: block.number,
    timestamp: ts,
  });

  // Update candles across all 6 intervals (1m, 5m, 15m, 1h, 4h, 1d)
  for (const interval of ALL_CANDLE_INTERVALS) {
    const bucket = candleBucket(ts, interval);
    const existing = await context.db.find(candles, {
      token: args.token,
      interval,
      bucket,
    });
    if (!existing) {
      await context.db.insert(candles).values({
        token: args.token,
        interval,
        bucket,
        open: priceWei,
        high: priceWei,
        low: priceWei,
        close: priceWei,
        volumeEth: args.ethGross,
        trades: 1,
      });
    } else {
      const high =
        (existing['high'] as bigint) > priceWei ? (existing['high'] as bigint) : priceWei;
      const low = (existing['low'] as bigint) < priceWei ? (existing['low'] as bigint) : priceWei;
      await context.db.update(candles, { token: args.token, interval, bucket }).set({
        high,
        low,
        close: priceWei,
        volumeEth: (existing['volumeEth'] as bigint) + args.ethGross,
        trades: (existing['trades'] as number) + 1,
      });
    }
  }

  // Update UTC daily stats matching HealthMonitor's on-chain counters
  const day = utcDayBucket(ts);
  const traderSeen = await context.db.find(dailyTraders, {
    token: args.token,
    day,
    trader: args.trader,
  });
  let isNewTrader = false;
  if (!traderSeen) {
    isNewTrader = true;
    await context.db.insert(dailyTraders).values({
      token: args.token,
      day,
      trader: args.trader,
    });
  }

  const stat = await context.db.find(dailyStats, { token: args.token, day });
  if (!stat) {
    await context.db.insert(dailyStats).values({
      token: args.token,
      day,
      volumeEth: args.ethGross,
      trades: 1,
      distinctTraders: isNewTrader ? 1 : 0,
    });
  } else {
    await context.db.update(dailyStats, { token: args.token, day }).set({
      volumeEth: (stat['volumeEth'] as bigint) + args.ethGross,
      trades: (stat['trades'] as number) + 1,
      distinctTraders: (stat['distinctTraders'] as number) + (isNewTrader ? 1 : 0),
    });
  }

  // Update token summary reserves, floor price, & last price
  const tokenRow = await context.db.find(tokens, { address: args.token });
  if (tokenRow) {
    const vaultEth = (tokenRow['vaultEth'] as bigint) ?? 0n;
    const totalSupply = (tokenRow['totalSupply'] as bigint) ?? PARAMS.REF_SUPPLY;
    const circulating =
      args.venue === 0
        ? args.tokensSold
        : totalSupply > args.tokensSold
          ? totalSupply - args.tokensSold
          : 0n;
    const { floorPriceWei } = computeFloorMetrics(vaultEth, circulating, priceWei);
    const patch: Record<string, unknown> = {
      lastPriceWei: priceWei,
      floorPriceWei,
      lastTradeAt: ts,
      volume24h: (tokenRow['volume24h'] as bigint) + args.ethGross,
      trades24h: (tokenRow['trades24h'] as number) + 1,
    };
    if (args.venue === 0) {
      patch['ethReserve'] = args.ethReserve;
      patch['tokensSold'] = args.tokensSold;
    } else {
      patch['poolEth'] = args.ethReserve;
      patch['poolToken'] = args.tokensSold;
    }
    await context.db.update(tokens, { address: args.token }).set(patch);
  }

  await publishRealtime({
    channel: `trades:${args.token.toLowerCase()}`,
    type: 'trade',
    data: {
      id,
      txHash: transaction.hash,
      token: args.token,
      trader: args.trader,
      isBuy: args.isBuy,
      venue: args.venue,
      ethGross: args.ethGross.toString(),
      tokenAmount: args.tokenAmount.toString(),
      priceWei: priceWei.toString(),
      timestamp: ts,
    },
  });
}

export async function handleGraduated(
  event: {
    args: {
      token: `0x${string}`;
      raise: bigint;
      poolEth: bigint;
      vaultEth: bigint;
      poolTokens: bigint;
    };
    block: { timestamp: bigint };
    transaction?: { hash: `0x${string}` };
    log?: { logIndex: number };
  },
  context: PonderEventContext,
): Promise<void> {
  const { args, block } = event;
  const ts = Number(block.timestamp);
  await context.db.update(tokens, { address: args.token }).set({
    phase: 'graduated',
    healthState: 'Healthy',
    graduatedAt: ts,
    ethReserve: 0n,
    poolEth: args.poolEth,
    poolToken: args.poolTokens,
  });

  const tok = await context.db.find(tokens, { address: args.token });
  const symbol = tok ? String(tok['symbol']) : args.token;

  await publishRealtime({
    channel: 'feed:graduated',
    type: 'graduated',
    data: {
      token: args.token,
      symbol,
      poolEth: args.poolEth.toString(),
      vaultEth: args.vaultEth.toString(),
      timestamp: ts,
    },
  });
  await publishRealtime({
    channel: `token:${args.token.toLowerCase()}`,
    type: 'graduated',
    data: { phase: 'graduated', healthState: 'Healthy', timestamp: ts },
  });
  await publishNotify({
    eventId: `${event.transaction?.hash ?? args.token}-${event.log?.logIndex ?? ts}-grad`,
    category: 'graduation',
    token: args.token,
    summary: `$${symbol} graduated into its official pool with ${args.vaultEth.toString()} wei added to the floor vault.`,
  });
}
