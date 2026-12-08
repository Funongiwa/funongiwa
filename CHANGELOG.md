# Changelog

All notable changes to FunOnGiwa are documented in this file.
Every parameter or core contract change creates a new template version and a new `LaunchFactory`; existing tokens retain their immutable rules.

## [Unreleased]

### Added

- **M0 Bootstrap & Parameter Registry:** pnpm + Turborepo monorepo, `packages/config/params.json` single source of truth, `pnpm gen:params` codegen for `Params.sol` and `params.ts`, Docker Compose stack (Postgres 16, Redis 7, Anvil).
- **M1–M6 Smart Contracts (Solidity 0.8.26, Paris EVM):** Ownerless `LaunchToken`, `BondingCurve`, `Pool`, `FloorVault`, `FeeSplitter`, `HolderRewards`, `CreatorVesting`, `HealthMonitor`, `BuybackExecutor`, `RetentionOracle`, `ProtocolConfig`, `LaunchFactory`, and `MathLib`.
  - Section 2 canonical vector export (`MathVectors.t.sol` -> `packages/sdk/fixtures/vectors.json`) verified bit-for-bit against `@funongiwa/sdk`.
  - Unit, fuzz (quote-equals-execution, fee conservation, constant product, floor monotonicity), lifecycle integration, and 10 handler-based invariants achieving >97% line coverage on `contracts/src/`.
- **M7 Indexer (`@funongiwa/indexer`):** Ponder schema, factory/token/trading/lifecycle handlers, Redis pub/sub bridge (`funongiwa:realtime`, `funongiwa:notify`), daily 30-day retention calculation job, and deterministic log replay + 5-block reorg test suite.
- **M8 API (`@funongiwa/api`):** Hono REST API, WebSocket hub bridged to Redis pub/sub, Postgres SQL repository, caching, rate limiting, IPFS metadata pinning, and admin moderation endpoints.
- **M9 Keepers (`@funongiwa/keepers`):** BullMQ workers (buyback, retention publisher, health poke, wind-down finalize, pre-bond expiry, alert notifier) with live Postgres + on-chain candidate discovery, dry-run mode, retries, and circuit breaker.
- **M10–M12 UI Kit, Web & Admin (`@funongiwa/ui`, `@funongiwa/web`, `@funongiwa/admin`):** FunOnGiwa brand system (`Ink`, `Celadon`, `Tile Coral`, `Sun`, `Cloud`, `Slate`), RGB channel alpha tokens, light/dark themes, EN/KO localization (`next-intl`), Discover, Token detail (pre-bond & post-bond), 4-step Launch wizard, Portfolio, Creator dashboard, Leaderboards, Help, dynamic `1200x630` OG image route, Admin moderation console, and Playwright E2E + `axe` WCAG 2.2 AA & 360px responsive suite.
- **M13 Operations & CI:** `.github/workflows/{ci,contracts,deploy}.yml` with 95% coverage gate, gas snapshot check, Slither, Aderyn, and Playwright/axe CI checks; dedicated operational runbooks in `docs/runbooks/`, Grafana/Prometheus manifests, Terraform skeleton, and Section 17 assumptions registry.
