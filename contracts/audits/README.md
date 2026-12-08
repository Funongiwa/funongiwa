# Smart Contract Audits

> **Unaudited Notice (Spec Section 17):** Nothing in this repository has been audited. Treat all smart contract code in `contracts/src/` as unaudited until independent security audits and a competitive audit are completed and their final reports are committed to this directory.

## Mainnet Audit Gate (Spec Section 15)
Before any Giwa Mainnet deployment:
1. Two independent smart contract audits completed and all Critical/High/Medium findings resolved.
2. One competitive audit closed and remediated.
3. Public bug bounty program live.
4. Multisig and `TimelockController` (48-hour `TIMELOCK_DELAY`) deployment ceremony verified.
5. Static analysis gates (`Slither` and `Aderyn` in `.github/workflows/contracts.yml`) clean with zero unsuppressed High/Medium findings.
6. Line coverage gate (`>= 95%` on `contracts/src/`), CI fuzzing (`1000` runs), and stateful invariants (`256` runs x `50` depth) green.
7. Operational runbooks in `docs/runbooks/` rehearsed end-to-end.
8. Official Giwa Mainnet chain ID, RPC URLs, explorer, and EVM compatibility verified against Giwa documentation.

## Reports
*(Commit signed PDF/Markdown audit reports here as `YYYY-MM-<auditor>-report.md` / `.pdf`.)*
