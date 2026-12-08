# FunOnGiwa Architecture & Intersection Map

## System Flow

1. **Single Parameter Registry**: `packages/config/params.json` -> `pnpm gen:params` -> `contracts/src/Params.sol` & `packages/config/src/params.ts`.
2. **Smart Contracts -> Typed ABIs**: Foundry compiles `contracts/src/*.sol` -> `pnpm gen:abi` -> `packages/sdk/src/abi/*.ts`.
3. **Deployment Manifests**: `contracts/script/Deploy.s.sol` writes `packages/config/src/deployments/<chainId>.json`, consumed by `indexer`, `api`, `keepers`, `apps/web`, and `apps/admin`.
4. **Indexing & Real-Time API**: Ponder (`indexer/`) indexes `LaunchFactory` and per-token clones into Postgres; Hono (`api/`) serves `/v1/*` with short-TTL Redis caching, rate limits, Trust Score (`trust-v1`), IPFS metadata pinning, Drizzle `app` moderation/notification tables, and WebSocket `/ws` updates.
5. **Permissionless Keepers**: BullMQ workers (`keepers/`) execute `poke`, `buyback`, `retention`, `finalize`, `expire`, and `notifier` with `simulateContract` guards, per-token locks, gas caps, sequential nonces, dry-run flag, and 5-failure circuit breaker.
6. **Frontend**: `apps/web` (Next.js 15, EN/KO via `next-intl`, wagmi/viem, `@funongiwa/ui` tokens & components) enforces verified network/RPC checks, reads live quotes via contract multicall, simulates before writing, decodes custom errors via `@funongiwa/sdk/errors`, and renders dynamic 1200×630 OG cards at `/api/og/[address]`.
