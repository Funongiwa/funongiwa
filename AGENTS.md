# AGENTS.md — FunOnGiwa Engineering Rules

1. The FunOnGiwa Build Specification (v1.0) is the source of truth. Do not invent features, parameters, or admin powers. If something is ambiguous, pick the safer option and leave a comment `TODO(SPEC): <question>`.
2. All numeric parameters live in one file: `packages/config/params.json`. Run `pnpm gen:params` to generate `contracts/src/Params.sol` and `packages/config/src/params.ts`. Never hard-code a parameter anywhere else.
3. Build milestone by milestone. Finish each milestone's tests before starting the next.
4. Write tests with the code. Contracts require unit, fuzz, and invariant tests. No milestone is done with failing tests, lint errors, or type errors.
5. Smart contracts:
   - No owner on tokens (`LaunchToken`).
   - No upgradeability for core contracts.
   - No function that lets any role withdraw user, pool, vault, or reward funds.
   - Use custom errors, NatSpec, checks-effects-interactions, and reentrancy guards on every ETH-moving function.
6. Never commit secrets. Use `.env` files matching `.env.example`.
7. TypeScript strict mode everywhere. Validate all external input with `zod`. Use `viem` and `wagmi` types generated from ABIs via `pnpm gen:abi`; never hand-write ABIs.
8. Use only the libraries specified in the Build Specification unless a `TODO(SPEC)` explains why another is needed.
9. Keep functions small and files focused. Prefer pure functions for math so they can be tested directly against the canonical test vectors.
10. UI must follow Section 12 of the specification: tokens, components, copy rules, and WCAG 2.2 AA accessibility. Never use the words `safe`, `guaranteed`, `rug-proof`, `risk-free`, `no-risk`, or `sure thing` in any user-facing string.

## Conventions

- Conventional Commits; branch per milestone; one PR per milestone.
- Prettier and ESLint for TypeScript; `forge fmt` for Solidity.
- English source strings with i18n keys (`apps/web/src/i18n/messages/en.json` and `ko.json`).
