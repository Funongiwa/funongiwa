import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { PARAMS } from '@funongiwa/config';
import { curveSpotPriceWei, poolSpotPriceWei } from '@funongiwa/sdk/math';
import { formatBpsPercent, formatEth, formatTinyPriceEth, formatTokenCompact } from '@funongiwa/ui';
import { EarlyFeeInspector, FloorVaultSimulator, RetentionFeeSimulator } from './DocsSimulators.js';

const BPS_DENOM = BigInt(PARAMS.BPS_DENOM);
const GRAD_POOL_ETH = (PARAMS.GRAD_RAISE * BigInt(PARAMS.POOL_SHARE_BPS)) / BPS_DENOM;
const GRAD_VAULT_ETH = (PARAMS.GRAD_RAISE * BigInt(PARAMS.VAULT_SHARE_BPS)) / BPS_DENOM;
const GRAD_POOL_PRICE = poolSpotPriceWei(GRAD_POOL_ETH, PARAMS.POOL_TOKENS);
const CURVE_START_PRICE = curveSpotPriceWei(0n, 0n);
const CURVE_END_PRICE = curveSpotPriceWei(PARAMS.GRAD_RAISE, PARAMS.CURVE_TOKENS);
const CURVE_PRICE_MULTIPLE = (
  Number((CURVE_END_PRICE * 10n) / (CURVE_START_PRICE > 0n ? CURVE_START_PRICE : 1n)) / 10
).toFixed(1);
const CURVE_PCT = Number((PARAMS.CURVE_TOKENS * 100n) / PARAMS.REF_SUPPLY);
const POOL_PCT = Number((PARAMS.POOL_TOKENS * 100n) / PARAMS.REF_SUPPLY);
const CREATOR_MAX_PCT = PARAMS.CREATOR_MAX_ALLOC_BPS / 100;
const NO_CREATOR_SUPPLY = PARAMS.CURVE_TOKENS + PARAMS.POOL_TOKENS;

const GRADE_BANDS = [
  { grade: 'A', range: '80 – 100', tone: 'bg-[var(--grade-a)] text-ink' },
  { grade: 'B', range: '65 – 79', tone: 'bg-[var(--grade-b)] text-ink' },
  { grade: 'C', range: '50 – 64', tone: 'bg-[var(--grade-c)] text-ink' },
  { grade: 'D', range: '35 – 49', tone: 'bg-[var(--grade-d)] text-ink' },
  { grade: 'E', range: '0 – 34', tone: 'bg-[var(--grade-e)] text-ink' },
] as const;

function formatDuration(seconds: number, locale: 'en' | 'ko', compact = false): string {
  if (seconds % 3600 === 0) {
    const h = seconds / 3600;
    if (locale === 'ko') return `${h}시간`;
    return compact ? `${h}h` : `${h} hour${h === 1 ? '' : 's'}`;
  }
  if (seconds % 60 === 0) {
    const m = seconds / 60;
    if (locale === 'ko') return `${m}분`;
    return compact ? `${m}m` : `${m} minute${m === 1 ? '' : 's'}`;
  }
  if (locale === 'ko') return `${seconds}초`;
  return compact ? `${seconds}s` : `${seconds} seconds`;
}

