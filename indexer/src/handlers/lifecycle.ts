import { HEALTH_STATE_BY_ENUM } from '@funongiwa/sdk/types';
import { computeFloorMetrics } from '../lib/derived.js';
import {
  buybacks,
  creatorClaims,
  feeEvents,
  healthEvents,
  payoutClaims,
  redemptions,
  retentionScores,
  rewardClaims,
  tokens,
  vaultDeposits,
  vestingEvents,
} from '../../ponder.schema.js';
import type { PonderEventContext } from './factory.js';
import { publishNotify, publishRealtime } from '../lib/pubsub.js';

type BaseEvent<A> = {
  args: A;
  block: { timestamp: bigint };
  transaction: { hash: `0x${string}` };
  log: { address: `0x${string}`; logIndex: number };
};

export async function handleVaultDeposit(
  event: BaseEvent<{ token: `0x${string}`; from: `0x${string}`; amount: bigint; kind: number }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  const ts = Number(block.timestamp);
  await context.db.insert(vaultDeposits).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    from: args.from,
    amount: args.amount,
    kind: args.kind,
    timestamp: ts,
  });
  const tok = await context.db.find(tokens, { address: args.token });
  if (tok && args.kind !== 0) {
    // kind 0 seed is already recorded on Launched
    const nextVaultEth = (tok['vaultEth'] as bigint) + args.amount;
    const circulating = (tok['tokensSold'] as bigint) ?? 0n;
    const lastPrice = (tok['lastPriceWei'] as bigint) ?? 0n;
    const { floorPriceWei } = computeFloorMetrics(nextVaultEth, circulating, lastPrice);
    await context.db.update(tokens, { address: args.token }).set({
      vaultEth: nextVaultEth,
      floorPriceWei,
    });
  }
}

export async function handleRedeemed(
  event: BaseEvent<{
    token: `0x${string}`;
    holder: `0x${string}`;
    tokens: bigint;
    ethOut: bigint;
    feeKept: bigint;
    floorPriceAfter: bigint;
  }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  const ts = Number(block.timestamp);
  await context.db.insert(redemptions).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    holder: args.holder,
    tokens: args.tokens,
    ethOut: args.ethOut,
    feeKept: args.feeKept,
    timestamp: ts,
  });
  const tok = await context.db.find(tokens, { address: args.token });
  if (tok) {
    const cur = tok['vaultEth'] as bigint;
    await context.db.update(tokens, { address: args.token }).set({
      vaultEth: cur > args.ethOut ? cur - args.ethOut : 0n,
      floorPriceWei: args.floorPriceAfter,
    });
  }
}

export async function handleFeeRouted(
  event: BaseEvent<{
    token: `0x${string}`;
    total: bigint;
    creator: bigint;
    holders: bigint;
    floor: bigint;
    buyback: bigint;
    treasury: bigint;
  }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  await context.db.insert(feeEvents).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    total: args.total,
    creator: args.creator,
    holders: args.holders,
    floor: args.floor,
    buyback: args.buyback,
    treasury: args.treasury,
    timestamp: Number(block.timestamp),
  });
}

export async function handleCreatorClaimed(
  event: BaseEvent<{ token: `0x${string}`; creator: `0x${string}`; amount: bigint }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  await context.db.insert(creatorClaims).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    account: args.creator,
    amount: args.amount,
    timestamp: Number(block.timestamp),
  });
}

export async function handleRewardsClaimed(
  event: BaseEvent<{ token: `0x${string}`; holder: `0x${string}`; amount: bigint }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  const tok = await context.db.find(tokens, { address: args.token });
  if (!tok || String(tok['rewards']).toLowerCase() !== log.address.toLowerCase()) return;

  await context.db.insert(rewardClaims).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    account: args.holder,
    amount: args.amount,
    timestamp: Number(block.timestamp),
  });
}

export async function handleBuybackExecuted(
  event: BaseEvent<{ token: `0x${string}`; ethSpent: bigint; tokensBurned: bigint }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  await context.db.insert(buybacks).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    ethSpent: args.ethSpent,
    tokensBurned: args.tokensBurned,
    timestamp: Number(block.timestamp),
  });

  await publishRealtime({
    channel: `token:${args.token.toLowerCase()}`,
    type: 'buyback',
    data: {
      ethSpent: args.ethSpent.toString(),
      tokensBurned: args.tokensBurned.toString(),
      timestamp: Number(block.timestamp),
    },
  });
  await publishNotify({
    eventId: `${transaction.hash}-${log.logIndex}`,
    category: 'buyback',
    token: args.token,
    summary: `Buyback burned ${args.tokensBurned.toString()} raw tokens.`,
  });
}

