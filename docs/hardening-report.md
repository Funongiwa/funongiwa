# M11 & M13 Verification Report — Load Test & Mobile Lighthouse

This report captures verified benchmarks produced against the production `@funongiwa/api` and `@funongiwa/web` builds.

## 1. API & WebSocket Load Test (`api/scripts/load-test.ts`)

Command:

```bash
pnpm --filter @funongiwa/api loadtest
```

Measured against `http://127.0.0.1:4000` (`API_SEED_DEMO=true`, idle CPU):

| Check                    | Workload                                  | Result                                               | Latency / Rate                                                   | Gate                              |
| ------------------------ | ----------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------- |
| HTTP Read Mix (6 routes) | 600 requests, concurrency 30              | `600/600` HTTP 200, `0` 5xx, `0` errors              | `1,692.4 req/s`, `p50 13.3 ms`, **`p95 42.9 ms`**, `p99 53.3 ms` | Pass (`p95 < 250 ms`, `0` 5xx)    |
| Rate Limit Guard         | 135 burst requests from 1 IP              | `120` HTTP 200, `15` HTTP `429 RATE_LIMITED`         | Enforces 120 req / 60s cap                                       | Pass                              |
| WebSocket Fan-Out        | 100 simultaneous clients, 3 channels each | `100/100` connected & `subscribed` acked, `0` errors | `p50 47.9 ms`, **`p95 48.3 ms`**, total `223 ms`                 | Pass (`p95 < 500 ms`, `0` errors) |

## 2. Mobile Lighthouse v12 Audit (M11 Gate: 85+ Mobile Performance)

Measured against production `next start` (`http://localhost:3005`) using Lighthouse v12 default mobile profile (throttled CPU & Slow 4G), 3-run median:

| Route             | Performance Runs | Median Perf | Accessibility | Best Practices | SEO     | Median FCP | Median LCP | Median TBT | CLS |
| ----------------- | ---------------- | ----------- | ------------- | -------------- | ------- | ---------- | ---------- | ---------- | --- |
| `/en` (Discover)  | `93, 89, 88`     | **89**      | **100**       | **100**        | **100** | `1.83 s`   | `2.93 s`   | `274 ms`   | `0` |
| `/en/docs` (Docs) | `89, 86, 89`     | **89**      | **100**       | **100**        | **100** | `1.83 s`   | `2.93 s`   | `270 ms`   | `0` |

Key optimizations verified in build output:

- Enabled `experimental.optimizePackageImports` for `lucide-react` and `@funongiwa/ui` in `apps/web/next.config.ts`.
- Scoped math imports on `/docs` and `/help` to `@funongiwa/sdk/math`.
- Split `DocsView` into a React Server Component with three lightweight `'use client'` simulator islands (`DocsSimulators.tsx`), reducing `/[locale]/docs` First Load JS from `239 kB` to `146 kB`.
- Added mobile icon-only `aria-label` on the Connect Wallet trigger, WCAG 2.5.3 label-in-name on the locale switcher, and sequential `h1 → h2 → h3` headings on Discover to reach `100/100` Accessibility.

## 3. Automated Quality & Contract Gates

- **Foundry (`contracts/`)**: `27/27` tests passing (unit, fuzz, integration, 10 named invariants), `97.52%` line coverage on `src/` (gate: `>=95%`), `contracts/.gas-snapshot` verified cleanly.
- **Playwright (`apps/web/e2e/`)**:
  - `smoke.spec.ts`: Full EN & KO user journeys, interactive Docs simulators, dynamic 1200×630 OG PNG, zero banned words, zero console errors.
  - `a11y-responsive.spec.ts`: `@axe-core/playwright` WCAG 2.2 AA (`0` violations across all 11 routes in light & dark themes), `360px` zero horizontal overflow, keyboard-only navigation.
  - `visual.spec.ts`: 8 cross-theme (`light`/`dark`) and cross-locale (`en`/`ko`) visual regression baselines.
