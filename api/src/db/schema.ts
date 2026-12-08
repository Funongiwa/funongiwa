import { boolean, integer, jsonb, pgSchema, primaryKey, text } from 'drizzle-orm/pg-core';

export const appSchema = pgSchema('app');

export const moderation = appSchema.table('moderation', {
  token: text('token').primaryKey(),
  status: text('status').notNull(), // 'visible' | 'hidden'
  reason: text('reason'),
  updatedBy: text('updated_by').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const creators = appSchema.table('creators', {
  address: text('address').primaryKey(),
  displayName: text('display_name'),
  verified: boolean('verified').notNull().default(false),
  links: jsonb('links').$type<{ x?: string; telegram?: string; website?: string }>(),
});

export const notificationSubscriptions = appSchema.table(
  'notification_subscriptions',
  {
    account: text('account').notNull(),
    channel: text('channel').notNull(), // 'telegram' | 'email' | 'push'
    target: text('target').notNull(),
    categories: jsonb('categories').$type<string[]>().notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.account, table.channel, table.target] })],
);

export const leaderboardRewards = appSchema.table(
  'leaderboard_rewards',
  {
    week: integer('week').notNull(),
    token: text('token').notNull(),
    rank: integer('rank').notNull(),
    amount: text('amount').notNull(),
    paidAt: integer('paid_at'),
  },
  (table) => [primaryKey({ columns: [table.week, table.token] })],
);

export const tokenMetadataCache = appSchema.table('token_metadata_cache', {
  metadataUri: text('metadata_uri').primaryKey(),
  metadataHash: text('metadata_hash').notNull(),
  imageUrl: text('image_url'),
  description: text('description'),
  links: jsonb('links').$type<{ x?: string; telegram?: string; website?: string }>(),
  createdAt: integer('created_at').notNull(),
});
