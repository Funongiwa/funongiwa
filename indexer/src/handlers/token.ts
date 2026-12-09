import { balances, creatorLinks, holderDays, tokens } from '../../ponder.schema.js';
import { utcDayBucket } from '../lib/derived.js';
import type { PonderEventContext } from './factory.js';

const ZERO_ADDR = '0x0000000000000000000000000000000000000000';
const DEAD_ADDR = '0x000000000000000000000000000000000000dead';

export async function handleTransfer(
  event: {
    args: { from: `0x${string}`; to: `0x${string}`; amount?: bigint; value?: bigint };
    block: { timestamp: bigint };
    log: { address: `0x${string}` };
  },
  context: PonderEventContext,
): Promise<void> {
  const tokenAddr = event.log.address;
  const { from, to } = event.args;
  const value = event.args.amount ?? event.args.value ?? 0n;
  if (value === 0n) return;

  const ts = Number(event.block.timestamp);
  const day = utcDayBucket(ts);
  const tokenRow = await context.db.find(tokens, { address: tokenAddr });
  if (!tokenRow) return;

  const excluded = new Set<string>([
    ZERO_ADDR,
    DEAD_ADDR,
    String(tokenRow['curve']).toLowerCase(),
    String(tokenRow['pool']).toLowerCase(),
    String(tokenRow['vault']).toLowerCase(),
    String(tokenRow['vesting']).toLowerCase(),
    String(tokenRow['rewards']).toLowerCase(),
    String(tokenRow['health']).toLowerCase(),
  ]);

  const creatorLower = String(tokenRow['creator']).toLowerCase();
  const vestingLower = String(tokenRow['vesting']).toLowerCase();
  const poolLower = String(tokenRow['pool']).toLowerCase();

  let holderDelta = 0;

  // Track creator-linked wallets (received tokens from creator or vesting)
  if (
    (from.toLowerCase() === creatorLower || from.toLowerCase() === vestingLower) &&
    !excluded.has(to.toLowerCase())
  ) {
    const existingLink = await context.db.find(creatorLinks, { token: tokenAddr, wallet: to });
    if (!existingLink) {
      await context.db.insert(creatorLinks).values({
        token: tokenAddr,
        wallet: to,
        linkedAt: ts,
      });
    }
  }

  // Update sender balance
  if (from.toLowerCase() !== ZERO_ADDR) {
    const prevRow = await context.db.find(balances, { token: tokenAddr, holder: from });
    const prevBal = prevRow ? (prevRow['balance'] as bigint) : 0n;
    const nextBal = prevBal > value ? prevBal - value : 0n;
    if (!excluded.has(from.toLowerCase()) && prevBal > 0n && nextBal === 0n) {
      holderDelta -= 1;
    }
    if (prevRow) {
      await context.db.update(balances, { token: tokenAddr, holder: from }).set({
        balance: nextBal,
      });
    }
    await upsertHolderDay(context, tokenAddr, from, day, nextBal);
  }

  // Update recipient balance (or decrease totalSupply on burn to zero)
  if (to.toLowerCase() === ZERO_ADDR) {
    const curSupply = tokenRow['totalSupply'] as bigint;
    await context.db.update(tokens, { address: tokenAddr }).set({
      totalSupply: curSupply > value ? curSupply - value : 0n,
      holderCount: Math.max(0, (tokenRow['holderCount'] as number) + holderDelta),
    });
    return;
  }

  const toRow = await context.db.find(balances, { token: tokenAddr, holder: to });
  const prevToBal = toRow ? (toRow['balance'] as bigint) : 0n;
  const isInitialProtocolMint =
    from.toLowerCase() === ZERO_ADDR &&
    (to.toLowerCase() === String(tokenRow['curve']).toLowerCase() ||
      to.toLowerCase() === vestingLower);
  const nextToBal = isInitialProtocolMint ? value : prevToBal + value;
  const acquiredAt =
    from.toLowerCase() === poolLower ? ts : toRow ? (toRow['lastAcquiredAt'] as number) : 0;

  if (!excluded.has(to.toLowerCase()) && prevToBal === 0n && nextToBal > 0n) {
    holderDelta += 1;
  }

  if (!toRow) {
    await context.db.insert(balances).values({
      token: tokenAddr,
      holder: to,
      balance: nextToBal,
      firstSeenAt: ts,
      lastAcquiredAt: acquiredAt,
    });
  } else {
    await context.db.update(balances, { token: tokenAddr, holder: to }).set({
      balance: nextToBal,
      lastAcquiredAt: acquiredAt,
    });
  }
  await upsertHolderDay(context, tokenAddr, to, day, nextToBal);

  if (holderDelta !== 0) {
    await context.db.update(tokens, { address: tokenAddr }).set({
      holderCount: Math.max(0, (tokenRow['holderCount'] as number) + holderDelta),
    });
  }
}

async function upsertHolderDay(
  context: PonderEventContext,
  token: `0x${string}`,
  holder: `0x${string}`,
  day: number,
  newBalance: bigint,
): Promise<void> {
  const existing = await context.db.find(holderDays, { token, holder, day });
  if (!existing) {
    await context.db.insert(holderDays).values({
      token,
      holder,
      day,
      minBalance: newBalance,
      endBalance: newBalance,
    });
  } else {
    const prevMin = existing['minBalance'] as bigint;
    await context.db.update(holderDays, { token, holder, day }).set({
      minBalance: newBalance < prevMin ? newBalance : prevMin,
      endBalance: newBalance,
    });
  }
}
