# Runbook: Indexer Resync from Block

## Trigger

- Schema migration requiring full backfill, deep chain reorg, or corrupted derived metrics (`holder_days`, `candles`, `retention_computed`).

## Procedure

1. Scale `@funongiwa/indexer` to 0 replicas to prevent concurrent writes.
2. Take a Postgres snapshot (`pg_dump` or Neon branch snapshot) before truncating indexed tables.
3. Set `START_BLOCK` in `@funongiwa/indexer` env to the factory deployment block (or safe checkpoint block prior to the discrepancy).
4. Start `@funongiwa/indexer` against a fresh Ponder schema (`ponder start`) and monitor sync progress via logs and `indexer_lag_seconds`.
5. Once caught up within 5 blocks of head, run the daily retention job (`runDailyRetentionJob`) so `app.retention_computed` is up to date.
6. Flush stale Redis read-cache keys (`tokens:*`, `token:*`, `candles:*`) and verify `/v1/tokens` and `/v1/stats/global` match on-chain state.
