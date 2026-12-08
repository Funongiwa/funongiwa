# FunOnGiwa Operations Runbook Index

## Dedicated Runbooks (`docs/runbooks/`)

- [Pause New Launches (Guardian)](./runbooks/pause-launches.md)
- [RPC Failover](./runbooks/rpc-failover.md)
- [Indexer Resync from Block](./runbooks/indexer-resync.md)
- [Keeper Key Rotation](./runbooks/keeper-key-rotation.md)
- [Wrong-Network & Phishing Report](./runbooks/phishing-wrong-network.md)
- [Moderation Takedown (UI-Only)](./runbooks/moderation-takedown.md)
- [Incident Communication Template](./runbooks/incident-comms.md)

## Local End-to-End Verification

1. `docker compose up -d` (Postgres 16, Redis 7, Anvil 31337).
2. `pnpm gen:params && pnpm test:contracts && pnpm gen:abi`.
3. `pnpm deploy:local` (writes `packages/config/src/deployments/31337.json`).
4. `forge script script/SeedLocal.s.sol:SeedLocal --root contracts --rpc-url http://127.0.0.1:8545 --broadcast`.
5. `pnpm dev` to launch indexer, API, keepers, web, and admin.

## Pre-Mainnet Checklist

See [Assumptions & Open Items](./assumptions.md) and [Smart Contract Audits](../contracts/audits/README.md).