export async function DocsView({ locale }: { locale: string }) {
  const t = await getTranslations('docs');
  const tFloor = await getTranslations('floor');
  const tTrust = await getTranslations('trust');
  const tDisclosure = await getTranslations('disclosure');
  const uiLocale: 'en' | 'ko' = locale === 'ko' ? 'ko' : 'en';

  const sections = [
    { id: 'overview', label: t('toc.overview'), short: t('toc.overviewShort') },
    { id: 'supply', label: t('toc.supply'), short: t('toc.supplyShort') },
    { id: 'bonding-curve', label: t('toc.curve'), short: t('toc.curveShort') },
    { id: 'graduation-pool', label: t('toc.graduation'), short: t('toc.graduationShort') },
    { id: 'floor-vault', label: t('toc.floor'), short: t('toc.floorShort') },
    { id: 'fees-retention', label: t('toc.fees'), short: t('toc.feesShort') },
    { id: 'lifecycle', label: t('toc.lifecycle'), short: t('toc.lifecycleShort') },
    { id: 'trust-score', label: t('toc.trust'), short: t('toc.trustShort') },
    { id: 'security-params', label: t('toc.security'), short: t('toc.securityShort') },
  ] as const;

  const trustComponents = [
    { name: t('trustCompFloor'), points: 25 },
    { name: t('trustCompRetention'), points: 20 },
    {
      name: t('trustCompSeed', {
        starter: formatEth(PARAMS.MIN_SEED),
        standard: formatEth(PARAMS.SEED_TIER_STANDARD),
        deep: formatEth(PARAMS.SEED_TIER_DEEP),
      }),
      points: 15,
    },
    { name: t('trustCompConduct'), points: 15 },
    { name: t('trustCompDist'), points: 15 },
    { name: t('trustCompHealth'), points: 10 },
  ] as const;

  const paramRows = [
    {
      group: 'Supply',
      key: 'REF_SUPPLY',
      value: `${formatTokenCompact(PARAMS.REF_SUPPLY, uiLocale)}`,
      note: 'Fixed reference supply; unallocated creator tokens are never minted',
    },
    {
      group: 'Supply',
      key: 'CURVE_TOKENS / POOL_TOKENS',
      value: `${CURVE_PCT}% / ${POOL_PCT}%`,
      note: `${formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale)} curve + ${formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale)} pool`,
    },
    {
      group: 'Supply',
      key: 'CREATOR_MAX_ALLOC_BPS',
      value: `${CREATOR_MAX_PCT}% (${PARAMS.VESTING_DURATION_DAYS}d)`,
      note: 'Linearly vested in CreatorVesting starting at graduation',
    },
    {
      group: 'Launch',
      key: 'CREATION_FEE / MIN_SEED',
      value: `${formatEth(PARAMS.CREATION_FEE)} / ${formatEth(PARAMS.MIN_SEED)} ETH`,
      note: `Non-refundable seed goes straight to FloorVault; ${formatDuration(PARAMS.LAUNCH_COOLDOWN, 'en', true)} creator cooldown`,
    },
    {
      group: 'Curve',
      key: 'GRAD_RAISE (X₀ / Y₀)',
      value: `${formatEth(PARAMS.GRAD_RAISE)} ETH`,
      note: `Virtual reserves X₀ = ${formatEth(PARAMS.X0)} ETH, Y₀ = ${formatTokenCompact(PARAMS.Y0, uiLocale)}`,
    },
    {
      group: 'Curve',
      key: 'EARLY_FEE_START_BPS',
      value: `${formatBpsPercent(PARAMS.EARLY_FEE_START_BPS, 0)} → ${formatBpsPercent(PARAMS.FEE_BPS, 0)}`,
      note: `Linear decay over ${PARAMS.EARLY_DURATION}s (${PARAMS.EARLY_DURATION / 60} min); excess sent to FloorVault`,
    },
    {
      group: 'Curve',
      key: 'WALLET_CAP_EARLY / STD',
      value: `${PARAMS.WALLET_CAP_EARLY_BPS / 100}% / ${PARAMS.WALLET_CAP_BPS / 100}%`,
      note: `Early cap for ${PARAMS.EARLY_CAP_WINDOW / 60} min + 1 buy per block per wallet`,
    },
    {
      group: 'Graduation',
      key: 'POOL_SHARE / VAULT_SHARE',
      value: `${PARAMS.POOL_SHARE_BPS / 100}% / ${PARAMS.VAULT_SHARE_BPS / 100}%`,
      note: `${formatEth(GRAD_POOL_ETH)} ETH to protocol-owned Pool + ${formatEth(GRAD_VAULT_ETH)} ETH to FloorVault`,
    },
    {
      group: 'Floor',
      key: 'REDEEM_FEE / DAILY_CAP',
      value: `${formatBpsPercent(PARAMS.REDEEM_FEE_BPS, 0)} / ${formatBpsPercent(PARAMS.REDEEM_DAILY_CAP_BPS, 0)}`,
      note: `Redemption fee stays in vault; ${formatDuration(PARAMS.REDEEM_HOLD, 'en', true)} hold after pool buys; UTC daily cap`,
    },
    {
      group: 'Fees',
      key: 'FEE_SPLIT (C/H/F/B/T)',
      value: `${PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100}/${PARAMS.FEE_SPLIT_HOLDERS_BPS / 100}/${PARAMS.FEE_SPLIT_FLOOR_BPS / 100}/${PARAMS.FEE_SPLIT_BUYBACK_BPS / 100}/${PARAMS.FEE_SPLIT_TREASURY_BPS / 100}%`,
      note: `Creator scales ${PARAMS.CREATOR_MIN_BPS / 100}%–${PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100}% by ${PARAMS.RETENTION_WINDOW_DAYS}d retention; unearned goes to FloorVault`,
    },
    {
      group: 'Buyback',
      key: 'BUYBACK_INTERVAL / IMPACT',
      value: `${formatDuration(PARAMS.BUYBACK_INTERVAL, 'en', true)} / ≤ ${formatBpsPercent(PARAMS.BUYBACK_MAX_IMPACT_BPS, 0)}`,
      note: `Permissionless execution every ${formatDuration(PARAMS.BUYBACK_INTERVAL, 'en')}; max ${PARAMS.BUYBACK_MAX_BPS / 100}% of escrow per run; tokens burned`,
    },
    {
      group: 'Lifecycle',
      key: 'EXPIRY / GRACE / WATCH / WARN',
      value: `${PARAMS.EXPIRY_DAYS}d / ${PARAMS.GRACE_DAYS}d / ${PARAMS.WATCH_DAYS}d / ${PARAMS.WARNING_DAYS}d`,
      note: `Recovers after ${PARAMS.RECOVERY_DAYS} healthy days or +${PARAMS.TOPUP_RECOVER_BPS / 100}% FloorVault top-up`,
    },
    {
      group: 'Governance',
      key: 'TIMELOCK_DELAY',
      value: `${PARAMS.TIMELOCK_DELAY / 3600} hours`,
      note: 'Applies to future factory config only; existing tokens remain immutable',
    },
  ];

  const lifecycleStages = [
    {
      title: t('stage1Title'),
      meta: `≥ ${formatEth(PARAMS.MIN_SEED)} ETH`,
      body: t('stage1Body', { creationFee: formatEth(PARAMS.CREATION_FEE) }),
    },
    {
      title: t('stage2Title'),
      meta: t('stage2Badge', { gradEth: formatEth(PARAMS.GRAD_RAISE) }),
      body: t('stage2Body', {
        curveTokens: formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale),
      }),
    },
    {
      title: t('stage3Title'),
      meta: `${PARAMS.POOL_SHARE_BPS / 100}% / ${PARAMS.VAULT_SHARE_BPS / 100}%`,
      body: t('stage3Body', {
        poolEth: formatEth(GRAD_POOL_ETH),
        poolTokens: formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale),
        vaultEth: formatEth(GRAD_VAULT_ETH),
      }),
    },
    {
      title: t('stage4Title'),
      meta: t('stage4Badge'),
      body: t('stage4Body'),
    },
  ];

  const healthStates = [
    {
      name: t('statePreBond'),
      body: t('statePreBondBody', { days: PARAMS.EXPIRY_DAYS }),
    },
    {
      name: t('stateHealthy', { days: PARAMS.GRACE_DAYS }),
      body: t('stateHealthyBody', { days: PARAMS.GRACE_DAYS }),
    },
    {
      name: t('stateWatch', { days: PARAMS.WATCH_DAYS }),
      body: t('stateWatchBody', {
        windowDays: PARAMS.HEALTH_WINDOW_DAYS,
        volPct: PARAMS.LOW_VOLUME_BPS / 100,
        traders: PARAMS.LOW_TRADERS,
      }),
    },
    {
      name: t('stateWarning', { days: PARAMS.WARNING_DAYS }),
      body: t('stateWarningBody', { watchDays: PARAMS.WATCH_DAYS }),
    },
    {
      name: t('stateRecovery'),
      body: t('stateRecoveryBody', {
        recoveryDays: PARAMS.RECOVERY_DAYS,
        topUpPct: PARAMS.TOPUP_RECOVER_BPS / 100,
      }),
    },
    {
      name: t('stateWindDown'),
      body: t('stateWindDownBody', { sweepDays: PARAMS.EXPIRED_UNCLAIMED_DAYS }),
    },
  ];

  return (
    <div className="mx-auto max-w-[1120px] py-2 pb-12">
      {/* Mobile quick jump bar — clean horizontal docs tabs */}
      <nav
        aria-label={t('quickLinksAria')}
        className="mb-6 flex gap-4 overflow-x-auto border-b border-border pb-2.5 lg:hidden"
      >
        {sections.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="inline-flex min-h-[36px] shrink-0 items-center text-xs font-medium text-muted transition-colors hover:text-text"
          >
            {s.short}
          </a>
        ))}
      </nav>

      {/* Standard 2-Column Documentation Layout: Minimal Left TOC + Prose Article */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[236px_minmax(0,1fr)] lg:gap-14">
        <aside className="hidden lg:block">
          <div className="sticky top-[80px] flex flex-col">
            <p className="mb-3 text-xs font-semibold text-text">{t('tocHeading')}</p>
            <nav aria-label={t('tocAria')} className="flex flex-col border-l border-border">
              {sections.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="-ml-px inline-flex min-h-[34px] items-center border-l border-transparent py-1.5 pl-3.5 text-[13.5px] text-muted transition-colors hover:border-text/50 hover:text-text"
                >
                  {s.label}
                </a>
              ))}
            </nav>

            <div className="mt-6 flex flex-col gap-1 border-t border-border pt-5 text-[13px]">
              <Link
                href={`/${locale}/help`}
                className="inline-flex min-h-[32px] items-center text-muted transition-colors hover:text-text"
              >
                {t('quickSummaryCta')} →
              </Link>
              <Link
                href={`/${locale}/create`}
                className="inline-flex min-h-[32px] items-center text-muted transition-colors hover:text-text"
              >
                {t('launchCta')} →
              </Link>
            </div>
          </div>
        </aside>

        {/* Main Reading Column */}
        <article className="min-w-0 max-w-[760px]">
          {/* Clean Standard Documentation Header */}
          <header className="border-b border-border pb-7">
            <p className="font-mono text-xs text-muted">
              {t('badgeVersion', { version: PARAMS.PARAMS_VERSION })} · {t('badgeImmutable')}
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold leading-tight text-text sm:text-[34px]">
              {t('heroTitle')}
            </h1>
            <p className="mt-3 text-[15.5px] leading-[1.7] text-muted">{t('heroSubtitle')}</p>
            <div className="mt-5 flex flex-wrap items-center gap-5 text-[13.5px] font-medium">
              <Link href={`/${locale}/create`} className="text-text underline underline-offset-4">
                {t('launchCta')} →
              </Link>
              <Link
                href={`/${locale}/help`}
                className="text-muted underline-offset-4 transition-colors hover:text-text hover:underline"
              >
                {t('quickSummaryCta')}
              </Link>
            </div>
          </header>

          {/* 1. Protocol Overview */}
          <section id="overview" className="scroll-mt-24 pt-10">
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s1Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">{t('s1Subtitle')}</p>

            <ol className="mt-6 flex flex-col gap-5 border-l border-border pl-5">
              {lifecycleStages.map((stage) => (
                <li key={stage.title} className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <h3 className="font-display text-[15.5px] font-semibold text-text">
                      {stage.title}
                    </h3>
                    <span className="font-mono text-xs text-muted">{stage.meta}</span>
                  </div>
                  <p className="text-[14.5px] leading-[1.7] text-muted">{stage.body}</p>
                </li>
              ))}
            </ol>
          </section>

          {/* 2. Supply & Allocation */}
          <section id="supply" className="mt-12 scroll-mt-24 border-t border-border/70 pt-10">
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s2Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">{t('s2Subtitle')}</p>

            <div className="mt-5">
              <div
                className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2"
                role="img"
                aria-label={`${t('supplyCurve')} ${CURVE_PCT}%, ${t('supplyPool')} ${POOL_PCT}%, ${t('supplyCreator')} 0-${CREATOR_MAX_PCT}%`}
              >
                <div className="bg-celadon" style={{ width: `${CURVE_PCT}%` }} />
                <div className="bg-coral" style={{ width: `${POOL_PCT}%` }} />
                <div className="bg-sun" style={{ width: `${CREATOR_MAX_PCT}%` }} />
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-[13.5px]">
                  <tbody className="divide-y divide-border/70">
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-text">
                        <span className="inline-flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-celadon" aria-hidden="true" />
                          {t('supplyCurve')}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-[13px] tabular-nums text-text">
                        {formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale)} ({CURVE_PCT}%)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-text">
                        <span className="inline-flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-coral" aria-hidden="true" />
                          {t('supplyPool')}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-[13px] tabular-nums text-text">
                        {formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale)} ({POOL_PCT}%)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-text">
                        <span className="inline-flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-sun" aria-hidden="true" />
                          {t('supplyCreator')}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-[13px] tabular-nums text-text">
                        0 – {CREATOR_MAX_PCT}% (0–
                        {formatTokenCompact(PARAMS.CREATOR_MAX_ALLOC, uiLocale)})
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <ul className="mt-5 list-disc space-y-2 pl-5 text-[14.5px] leading-[1.7] text-muted">
              <li>
                <strong className="font-semibold text-text">{t('s2Bullet1Title')}</strong>{' '}
                {t('s2Bullet1Body', {
                  noCreatorSupply: formatTokenCompact(NO_CREATOR_SUPPLY, uiLocale),
                  maxAlloc: formatTokenCompact(PARAMS.CREATOR_MAX_ALLOC, uiLocale),
                })}
              </li>
              <li>
                <strong className="font-semibold text-text">{t('s2Bullet2Title')}</strong>{' '}
                {t('s2Bullet2Body', {
                  maxPct: CREATOR_MAX_PCT,
                  days: PARAMS.VESTING_DURATION_DAYS,
                })}
              </li>
              <li>
                <strong className="font-semibold text-text">{t('s2Bullet3Title')}</strong>{' '}
                {t('s2Bullet3Body')}
              </li>
            </ul>
          </section>

          {/* 3. Bonding Curve & Launch Guards */}
          <section
            id="bonding-curve"
            className="mt-12 scroll-mt-24 border-t border-border/70 pt-10"
          >
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s3Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">{t('s3Subtitle')}</p>

            <pre
              tabIndex={0}
              className="mt-5 overflow-x-auto rounded-md border border-border bg-surface px-4 py-3.5 font-mono text-[13px] leading-relaxed text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <code>
                {`// ${t('curveFormulaTitle')}\n`}
                {`(X₀ + ethReserve) × (Y₀ − tokensSold) = K\n\n`}
                {t('curveFormulaMeta', {
                  x0: formatEth(PARAMS.X0),
                  y0: formatTokenCompact(PARAMS.Y0, uiLocale),
                  startPrice: formatTinyPriceEth(CURVE_START_PRICE),
                  endPrice: formatTinyPriceEth(CURVE_END_PRICE),
                  mult: CURVE_PRICE_MULTIPLE,
                })}
              </code>
            </pre>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-[13.5px]">
                <tbody className="divide-y divide-border/70">
                  <tr>
                    <td className="whitespace-nowrap py-3 pr-4 font-medium text-text">
                      {t('earlyFeeCardTitle')}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 font-mono text-[13px] tabular-nums text-text">
                      {formatBpsPercent(PARAMS.EARLY_FEE_START_BPS, 0)} →{' '}
                      {formatBpsPercent(PARAMS.FEE_BPS, 0)}
                    </td>
                    <td className="py-3 text-muted">
                      {t('earlyFeeCardBody', {
                        seconds: PARAMS.EARLY_DURATION,
                        minutes: PARAMS.EARLY_DURATION / 60,
                        baseFee: formatBpsPercent(PARAMS.FEE_BPS, 0),
                      })}
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap py-3 pr-4 font-medium text-text">
                      {t('walletCapCardTitle')}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 font-mono text-[13px] tabular-nums text-text">
                      {PARAMS.WALLET_CAP_EARLY_BPS / 100}% → {PARAMS.WALLET_CAP_BPS / 100}%
                    </td>
                    <td className="py-3 text-muted">
                      {t('walletCapCardBody', {
                        earlyPct: PARAMS.WALLET_CAP_EARLY_BPS / 100,
                        minutes: PARAMS.EARLY_CAP_WINDOW / 60,
                        stdPct: PARAMS.WALLET_CAP_BPS / 100,
                      })}
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap py-3 pr-4 font-medium text-text">
                      {t('expiryCardTitle')}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 font-mono text-[13px] tabular-nums text-text">
                      {t('expiryCardVal', { days: PARAMS.EXPIRY_DAYS })}
                    </td>
                    <td className="py-3 text-muted">
                      {t('expiryCardBody', { days: PARAMS.EXPIRY_DAYS })}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-6">
              <EarlyFeeInspector uiLocale={uiLocale} />
            </div>
          </section>

          {/* 4. Graduation & Official Pool */}
          <section
            id="graduation-pool"
            className="mt-12 scroll-mt-24 border-t border-border/70 pt-10"
          >
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s4Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">{t('s4Subtitle')}</p>
            <p className="mt-4 text-[14.5px] leading-[1.7] text-muted">
              {t('s4Intro', {
                curveTokens: formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale),
                gradEth: formatEth(PARAMS.GRAD_RAISE),
              })}
            </p>

            <div className="mt-5 flex flex-col gap-4 border-l border-border pl-5">
              <div>
                <h3 className="font-mono text-[13.5px] font-semibold text-text">
                  {t('s4PoolCardTitle', {
                    poolPct: PARAMS.POOL_SHARE_BPS / 100,
                    poolEth: formatEth(GRAD_POOL_ETH),
                  })}
                </h3>
                <p className="mt-1 text-[14.5px] leading-[1.7] text-muted">
                  {t('s4PoolCardBody', {
                    poolTokens: formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale),
                    poolPrice: formatTinyPriceEth(GRAD_POOL_PRICE),
                  })}
                </p>
              </div>
              <div>
                <h3 className="font-mono text-[13.5px] font-semibold text-text">
                  {t('s4VaultCardTitle', {
                    vaultPct: PARAMS.VAULT_SHARE_BPS / 100,
                    vaultEth: formatEth(GRAD_VAULT_ETH),
                  })}
                </h3>
                <p className="mt-1 text-[14.5px] leading-[1.7] text-muted">
                  {t('s4VaultCardBody', { seconds: PARAMS.EARLY_DURATION })}
                </p>
              </div>
            </div>
          </section>

          {/* 5. Floor Vault & Interactive Simulator */}
          <section id="floor-vault" className="mt-12 scroll-mt-24 border-t border-border/70 pt-10">
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s5Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">{tFloor('title')}</p>

            <pre
              tabIndex={0}
              className="mt-5 overflow-x-auto rounded-md border border-border bg-surface px-4 py-3.5 font-mono text-[13px] leading-relaxed text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <code>
                {`// ${t('floorFormulaTitle')}\n`}
                {`F = vaultETH / max(circulatingSupply, ${formatTokenCompact(PARAMS.FLOOR_MIN_DENOM, uiLocale)})\n\n`}
                {t('floorFormulaMeta', { redeemPct: PARAMS.REDEEM_FEE_BPS / 100 })}
              </code>
            </pre>

            <div className="mt-6">
              <FloorVaultSimulator uiLocale={uiLocale} />
            </div>

            <ul className="mt-6 list-disc space-y-2.5 pl-5 text-[14.5px] leading-[1.7] text-muted">
              <li>
                <strong className="font-semibold text-text">
                  {t('floorRule1Title', { pct: PARAMS.REDEEM_FEE_BPS / 100 })}:
                </strong>{' '}
                {t('floorRule1Body', { pct: PARAMS.REDEEM_FEE_BPS / 100 })}
              </li>
              <li>
                <strong className="font-semibold text-text">
                  {t('floorRule2Title', {
                    duration: formatDuration(PARAMS.REDEEM_HOLD, uiLocale),
                  })}
                  :
                </strong>{' '}
                {t('floorRule2Body', {
                  duration: formatDuration(PARAMS.REDEEM_HOLD, uiLocale),
                })}
              </li>
              <li>
                <strong className="font-semibold text-text">
                  {t('floorRule3Title', { pct: PARAMS.REDEEM_DAILY_CAP_BPS / 100 })}:
                </strong>{' '}
                {t('floorRule3Body', { pct: PARAMS.REDEEM_DAILY_CAP_BPS / 100 })}
              </li>
            </ul>

            <blockquote className="mt-5 border-l-2 border-primary bg-surface/60 px-4 py-3 text-[13.5px] leading-relaxed text-muted">
              {tFloor('explainer')}
            </blockquote>
          </section>

          {/* 6. Fees, Holder Rewards & Retention-Scaled Creator Pay */}
          <section
            id="fees-retention"
            className="mt-12 scroll-mt-24 border-t border-border/70 pt-10"
          >
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s6Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">
              {t('s6Subtitle', { baseFee: formatBpsPercent(PARAMS.FEE_BPS, 1) })}
            </p>

            <div className="mt-6">
              <RetentionFeeSimulator />
            </div>

            <div className="mt-6 space-y-4">
              <div>
                <h3 className="font-display text-[15.5px] font-semibold text-text">
                  {t('holderRewardsTitle')}
                </h3>
                <p className="mt-1 text-[14.5px] leading-[1.7] text-muted">
                  {t('holderRewardsBody')}
                </p>
              </div>
              <div>
                <h3 className="font-display text-[15.5px] font-semibold text-text">
                  {t('buybackOracleTitle')}
                </h3>
                <p className="mt-1 text-[14.5px] leading-[1.7] text-muted">
                  {t('buybackOracleBody', {
                    interval: formatDuration(PARAMS.BUYBACK_INTERVAL, uiLocale, true),
                    maxBps: PARAMS.BUYBACK_MAX_BPS / 100,
                    impactBps: PARAMS.BUYBACK_MAX_IMPACT_BPS / 100,
                    stepPct: PARAMS.RETENTION_MAX_STEP_BPS / 100,
                    fixedPct: PARAMS.CREATOR_FIXED_BPS / 100,
                    staleDays: PARAMS.RETENTION_STALE_DAYS,
                  })}
                </p>
              </div>
            </div>
          </section>

          {/* 7. Health State Machine & Automatic Wind-Down */}
          <section id="lifecycle" className="mt-12 scroll-mt-24 border-t border-border/70 pt-10">
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s7Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">{t('s7Subtitle')}</p>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-[13.5px]">
                <tbody className="divide-y divide-border/70">
                  {healthStates.map((row) => (
                    <tr key={row.name}>
                      <td className="whitespace-nowrap py-3 pr-5 align-top font-mono text-[13px] font-medium text-text">
                        {row.name}
                      </td>
                      <td className="py-3 leading-relaxed text-muted">{row.body}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 8. Trust Score (trust-v1) */}
          <section id="trust-score" className="mt-12 scroll-mt-24 border-t border-border/70 pt-10">
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s8Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">{t('s8Subtitle')}</p>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-[13.5px]">
                <tbody className="divide-y divide-border/70">
                  {trustComponents.map((comp) => (
                    <tr key={comp.name}>
                      <td className="py-2.5 pr-4 text-text">{comp.name}</td>
                      <td className="w-28 py-2.5 pr-4">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${(comp.points / 25) * 100}%` }}
                          />
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right font-mono text-[13px] tabular-nums text-text">
                        {t('ptsSuffix', { pts: comp.points })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              {GRADE_BANDS.map((band) => (
                <div
                  key={band.grade}
                  className="inline-flex items-center gap-2 rounded-sm border border-border bg-surface px-2.5 py-1 text-xs"
                >
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-sm font-mono text-xs font-semibold ${band.tone}`}
                  >
                    {band.grade}
                  </span>
                  <span className="font-mono text-muted">{band.range}</span>
                </div>
              ))}
            </div>

            <blockquote className="mt-5 border-l-2 border-border bg-surface/60 px-4 py-3 text-[13.5px] leading-relaxed text-muted">
              {tTrust('disclaimer')}
            </blockquote>
          </section>

          {/* 9. Security Boundaries & Live Parameter Reference */}
          <section
            id="security-params"
            className="mt-12 scroll-mt-24 border-t border-border/70 pt-10"
          >
            <h2 className="font-display text-[22px] font-semibold text-text">{t('s9Title')}</h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-muted">
              {t('s9Subtitle', { version: PARAMS.PARAMS_VERSION })}
            </p>

            <ul className="mt-5 list-disc space-y-2.5 pl-5 text-[14.5px] leading-[1.7] text-muted">
              <li>
                <strong className="font-semibold text-text">{t('secCard1Title')}:</strong>{' '}
                {t('secCard1Body')}
              </li>
              <li>
                <strong className="font-semibold text-text">{t('secCard2Title')}:</strong>{' '}
                {t('secCard2Body')}
              </li>
              <li>
                <strong className="font-semibold text-text">
                  {t('secCard3Title', { hours: PARAMS.TIMELOCK_DELAY / 3600 })}:
                </strong>{' '}
                {t('secCard3Body', { hours: PARAMS.TIMELOCK_DELAY / 3600 })}
              </li>
            </ul>

            <div className="mt-6 overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[560px] text-left text-[13px]">
                <thead className="border-b border-border bg-surface text-xs text-muted">
                  <tr>
                    <th className="px-3.5 py-2.5 font-medium">{t('colCategory')}</th>
                    <th className="px-3.5 py-2.5 font-medium">{t('colParameter')}</th>
                    <th className="px-3.5 py-2.5 font-medium">{t('colLiveValue')}</th>
                    <th className="px-3.5 py-2.5 font-medium">{t('colMechanism')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70 bg-bg">
                  {paramRows.map((row) => (
                    <tr key={row.key} className="transition-colors hover:bg-surface/60">
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-muted">{row.group}</td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-text">
                        {row.key}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-medium tabular-nums text-text">
                        {row.value}
                      </td>
                      <td className="px-3.5 py-2.5 text-muted">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <blockquote className="mt-8 border-l-2 border-warning bg-surface/60 px-4 py-3 text-[13.5px] leading-relaxed text-muted">
              <strong className="font-semibold text-text">{t('riskHeading')}:</strong>{' '}
              {tDisclosure('trade')}
            </blockquote>
          </section>
        </article>
      </div>
    </div>
  );
}
