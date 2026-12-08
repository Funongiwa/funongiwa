# ADR 0001: Single Parameter Registry and Immutable Minimal Clones

## Context

FunOnGiwa deploys 7 per-token contracts per launch (`LaunchToken`, `BondingCurve`, `Pool`, `FloorVault`, `CreatorVesting`, `HolderRewards`, `HealthMonitor`). Parameter drift between Solidity, TypeScript SDK, indexer, API, and UI would cause quote mismatches or accounting bugs.

## Decision

1. All numeric protocol parameters live solely in `packages/config/params.json`.
2. `pnpm gen:params` validates invariants and generates both `contracts/src/Params.sol` and `packages/config/src/params.ts`.
3. Per-token contracts are deployed via Solady `LibClone.clone` pointing to immutable implementations whose constructors lock `_initialized = true` and bake `immutable factory` into bytecode.
4. Core singletons (`FeeSplitter`, `LaunchFactory`) perform a single irreversible deployer wiring step during deployment; thereafter no contract is upgradeable and no role can move user, pool, vault, or reward funds.

## Consequences

- Parameter changes require deploying a new `LaunchFactory` + implementation suite; existing tokens remain permanently immutable.
- `pnpm gen:abi` keeps all TypeScript consumers type-safe against compiled Foundry artifacts.