export async function handleStateChanged(
  event: BaseEvent<{ token: `0x${string}`; from: number; to: number; at: bigint }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  const tok = await context.db.find(tokens, { address: args.token });
  if (!tok || String(tok['health']).toLowerCase() !== log.address.toLowerCase()) return;

  await context.db.insert(healthEvents).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    fromState: args.from,
    toState: args.to,
    timestamp: Number(block.timestamp),
  });
  const stateName = HEALTH_STATE_BY_ENUM[args.to] ?? 'PreBond';
  await context.db.update(tokens, { address: args.token }).set({
    healthState: stateName,
    ...(stateName === 'Expired' ? { phase: 'expired' } : {}),
  });

  await publishRealtime({
    channel: `token:${args.token.toLowerCase()}`,
    type: 'state_change',
    data: {
      fromState: HEALTH_STATE_BY_ENUM[args.from] ?? 'PreBond',
      toState: stateName,
      timestamp: Number(block.timestamp),
    },
  });
  await publishNotify({
    eventId: `${transaction.hash}-${log.logIndex}`,
    category: 'health',
    token: args.token,
    summary: `Token health state changed to ${stateName}.`,
  });
}

export async function handleWindDownFinalized(
  event: BaseEvent<{ token: `0x${string}`; payoutEth: bigint; payoutPerToken: bigint }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, log } = event;
  const tok = await context.db.find(tokens, { address: args.token });
  if (!tok || String(tok['health']).toLowerCase() !== log.address.toLowerCase()) return;

  await context.db.update(tokens, { address: args.token }).set({
    healthState: 'Closed',
    poolEth: 0n,
    poolToken: 0n,
    vaultEth: 0n,
    payoutPerTokenWei: args.payoutPerToken,
  });
}

export async function handleExpired(
  event: BaseEvent<{ token: `0x${string}`; payoutPerToken: bigint }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, log } = event;
  const tok = await context.db.find(tokens, { address: args.token });
  if (!tok || String(tok['health']).toLowerCase() !== log.address.toLowerCase()) return;

  await context.db.update(tokens, { address: args.token }).set({
    phase: 'expired',
    healthState: 'Expired',
    vaultEth: 0n,
    payoutPerTokenWei: args.payoutPerToken,
  });
}

export async function handlePayoutClaimed(
  event: BaseEvent<{ token: `0x${string}`; holder: `0x${string}`; tokens: bigint; eth: bigint }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  const tok = await context.db.find(tokens, { address: args.token });
  if (!tok || String(tok['health']).toLowerCase() !== log.address.toLowerCase()) return;

  await context.db.insert(payoutClaims).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    account: args.holder,
    tokens: args.tokens,
    eth: args.eth,
    timestamp: Number(block.timestamp),
  });
}

export async function handleVestingEvent(
  kind: 'started' | 'released',
  event: BaseEvent<{ token: `0x${string}`; start?: bigint; amount?: bigint }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block, transaction, log } = event;
  const tok = await context.db.find(tokens, { address: args.token });
  if (!tok || String(tok['vesting']).toLowerCase() !== log.address.toLowerCase()) return;

  await context.db.insert(vestingEvents).values({
    id: `${transaction.hash}-${log.logIndex}`,
    txHash: transaction.hash,
    token: args.token,
    kind,
    amount: args.amount ?? 0n,
    timestamp: Number(block.timestamp),
  });
}

export async function handleRetentionPublished(
  event: BaseEvent<{ token: `0x${string}`; scoreBps: number; epoch: number }>,
  context: PonderEventContext,
): Promise<void> {
  const { args, block } = event;
  const ts = Number(block.timestamp);
  await context.db.insert(retentionScores).values({
    token: args.token,
    epoch: args.epoch,
    scoreBps: args.scoreBps,
    publishedAt: ts,
  });
  const tok = await context.db.find(tokens, { address: args.token });
  if (tok) {
    await context.db.update(tokens, { address: args.token }).set({
      retentionBps: args.scoreBps,
    });
  }
}
