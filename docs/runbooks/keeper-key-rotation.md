# Runbook: Keeper Key Rotation

## Key Separation

- `KEEPER_PRIVATE_KEY`: permissionless gas wallet (`poke`, `buyback`, `finalize`, `expire`). Holds minimal gas ETH only; zero privileged roles.
- `RETENTION_PUBLISHER_KEY`: authorized publisher on `RetentionOracle`. Bounded by `RETENTION_MAX_STEP_BPS` (2000 bps per epoch) and 14-day staleness fallback.

## Rotating `KEEPER_PRIVATE_KEY`

1. Generate a fresh EOA keypair in hardware/KMS and fund with small operational ETH (e.g., 0.2 ETH).
2. Update `KEEPER_PRIVATE_KEY` in the secret manager and restart `@funongiwa/keepers`.
3. Sweep remaining gas ETH from the old keeper wallet to the treasury/operations multisig.

## Rotating `RETENTION_PUBLISHER_KEY`

1. Generate the replacement publisher address.
2. Queue `RetentionOracle.setPublisher(newPublisher)` from the multisig via `TimelockController` (48-hour `TIMELOCK_DELAY`).
3. If the old publisher key is compromised, monitor `RetentionPublished` events closely; worst-case drift is capped at `RETENTION_MAX_STEP_BPS` per epoch and never affects user, pool, or vault ETH.
4. Once `TimelockController` executes `setPublisher`, update `RETENTION_PUBLISHER_KEY` in `@funongiwa/keepers` and restart the retention worker.
