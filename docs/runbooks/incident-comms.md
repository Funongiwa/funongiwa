# Runbook: Incident Communication Template

## Copy Rules

- State verified facts only; avoid speculation.
- Never use banned words (`safe`, `guaranteed`, `rug-proof`, `risk-free`, `no-risk`, `sure thing`).
- Publish simultaneously in English and Korean for user-impacting incidents.

## Initial Acknowledgement (Target: < 15 minutes)

> **[Status Update — YYYY-MM-DD HH:MM UTC]**
> We are investigating an issue affecting `<component: e.g., API / Indexer / New Launches>` on FunOnGiwa.
>
> - **User funds & live contracts:** `<Factual statement of impact, e.g., Existing token contracts, pools, and floor vaults continue operating normally on-chain.>`
> - **Action taken:** `<e.g., Guardian paused new token launches / Switched to fallback RPC.>`
> - **Next update:** Within 30 minutes at `<status URL>`.

## Resolution Summary

> **[Resolved — YYYY-MM-DD HH:MM UTC]**
> The issue affecting `<component>` has been resolved.
>
> - **Root cause:** `<Concise technical summary>`
> - **Remediation:** `<Actions taken and verification>`
> - **Follow-up:** A full post-mortem will be published in `docs/` within 48 hours.
