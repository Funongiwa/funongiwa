import { ponder } from 'ponder:registry';
import { handleLaunched, type PonderEventContext } from './handlers/factory.js';
import { handleGraduated, handleTrade } from './handlers/trading.js';
import { handleTransfer } from './handlers/token.js';
import {
  handleBuybackExecuted,
  handleCreatorClaimed,
  handleExpired,
  handleFeeRouted,
  handlePayoutClaimed,
  handleRedeemed,
  handleRetentionPublished,
  handleRewardsClaimed,
  handleStateChanged,
  handleVaultDeposit,
  handleVestingEvent,
  handleWindDownFinalized,
} from './handlers/lifecycle.js';

ponder.on('LaunchFactory:Launched', async ({ event, context }) => {
  await handleLaunched(event as never, context as unknown as PonderEventContext);
});

ponder.on('BondingCurve:Trade', async ({ event, context }) => {
  await handleTrade(event as never, context as unknown as PonderEventContext);
});

ponder.on('BondingCurve:Graduated', async ({ event, context }) => {
  await handleGraduated(event as never, context as unknown as PonderEventContext);
});

ponder.on('Pool:Trade', async ({ event, context }) => {
  await handleTrade(event as never, context as unknown as PonderEventContext);
});

ponder.on('LaunchToken:Transfer', async ({ event, context }) => {
  await handleTransfer(event as never, context as unknown as PonderEventContext);
});

ponder.on('FloorVault:VaultDeposit', async ({ event, context }) => {
  await handleVaultDeposit(event as never, context as unknown as PonderEventContext);
});

ponder.on('FloorVault:Redeemed', async ({ event, context }) => {
  await handleRedeemed(event as never, context as unknown as PonderEventContext);
});

ponder.on('FeeSplitter:FeeRouted', async ({ event, context }) => {
  await handleFeeRouted(event as never, context as unknown as PonderEventContext);
});

ponder.on('FeeSplitter:CreatorClaimed', async ({ event, context }) => {
  await handleCreatorClaimed(event as never, context as unknown as PonderEventContext);
});

ponder.on('HolderRewards:RewardsClaimed', async ({ event, context }) => {
  await handleRewardsClaimed(event as never, context as unknown as PonderEventContext);
});

ponder.on('BuybackExecutor:BuybackExecuted', async ({ event, context }) => {
  await handleBuybackExecuted(event as never, context as unknown as PonderEventContext);
});

ponder.on('HealthMonitor:StateChanged', async ({ event, context }) => {
  await handleStateChanged(event as never, context as unknown as PonderEventContext);
});

ponder.on('HealthMonitor:WindDownFinalized', async ({ event, context }) => {
  await handleWindDownFinalized(event as never, context as unknown as PonderEventContext);
});

ponder.on('HealthMonitor:PayoutClaimed', async ({ event, context }) => {
  await handlePayoutClaimed(event as never, context as unknown as PonderEventContext);
});

ponder.on('HealthMonitor:Expired', async ({ event, context }) => {
  await handleExpired(event as never, context as unknown as PonderEventContext);
});

ponder.on('CreatorVesting:VestingStarted', async ({ event, context }) => {
  await handleVestingEvent('started', event as never, context as unknown as PonderEventContext);
});

ponder.on('CreatorVesting:VestingReleased', async ({ event, context }) => {
  await handleVestingEvent('released', event as never, context as unknown as PonderEventContext);
});

ponder.on('RetentionOracle:RetentionPublished', async ({ event, context }) => {
  await handleRetentionPublished(event as never, context as unknown as PonderEventContext);
});
