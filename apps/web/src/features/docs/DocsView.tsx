import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Coins,
  Layers,
  Lock,
  Scale,
  ShieldCheck,
  TrendingUp,
  Vault,
} from 'lucide-react';
import { PARAMS } from '@funongiwa/config';
import { curveSpotPriceWei, poolSpotPriceWei } from '@funongiwa/sdk/math';
import {
  Badge,
  Card,
  formatBpsPercent,
  formatEth,
  formatTinyPriceEth,
  formatTokenCompact,
} from '@funongiwa/ui';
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
    { name: t('trustCompFloor'), points: 25, color: 'bg-celadon' },
    { name: t('trustCompRetention'), points: 20, color: 'bg-coral' },
    {
      name: t('trustCompSeed', {
        starter: formatEth(PARAMS.MIN_SEED),
        standard: formatEth(PARAMS.SEED_TIER_STANDARD),
        deep: formatEth(PARAMS.SEED_TIER_DEEP),
      }),
      points: 15,
      color: 'bg-sun',
    },
    { name: t('trustCompConduct'), points: 15, color: 'bg-celadon' },
    { name: t('trustCompDist'), points: 15, color: 'bg-coral' },
    { name: t('trustCompHealth'), points: 10, color: 'bg-sun' },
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
      value: `${formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale)} / ${formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale)}`,
      note: `${CURVE_PCT}% curve, ${POOL_PCT}% official pool`,
    },
    {
      group: 'Supply',
      key: 'CREATOR_MAX_ALLOC / VESTING',
      value: `0–${CREATOR_MAX_PCT}% · ${PARAMS.VESTING_DURATION_DAYS}d`,
      note: 'Optional creator allocation held in immutable CreatorVesting',
    },
    {
      group: 'Curve',
      key: 'X0 / Y0',
      value: `${formatEth(PARAMS.X0)} ETH / ${formatTokenCompact(PARAMS.Y0, uiLocale)}`,
      note: 'Virtual constant-product reserves (x · y = K)',
    },
    {
      group: 'Curve',
      key: 'GRAD_RAISE',
      value: `${formatEth(PARAMS.GRAD_RAISE)} ETH`,
      note: `${PARAMS.POOL_SHARE_BPS / 100}% (${formatEth(GRAD_POOL_ETH)} ETH) Pool / ${PARAMS.VAULT_SHARE_BPS / 100}% (${formatEth(GRAD_VAULT_ETH)} ETH) FloorVault`,
    },
    {
      group: 'Launch',
      key: 'CREATION_FEE / MIN_SEED',
      value: `${formatEth(PARAMS.CREATION_FEE)} ETH / ${formatEth(PARAMS.MIN_SEED)} ETH`,
      note: `Seed tiers: ${formatEth(PARAMS.MIN_SEED)}, ${formatEth(PARAMS.SEED_TIER_STANDARD)}, ${formatEth(PARAMS.SEED_TIER_DEEP)} ETH`,
    },
    {
      group: 'Launch',
      key: 'LAUNCH_COOLDOWN',
      value: `${PARAMS.LAUNCH_COOLDOWN / 3600}h`,
      note: 'Minimum wait between launches from the same wallet',
    },
    {
      group: 'Guards',
      key: 'EARLY_FEE_START_BPS / DURATION',
      value: `${formatBpsPercent(PARAMS.EARLY_FEE_START_BPS, 0)} → ${formatBpsPercent(PARAMS.FEE_BPS, 0)} (${PARAMS.EARLY_DURATION}s)`,
      note: 'Excess above base fee flows directly to FloorVault',
    },
    {
      group: 'Guards',
      key: 'WALLET_CAP_EARLY / WALLET_CAP',
      value: `${PARAMS.WALLET_CAP_EARLY_BPS / 100}% (${PARAMS.EARLY_CAP_WINDOW / 60}m) → ${PARAMS.WALLET_CAP_BPS / 100}%`,
      note: 'Pre-bond per-wallet holding cap plus one buy per block',
    },
    {
      group: 'Fees',
      key: 'FEE_BPS',
      value: formatBpsPercent(PARAMS.FEE_BPS, 1),
      note: `${PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100}% / ${PARAMS.FEE_SPLIT_HOLDERS_BPS / 100}% / ${PARAMS.FEE_SPLIT_FLOOR_BPS / 100}% / ${PARAMS.FEE_SPLIT_BUYBACK_BPS / 100}% / ${PARAMS.FEE_SPLIT_TREASURY_BPS / 100}%`,
    },
    {
      group: 'Retention',
      key: 'CREATOR_FIXED / MIN / MAX',
      value: `${PARAMS.CREATOR_FIXED_BPS / 100}% (${PARAMS.CREATOR_FIXED_DAYS}d) → ${PARAMS.CREATOR_MIN_BPS / 100}%–${PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100}%`,
      note: `${PARAMS.RETENTION_WINDOW_DAYS}d window, ±${PARAMS.RETENTION_MAX_STEP_BPS / 100}% max step, ${PARAMS.RETENTION_STALE_DAYS}d stale fallback`,
    },
    {
      group: 'Floor',
      key: 'REDEEM_FEE / DAILY_CAP / HOLD',
      value: `${formatBpsPercent(PARAMS.REDEEM_FEE_BPS, 0)} / ${formatBpsPercent(PARAMS.REDEEM_DAILY_CAP_BPS, 0)} UTC / ${PARAMS.REDEEM_HOLD / 3600}h`,
      note: `FLOOR_MIN_DENOM = ${formatTokenCompact(PARAMS.FLOOR_MIN_DENOM, uiLocale)}`,
    },
    {
      group: 'Buyback',
      key: 'BUYBACK_INTERVAL / MAX / IMPACT',
      value: `${PARAMS.BUYBACK_INTERVAL / 3600}h / ${PARAMS.BUYBACK_MAX_BPS / 100}% / ${PARAMS.BUYBACK_MAX_IMPACT_BPS / 100}%`,
      note: `Min escrow ${formatEth(PARAMS.BUYBACK_MIN_ESCROW)} ETH; bought tokens are burned`,
    },
    {
      group: 'Health',
      key: 'GRACE / WATCH / WARNING',
      value: `${PARAMS.GRACE_DAYS}d / ${PARAMS.WATCH_DAYS}d / ${PARAMS.WARNING_DAYS}d`,
      note: `<${PARAMS.LOW_VOLUME_BPS / 100}% TVL & <${PARAMS.LOW_TRADERS} traders/day over ${PARAMS.HEALTH_WINDOW_DAYS}d`,
    },
    {
      group: 'Health',
      key: 'RECOVERY / TOPUP_RECOVER',
      value: `${PARAMS.RECOVERY_DAYS}d / +${PARAMS.TOPUP_RECOVER_BPS / 100}%`,
      note: `Pre-bond expiry: ${PARAMS.EXPIRY_DAYS}d; unclaimed sweep: ${PARAMS.EXPIRED_UNCLAIMED_DAYS}d`,
    },
    {
      group: 'Governance',
      key: 'TIMELOCK_DELAY',
      value: `${PARAMS.TIMELOCK_DELAY / 3600}h`,
      note: 'Applies to future factory config only; existing tokens remain immutable',
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Compact Brand Hero Banner */}
      <section className="tile-hero-pattern-ink rounded-lg border border-border bg-ink px-5 py-6 text-cloud md:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-pill bg-celadon px-2.5 py-0.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-ink">
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {t('badgeVersion', { version: PARAMS.PARAMS_VERSION })}
              </span>
              <span className="inline-flex items-center rounded-pill border border-cloud/20 bg-cloud/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sun">
                {t('badgeImmutable')}
              </span>
            </div>
            <h1 className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-cloud md:text-3xl">
              {t('heroTitle')}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#B9C2CF]">{t('heroSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/${locale}/create`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-celadon px-4 text-sm font-bold text-ink transition-opacity hover:opacity-90"
            >
              {t('launchCta')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href={`/${locale}/help`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-cloud/25 bg-cloud/10 px-4 text-sm font-semibold text-cloud transition-colors hover:bg-cloud/15"
            >
              {t('quickSummaryCta')}
            </Link>
          </div>
        </div>
      </section>

      {/* Mobile horizontal quick-jump pills */}
      <nav aria-label={t('quickLinksAria')} className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
        {sections.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-md border border-border bg-surface px-3 text-xs font-semibold text-text transition-colors hover:bg-surface-2"
          >
            {s.short}
          </a>
        ))}
      </nav>

      {/* 2-Column FeedLoop Layout: Sticky TOC + Documentation Stream */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-[76px] flex flex-col gap-3">
            <Card className="flex flex-col gap-1.5">
              <p className="px-2 pb-1 font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                {t('tocHeading')}
              </p>
              <nav aria-label={t('tocAria')} className="flex flex-col gap-0.5">
                {sections.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className="inline-flex min-h-[40px] items-center rounded-sm px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-text"
                  >
                    {s.label}
                  </a>
                ))}
              </nav>
            </Card>

            <Card className="flex flex-col gap-2 bg-surface-2">
              <p className="text-xs font-bold text-text">{t('riskHeading')}</p>
              <p className="text-xs leading-relaxed text-muted">{tDisclosure('trade')}</p>
            </Card>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex flex-col gap-5 lg:col-span-9">
          {/* 1. Protocol Overview */}
          <Card id="overview" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-celadon font-mono text-xs font-extrabold text-ink">
                01
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s1Title')}
                </h2>
                <p className="text-xs text-muted">{t('s1Subtitle')}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-sm border border-border bg-surface-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-text">
                    <Coins className="h-4 w-4 text-success-text" aria-hidden="true" />
                    {t('stage1Title')}
                  </span>
                  <span className="rounded-pill bg-celadon px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                    ≥ {formatEth(PARAMS.MIN_SEED)} ETH
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('stage1Body', { creationFee: formatEth(PARAMS.CREATION_FEE) })}
                </p>
              </div>

              <div className="rounded-sm border border-border bg-surface-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-text">
                    <TrendingUp className="h-4 w-4 text-danger-text" aria-hidden="true" />
                    {t('stage2Title')}
                  </span>
                  <span className="rounded-pill bg-coral px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                    {t('stage2Badge', { gradEth: formatEth(PARAMS.GRAD_RAISE) })}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('stage2Body', {
                    curveTokens: formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale),
                  })}
                </p>
              </div>

              <div className="rounded-sm border border-border bg-surface-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-text">
                    <Layers className="h-4 w-4 text-warning-text" aria-hidden="true" />
                    {t('stage3Title')}
                  </span>
                  <span className="rounded-pill bg-sun px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                    {PARAMS.POOL_SHARE_BPS / 100}% / {PARAMS.VAULT_SHARE_BPS / 100}%
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('stage3Body', {
                    poolEth: formatEth(GRAD_POOL_ETH),
                    poolTokens: formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale),
                    vaultEth: formatEth(GRAD_VAULT_ETH),
                  })}
                </p>
              </div>

              <div className="rounded-sm border border-border bg-surface-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-text">
                    <Vault className="h-4 w-4 text-text" aria-hidden="true" />
                    {t('stage4Title')}
                  </span>
                  <span className="rounded-pill bg-ink px-2 py-0.5 font-mono text-[11px] font-bold text-cloud">
                    {t('stage4Badge')}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">{t('stage4Body')}</p>
              </div>
            </div>
          </Card>

          {/* 2. Supply & Allocation */}
          <Card id="supply" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-coral font-mono text-xs font-extrabold text-ink">
                02
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s2Title')}
                </h2>
                <p className="text-xs text-muted">{t('s2Subtitle')}</p>
              </div>
            </div>

            <div>
              <div
                className="flex h-3.5 w-full overflow-hidden rounded-pill border border-border bg-surface-2"
                role="img"
                aria-label={`${t('supplyCurve')} ${CURVE_PCT}%, ${t('supplyPool')} ${POOL_PCT}%, ${t('supplyCreator')} 0-${CREATOR_MAX_PCT}%`}
              >
                <div className="bg-celadon" style={{ width: `${CURVE_PCT}%` }} />
                <div className="bg-coral" style={{ width: `${POOL_PCT}%` }} />
                <div className="bg-sun" style={{ width: `${CREATOR_MAX_PCT}%` }} />
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="flex items-center justify-between rounded-sm border border-border bg-surface-2 px-3 py-2 text-xs">
                  <span className="flex items-center gap-2 font-medium text-text">
                    <span className="h-2.5 w-2.5 rounded-full bg-celadon" aria-hidden="true" />
                    {t('supplyCurve')}
                  </span>
                  <span className="font-mono font-bold text-text">
                    {formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale)} ({CURVE_PCT}%)
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-sm border border-border bg-surface-2 px-3 py-2 text-xs">
                  <span className="flex items-center gap-2 font-medium text-text">
                    <span className="h-2.5 w-2.5 rounded-full bg-coral" aria-hidden="true" />
                    {t('supplyPool')}
                  </span>
                  <span className="font-mono font-bold text-text">
                    {formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale)} ({POOL_PCT}%)
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-sm border border-border bg-surface-2 px-3 py-2 text-xs">
                  <span className="flex items-center gap-2 font-medium text-text">
                    <span className="h-2.5 w-2.5 rounded-full bg-sun" aria-hidden="true" />
                    {t('supplyCreator')}
                  </span>
                  <span className="font-mono font-bold text-text">
                    0 – {CREATOR_MAX_PCT}% (0–
                    {formatTokenCompact(PARAMS.CREATOR_MAX_ALLOC, uiLocale)})
                  </span>
                </div>
              </div>
            </div>

            <ul className="flex flex-col gap-1.5 text-sm leading-relaxed text-muted">
              <li>
                <strong className="text-text">{t('s2Bullet1Title')}</strong>{' '}
                {t('s2Bullet1Body', {
                  noCreatorSupply: formatTokenCompact(NO_CREATOR_SUPPLY, uiLocale),
                  maxAlloc: formatTokenCompact(PARAMS.CREATOR_MAX_ALLOC, uiLocale),
                })}
              </li>
              <li>
                <strong className="text-text">{t('s2Bullet2Title')}</strong>{' '}
                {t('s2Bullet2Body', {
                  maxPct: CREATOR_MAX_PCT,
                  days: PARAMS.VESTING_DURATION_DAYS,
                })}
              </li>
              <li>
                <strong className="text-text">{t('s2Bullet3Title')}</strong> {t('s2Bullet3Body')}
              </li>
            </ul>
          </Card>

          {/* 3. Bonding Curve & Launch Guards */}
          <Card id="bonding-curve" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-sun font-mono text-xs font-extrabold text-ink">
                03
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s3Title')}
                </h2>
                <p className="text-xs text-muted">{t('s3Subtitle')}</p>
              </div>
            </div>

            <div className="rounded-sm border border-border bg-surface-2 p-3.5 font-mono text-xs text-text">
              <p className="font-bold">{t('curveFormulaTitle')}</p>
              <p className="mt-1">(X₀ + ethReserve) × (Y₀ − tokensSold) = K</p>
              <p className="mt-1 text-muted">
                {t('curveFormulaMeta', {
                  x0: formatEth(PARAMS.X0),
                  y0: formatTokenCompact(PARAMS.Y0, uiLocale),
                  startPrice: formatTinyPriceEth(CURVE_START_PRICE),
                  endPrice: formatTinyPriceEth(CURVE_END_PRICE),
                  mult: CURVE_PRICE_MULTIPLE,
                })}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-sm border border-border bg-surface p-3">
                <p className="text-xs font-semibold text-muted">{t('earlyFeeCardTitle')}</p>
                <p className="mt-1 font-mono text-base font-extrabold text-text">
                  {formatBpsPercent(PARAMS.EARLY_FEE_START_BPS, 0)} →{' '}
                  {formatBpsPercent(PARAMS.FEE_BPS, 0)}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {t('earlyFeeCardBody', {
                    seconds: PARAMS.EARLY_DURATION,
                    minutes: PARAMS.EARLY_DURATION / 60,
                    baseFee: formatBpsPercent(PARAMS.FEE_BPS, 0),
                  })}
                </p>
              </div>
              <div className="rounded-sm border border-border bg-surface p-3">
                <p className="text-xs font-semibold text-muted">{t('walletCapCardTitle')}</p>
                <p className="mt-1 font-mono text-base font-extrabold text-text">
                  {PARAMS.WALLET_CAP_EARLY_BPS / 100}% → {PARAMS.WALLET_CAP_BPS / 100}%
                </p>
                <p className="mt-1 text-xs text-muted">
                  {t('walletCapCardBody', {
                    earlyPct: PARAMS.WALLET_CAP_EARLY_BPS / 100,
                    minutes: PARAMS.EARLY_CAP_WINDOW / 60,
                    stdPct: PARAMS.WALLET_CAP_BPS / 100,
                  })}
                </p>
              </div>
              <div className="rounded-sm border border-border bg-surface p-3">
                <p className="text-xs font-semibold text-muted">{t('expiryCardTitle')}</p>
                <p className="mt-1 font-mono text-base font-extrabold text-text">
                  {t('expiryCardVal', { days: PARAMS.EXPIRY_DAYS })}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {t('expiryCardBody', { days: PARAMS.EXPIRY_DAYS })}
                </p>
              </div>
            </div>

            <EarlyFeeInspector uiLocale={uiLocale} />
          </Card>

          {/* 4. Graduation & Official Pool */}
          <Card id="graduation-pool" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-ink font-mono text-xs font-extrabold text-cloud">
                04
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s4Title')}
                </h2>
                <p className="text-xs text-muted">{t('s4Subtitle')}</p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-muted">
              {t('s4Intro', {
                curveTokens: formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale),
                gradEth: formatEth(PARAMS.GRAD_RAISE),
              })}
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-sm border border-border bg-surface-2 p-3.5">
                <p className="font-mono text-xs font-bold uppercase text-text">
                  {t('s4PoolCardTitle', {
                    poolPct: PARAMS.POOL_SHARE_BPS / 100,
                    poolEth: formatEth(GRAD_POOL_ETH),
                  })}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  {t('s4PoolCardBody', {
                    poolTokens: formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale),
                    poolPrice: formatTinyPriceEth(GRAD_POOL_PRICE),
                  })}
                </p>
              </div>
              <div className="rounded-sm border border-border bg-surface-2 p-3.5">
                <p className="font-mono text-xs font-bold uppercase text-text">
                  {t('s4VaultCardTitle', {
                    vaultPct: PARAMS.VAULT_SHARE_BPS / 100,
                    vaultEth: formatEth(GRAD_VAULT_ETH),
                  })}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  {t('s4VaultCardBody', { seconds: PARAMS.EARLY_DURATION })}
                </p>
              </div>
            </div>
          </Card>

          {/* 5. Floor Vault & Interactive Simulator */}
          <Card id="floor-vault" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-celadon font-mono text-xs font-extrabold text-ink">
                05
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s5Title')}
                </h2>
                <p className="text-xs text-muted">{tFloor('title')}</p>
              </div>
            </div>

            <div className="rounded-sm border border-border bg-surface-2 p-3.5 font-mono text-xs text-text">
              <p className="font-bold">{t('floorFormulaTitle')}</p>
              <p className="mt-1">
                F = vaultETH / max(circulatingSupply,{' '}
                {formatTokenCompact(PARAMS.FLOOR_MIN_DENOM, uiLocale)})
              </p>
              <p className="mt-1 text-muted">
                {t('floorFormulaMeta', { redeemPct: PARAMS.REDEEM_FEE_BPS / 100 })}
              </p>
            </div>

            <FloorVaultSimulator uiLocale={uiLocale} />

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-sm border border-border bg-surface p-3 text-xs">
                <p className="font-bold text-text">
                  {t('floorRule1Title', { pct: PARAMS.REDEEM_FEE_BPS / 100 })}
                </p>
                <p className="mt-1 text-muted">
                  {t('floorRule1Body', { pct: PARAMS.REDEEM_FEE_BPS / 100 })}
                </p>
              </div>
              <div className="rounded-sm border border-border bg-surface p-3 text-xs">
                <p className="font-bold text-text">
                  {t('floorRule2Title', { hours: PARAMS.REDEEM_HOLD / 3600 })}
                </p>
                <p className="mt-1 text-muted">
                  {t('floorRule2Body', { hours: PARAMS.REDEEM_HOLD / 3600 })}
                </p>
              </div>
              <div className="rounded-sm border border-border bg-surface p-3 text-xs">
                <p className="font-bold text-text">
                  {t('floorRule3Title', { pct: PARAMS.REDEEM_DAILY_CAP_BPS / 100 })}
                </p>
                <p className="mt-1 text-muted">
                  {t('floorRule3Body', { pct: PARAMS.REDEEM_DAILY_CAP_BPS / 100 })}
                </p>
              </div>
            </div>

            <p className="rounded-sm border border-border bg-surface-2 px-3 py-2 text-xs text-muted">
              {tFloor('explainer')}
            </p>
          </Card>

          {/* 6. Fees, Holder Rewards & Retention-Scaled Creator Pay */}
          <Card id="fees-retention" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-coral font-mono text-xs font-extrabold text-ink">
                06
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s6Title')}
                </h2>
                <p className="text-xs text-muted">
                  {t('s6Subtitle', { baseFee: formatBpsPercent(PARAMS.FEE_BPS, 1) })}
                </p>
              </div>
            </div>

            <RetentionFeeSimulator />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-sm border border-border bg-surface p-3 text-xs leading-relaxed text-muted">
                <p className="font-bold text-text">{t('holderRewardsTitle')}</p>
                <p className="mt-1">{t('holderRewardsBody')}</p>
              </div>
              <div className="rounded-sm border border-border bg-surface p-3 text-xs leading-relaxed text-muted">
                <p className="font-bold text-text">{t('buybackOracleTitle')}</p>
                <p className="mt-1">
                  {t('buybackOracleBody', {
                    hours: PARAMS.BUYBACK_INTERVAL / 3600,
                    maxBps: PARAMS.BUYBACK_MAX_BPS / 100,
                    impactBps: PARAMS.BUYBACK_MAX_IMPACT_BPS / 100,
                    stepPct: PARAMS.RETENTION_MAX_STEP_BPS / 100,
                    fixedPct: PARAMS.CREATOR_FIXED_BPS / 100,
                    staleDays: PARAMS.RETENTION_STALE_DAYS,
                  })}
                </p>
              </div>
            </div>
          </Card>

          {/* 7. Health States & Wind-Down */}
          <Card id="lifecycle" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-sun font-mono text-xs font-extrabold text-ink">
                07
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s7Title')}
                </h2>
                <p className="text-xs text-muted">{t('s7Subtitle')}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-sm border border-border bg-surface-2 p-3">
                <Badge tone="info">{t('statePreBond')}</Badge>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('statePreBondBody', { days: PARAMS.EXPIRY_DAYS })}
                </p>
              </div>

              <div className="rounded-sm border border-border bg-surface-2 p-3">
                <Badge tone="success">{t('stateHealthy', { days: PARAMS.GRACE_DAYS })}</Badge>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('stateHealthyBody', { days: PARAMS.GRACE_DAYS })}
                </p>
              </div>

              <div className="rounded-sm border border-border bg-surface-2 p-3">
                <Badge tone="warning">{t('stateWatch', { days: PARAMS.WATCH_DAYS })}</Badge>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('stateWatchBody', {
                    windowDays: PARAMS.HEALTH_WINDOW_DAYS,
                    volPct: PARAMS.LOW_VOLUME_BPS / 100,
                    traders: PARAMS.LOW_TRADERS,
                  })}
                </p>
              </div>

              <div className="rounded-sm border border-border bg-surface-2 p-3">
                <Badge tone="danger">{t('stateWarning', { days: PARAMS.WARNING_DAYS })}</Badge>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('stateWarningBody', { watchDays: PARAMS.WATCH_DAYS })}
                </p>
              </div>

              <div className="rounded-sm border border-border bg-surface-2 p-3">
                <Badge
                  tone="neutral"
                  icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {t('stateRecovery')}
                </Badge>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('stateRecoveryBody', {
                    recoveryDays: PARAMS.RECOVERY_DAYS,
                    topUpPct: PARAMS.TOPUP_RECOVER_BPS / 100,
                  })}
                </p>
              </div>

              <div className="rounded-sm border border-border bg-surface-2 p-3">
                <Badge tone="danger">{t('stateWindDown')}</Badge>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t('stateWindDownBody', { sweepDays: PARAMS.EXPIRED_UNCLAIMED_DAYS })}
                </p>
              </div>
            </div>
          </Card>

          {/* 8. Trust Score (trust-v1) */}
          <Card id="trust-score" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-celadon font-mono text-xs font-extrabold text-ink">
                08
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s8Title')}
                </h2>
                <p className="text-xs text-muted">{t('s8Subtitle')}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {trustComponents.map((comp) => (
                <div
                  key={comp.name}
                  className="flex flex-col gap-1.5 rounded-sm border border-border bg-surface-2 p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-text">{comp.name}</span>
                    <span className="font-mono font-extrabold text-text">
                      {t('ptsSuffix', { pts: comp.points })}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-pill bg-surface">
                    <div
                      className={`h-full ${comp.color}`}
                      style={{ width: `${(comp.points / 25) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {GRADE_BANDS.map((band) => (
                <div
                  key={band.grade}
                  className="inline-flex items-center gap-2 rounded-sm border border-border bg-surface-2 px-2.5 py-1.5 text-xs"
                >
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-sm font-mono text-xs font-extrabold ${band.tone}`}
                  >
                    {band.grade}
                  </span>
                  <span className="font-mono font-medium text-text">{band.range}</span>
                </div>
              ))}
            </div>

            <p className="rounded-sm border border-border bg-surface-2 px-3 py-2 text-xs text-muted">
              {tTrust('disclaimer')}
            </p>
          </Card>

          {/* 9. Security Boundaries & Live Parameter Reference */}
          <Card id="security-params" className="scroll-mt-20 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-ink font-mono text-xs font-extrabold text-cloud">
                09
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-text md:text-xl">
                  {t('s9Title')}
                </h2>
                <p className="text-xs text-muted">
                  {t('s9Subtitle', { version: PARAMS.PARAMS_VERSION })}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-sm border border-border bg-surface-2 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-text">
                  <Lock className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                  {t('secCard1Title')}
                </p>
                <p className="mt-1 text-muted">{t('secCard1Body')}</p>
              </div>
              <div className="rounded-sm border border-border bg-surface-2 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-text">
                  <ShieldCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                  {t('secCard2Title')}
                </p>
                <p className="mt-1 text-muted">{t('secCard2Body')}</p>
              </div>
              <div className="rounded-sm border border-border bg-surface-2 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-text">
                  <Scale className="h-3.5 w-3.5 text-warning-text" aria-hidden="true" />
                  {t('secCard3Title', { hours: PARAMS.TIMELOCK_DELAY / 3600 })}
                </p>
                <p className="mt-1 text-muted">
                  {t('secCard3Body', { hours: PARAMS.TIMELOCK_DELAY / 3600 })}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-sm border border-border">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="border-b border-border bg-surface-2 text-muted">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">{t('colCategory')}</th>
                    <th className="px-3 py-2.5 font-semibold">{t('colParameter')}</th>
                    <th className="px-3 py-2.5 font-semibold">{t('colLiveValue')}</th>
                    <th className="px-3 py-2.5 font-semibold">{t('colMechanism')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {paramRows.map((row) => (
                    <tr key={row.key}>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold text-muted">
                        {row.group}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-text">
                        {row.key}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono font-bold tabular-nums text-text">
                        {row.value}
                      </td>
                      <td className="px-3 py-2 text-muted">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
