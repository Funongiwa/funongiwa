# FunOnGiwa Threat Model

## Core Invariants

1. **No admin access to funds**: No role (`guardian`, `timelock`, `treasury`, `publisher`, `creator`) can withdraw ETH or tokens from `BondingCurve`, `Pool`, `FloorVault`, `HolderRewards`, or `HealthMonitor` (except `HealthMonitor.sweepExpiredUnclaimed` strictly 180+ days after pre-bond `Expired` state, never in `Closed`).
2. **Ownerless fixed-supply tokens**: `LaunchToken` mints once inside factory-guarded `initialize()` and exposes no owner, pause, blacklist, fee-on-transfer, or post-init mint.
3. **Immutable per-token clones**: Minimal clones (`LibClone`) point to immutable implementations locked in their constructors (`_initialized = true`).
4. **Protocol-favouring rounding**: Curve and pool math use integer floor/ceil rounding against traders so zero-cost round-trip arbitrage is impossible.

## Mitigated Threats

- **Reentrancy**: OpenZeppelin `ReentrancyGuard` on every ETH-moving function + strict checks-effects-interactions.
- **Sniping & Whale Dominance**: 10% -> 1% early fee decay over 300s (excess routed to `FloorVault`), 2% wallet cap for 600s, 5% wallet cap until graduation, one buy per block per recipient.
- **Floor Vault Drain / Flash-Redeem**: 1-hour `REDEEM_HOLD` after acquiring from the pool, 10% UTC-daily vault redemption cap, 2% redemption fee kept inside the vault (monotonic floor appreciation per redemption), `FLOOR_MIN_DENOM` (5% of `REF_SUPPLY`) denominator floor.
- **Oracle Compromise**: `RetentionOracle` enforces max step `2000 bps` per epoch, strictly increasing epochs, 14-day staleness fallback to 0, and bounded creator fee share (`500..3000 bps` of trade fees only).
- **Network Spoofing**: Web app `useVerifiedNetwork` compares chainId and RPC strictly against `packages/config/src/chains.ts` and blocks interaction on mismatch.
