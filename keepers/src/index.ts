import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { createPublicClient, createWalletClient, http, parseGwei, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { getDeployment, getVerifiedChain, PARAMS } from '@funongiwa/config';
import { KeeperCandidateSource } from './lib/candidates.js';
import { SafeKeeperExecutor } from './lib/tx.js';
import { runPokeKeeper } from './poke.js';
import { runBuybackKeeper } from './buyback.js';
import { runFinalizeKeeper } from './finalize.js';
import { runExpireKeeper } from './expire.js';
import { runRetentionKeeper } from './retention.js';
import { MultiChannelSender, NotifierWorker, startNotifierSubscriber } from './notifier.js';

export const QUEUE_NAMES = {
  poke: 'funongiwa-poke',
  buyback: 'funongiwa-buyback',
  retention: 'funongiwa-retention',
  finalize: 'funongiwa-finalize',
  expire: 'funongiwa-expire',
  notifier: 'funongiwa-notifier',
} as const;

export async function startKeepers(): Promise<void> {
  const chainId = Number(process.env['CHAIN_ID'] ?? '31337');
  const rpcUrl = process.env['RPC_URL'] ?? 'http://127.0.0.1:8545';
  const redisUrl = process.env['REDIS_URL'] ?? 'redis://127.0.0.1:6379';
  const databaseUrl = process.env['DATABASE_URL'];
  const dryRun = (process.env['KEEPER_DRY_RUN'] ?? 'true') !== 'false';
  const keeperKey = process.env['KEEPER_PRIVATE_KEY'] as Hex | undefined;
  const publisherKey = process.env['RETENTION_PUBLISHER_KEY'] as Hex | undefined;

  const chain = getVerifiedChain(chainId);
  const deployment = getDeployment(chainId);
  if (!chain || !deployment) {
    throw new Error(`Missing verified chain or deployment for chainId=${chainId}`);
  }
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be set to start keepers');
  }
  if (
    !keeperKey ||
    keeperKey === '0x0000000000000000000000000000000000000000000000000000000000000000'
  ) {
    throw new Error('KEEPER_PRIVATE_KEY must be set to start keepers');
  }

  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const candidates = new KeeperCandidateSource(databaseUrl, {
    readContract: (args) => publicClient.readContract(args as never),
  });

  const keeperAccount = privateKeyToAccount(keeperKey);
  const keeperWallet = createWalletClient({
    account: keeperAccount,
    chain,
    transport: http(rpcUrl),
  });
  const executor = new SafeKeeperExecutor({
    publicClient,
    walletClient: keeperWallet,
    maxGasPriceWei: parseGwei('50'),
    dryRun,
  });

  const publisherExecutor =
    publisherKey &&
    publisherKey !== '0x0000000000000000000000000000000000000000000000000000000000000000'
      ? new SafeKeeperExecutor({
          publicClient,
          walletClient: createWalletClient({
            account: privateKeyToAccount(publisherKey),
            chain,
            transport: http(rpcUrl),
          }),
          maxGasPriceWei: parseGwei('50'),
          dryRun,
        })
      : executor;

  // Schedule repeatable jobs matching Section 9 intervals
  const schedules: Array<{ queue: string; everyMs: number }> = [
    { queue: QUEUE_NAMES.poke, everyMs: 15 * 60 * 1000 },
    { queue: QUEUE_NAMES.buyback, everyMs: PARAMS.BUYBACK_INTERVAL * 1000 },
    { queue: QUEUE_NAMES.retention, everyMs: 7 * PARAMS.SECONDS_PER_DAY * 1000 },
    { queue: QUEUE_NAMES.finalize, everyMs: 15 * 60 * 1000 },
    { queue: QUEUE_NAMES.expire, everyMs: 15 * 60 * 1000 },
  ];

  for (const s of schedules) {
    const q = new Queue(s.queue, { connection });
    await q.upsertJobScheduler(`${s.queue}-cron`, { every: s.everyMs });
  }

  new Worker(
    QUEUE_NAMES.poke,
    async () => {
      const list = await candidates.fetchPokeCandidates();
      await runPokeKeeper(list, executor);
    },
    { connection, concurrency: 1 },
  );

  new Worker(
    QUEUE_NAMES.buyback,
    async () => {
      const list = await candidates.fetchBuybackCandidates(
        deployment.feeSplitter as Hex,
        deployment.buybackExecutor as Hex,
      );
      await runBuybackKeeper(deployment.buybackExecutor as Hex, list, executor);
    },
    { connection, concurrency: 1 },
  );

  new Worker(
    QUEUE_NAMES.finalize,
    async () => {
      const list = await candidates.fetchFinalizeCandidates();
      await runFinalizeKeeper(list, executor);
    },
    { connection, concurrency: 1 },
  );

  new Worker(
    QUEUE_NAMES.expire,
    async () => {
      const list = await candidates.fetchExpireCandidates();
      await runExpireKeeper(list, executor);
    },
    { connection, concurrency: 1 },
  );

  new Worker(
    QUEUE_NAMES.retention,
    async () => {
      const list = await candidates.fetchRetentionCandidates();
      await runRetentionKeeper(deployment.retentionOracle as Hex, list, publisherExecutor);
    },
    { connection, concurrency: 1 },
  );

  const notifierWorker = new NotifierWorker(
    new MultiChannelSender({
      telegramBotToken: process.env['TELEGRAM_BOT_TOKEN'],
      emailWebhookUrl: process.env['EMAIL_WEBHOOK_URL'],
      emailWebhookKey: process.env['EMAIL_WEBHOOK_KEY'],
      pushWebhookUrl: process.env['PUSH_WEBHOOK_URL'],
      pushWebhookKey: process.env['PUSH_WEBHOOK_KEY'],
      dryRun,
    }),
  );
  startNotifierSubscriber(
    redisUrl,
    (category) => candidates.fetchNotificationSubscribers(category),
    notifierWorker,
  );

  console.log(`FunOnGiwa keepers started (chainId=${chainId}, dryRun=${dryRun})`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startKeepers().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
