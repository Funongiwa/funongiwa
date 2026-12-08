# Runbook: Pause New Launches (Guardian)

## Scope

Stops new `LaunchFactory.createLaunch` calls immediately during a severe incident without interfering with existing live tokens.

## Power Boundaries

- `guardian` can **only** call `ProtocolConfig.pauseLaunches()`.
- Existing tokens continue trading, redeeming from `FloorVault`, claiming `HolderRewards`, and winding down.
- Unpausing requires a 48-hour (`TIMELOCK_DELAY`) queued proposal from the multisig via `TimelockController`.

## Procedure

1. Confirm the incident warrants halting new launches (active exploit in factory/params, severe chain outage, or critical bug report).
2. From the designated guardian signer, execute:
   ```bash
   cast send "$PROTOCOL_CONFIG" "pauseLaunches()" --rpc-url "$RPC_URL" --ledger
   ```
3. Verify `cast call "$PROTOCOL_CONFIG" "launchesPaused()(bool)" --rpc-url "$RPC_URL"` returns `true`.
4. Post an incident update using [`incident-comms.md`](./incident-comms.md).
5. When root cause is remediated, queue `ProtocolConfig.unpauseLaunches()` through the `TimelockController` multisig and execute after the 48-hour delay.
