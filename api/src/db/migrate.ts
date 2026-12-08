import { pathToFileURL } from 'node:url';
import pg from 'pg';

const MIGRATION_SQL = `
CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE IF NOT EXISTS app.moderation (
  token TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('visible', 'hidden')),
  reason TEXT,
  updated_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app.creators (
  address TEXT PRIMARY KEY,
  display_name TEXT,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  links JSONB
);

CREATE TABLE IF NOT EXISTS app.notification_subscriptions (
  account TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('telegram', 'email', 'push')),
  target TEXT NOT NULL,
  categories JSONB NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account, channel, target)
);

CREATE TABLE IF NOT EXISTS app.leaderboard_rewards (
  week INTEGER NOT NULL,
  token TEXT NOT NULL,
  rank INTEGER NOT NULL,
  amount TEXT NOT NULL,
  paid_at INTEGER,
  PRIMARY KEY (week, token)
);

CREATE TABLE IF NOT EXISTS app.token_metadata_cache (
  metadata_uri TEXT PRIMARY KEY,
  metadata_hash TEXT NOT NULL,
  image_url TEXT,
  description TEXT,
  links JSONB,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app.retention_computed (
  token TEXT PRIMARY KEY,
  retention_bps INTEGER NOT NULL,
  computed_at INTEGER NOT NULL
);
`;

export async function runMigrations(databaseUrl: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    await pool.query(MIGRATION_SQL);
    console.log('App schema migrations complete.');
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env['DATABASE_URL'];
  if (!url) {
    console.error('DATABASE_URL is required for db:migrate');
    process.exit(1);
  }
  runMigrations(url).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
