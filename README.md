# FunOnGiwa

Token launchpad on the Giwa chain (an OP Stack L2 with ETH as the gas token) featuring a virtual constant-product bonding curve, atomic graduation into a protocol-owned constant-product pool, a reserve-backed floor vault, retention-scaled creator fees, and automatic lifecycle wind-down.

## Workspace Layout

- `packages/config` — Single source of truth for protocol parameters (`params.json`), generator (`pnpm gen:params`), verified chain definitions, and deployment addresses.
- `packages/sdk` — Generated typed ABIs (`pnpm gen:abi`), pure TypeScript mirrors of contract math, custom error map, and shared API/domain types.
- `packages/ui` — Brand design system (tokens, Tailwind preset, logo, accessible components).
- `contracts` — Foundry Solidity 0.8.26 smart contracts, unit/fuzz/invariant/integration tests, and deployment scripts.
- `indexer` — Ponder indexer for Factory and per-token clones, candles, balances, daily stats, and retention computation.
- `api` — Hono REST + WebSocket API with Redis caching, rate limiting, Trust Score computation, IPFS metadata pinning, and Drizzle app schema.
- `keepers` — BullMQ workers (`poke`, `buyback`, `retention`, `finalize`, `expire`, `notifier`).
- `apps/web` — Next.js 15 App Router trader and creator app (EN/KO via `next-intl`).
- `apps/admin` — Next.js 15 moderation and read-only protocol monitoring console.
- `simulation` — Scenario simulations (pump, bleed, panic).
- `brand` — Official logo SVGs and social card assets.
- `docs` — Architecture notes ([architecture.md](./docs/architecture.md)), threat model ([threat-model.md](./docs/threat-model.md)), ADRs, operational runbooks ([docs/runbooks/](./docs/runbooks/)), and Section 17 assumptions ([assumptions.md](./docs/assumptions.md)).
- `ops` — Observability and infrastructure manifests.
- `contracts/audits` — Audit reports and pre-mainnet gate ([README](./contracts/audits/README.md)).

> **Security Notice:** Contracts in this repository are unaudited until independent audits are completed and committed to `contracts/audits/`. See [CHANGELOG.md](./CHANGELOG.md) for version history.

## Quickstart

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm gen:params
pnpm test:contracts
pnpm gen:abi
pnpm dev
```
