# Runbook: RPC Failover

## Trigger

- Grafana alert `RpcLatencyHigh` or `RpcErrorRateHigh`.
- Indexer lag exceeding 30 seconds or failed keeper broadcasts.

## Procedure

1. Verify primary Giwa RPC health:
   ```bash
   cast block-number --rpc-url "$RPC_URL"
   cast block-number --rpc-url "$RPC_FALLBACK_URL"
   ```
2. If the primary endpoint is degraded or stale by > 5 blocks while fallback is healthy, promote `RPC_FALLBACK_URL` to `RPC_URL` in the deployment secret manager for:
   - `@funongiwa/indexer`
   - `@funongiwa/keepers`
   - `@funongiwa/web` (`NEXT_PUBLIC_RPC_URL`)
3. Restart `@funongiwa/indexer` and `@funongiwa/keepers` services cleanly; confirm no stuck nonce in the keeper hot wallet (`cast nonce "$KEEPER_ADDRESS"`).
4. Monitor `indexer_lag_seconds` and `rpc_error_rate` for 15 minutes until nominal.
5. Open a vendor ticket with the primary RPC provider before switching back.
