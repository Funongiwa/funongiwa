# Runbook: Moderation Takedown

## Policy Boundary

- Moderation is **UI-only**. Smart contracts are permissionless and immutable; no moderator can pause, freeze, or withdraw funds from any token.
- Hiding a token removes it from Discover lists, search results, and Leaderboards while keeping its direct `/token/[address]` route reachable with an explicit moderation notice so holders can always exit or redeem from the floor vault.

## Procedure

1. Review the report (CSAM, credible copyright/trademark takedown, malware metadata URI, or phishing impersonation).
2. Open `@funongiwa/admin` (authenticated via `ADMIN_AUTH_SECRET` and allowlisted admin wallet).
3. Enter the token contract address, select **Hide from listings**, and supply a concise, factual public reason (never include banned marketing words).
4. Confirm:
   - `GET /v1/tokens` no longer includes the token.
   - `GET /v1/tokens/<address>` still resolves with `hidden: true` and `hiddenReason` populated.
   - Direct holders can still trade, sell, redeem from `FloorVault`, and claim `HolderRewards`.
5. Log the moderation decision and requestor reference in the internal audit trail.
