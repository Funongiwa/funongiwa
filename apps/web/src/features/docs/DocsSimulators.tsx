'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Flame, Sliders, Vault } from 'lucide-react';
import { PARAMS } from '@funongiwa/config';
import {
  creatorShareBps,
  curveFeeBps,
  curveWalletCap,
  estimatedGraduationFloorRatioBps,
  floorPriceWei,
  getSeedTier,
  poolSpotPriceWei,
  quoteCurveBuy,
  quoteFloorRedeem,
} from '@funongiwa/sdk/math';
import {
  Badge,
  Button,
  formatBpsPercent,
  formatEth,
  formatTinyPriceEth,
  formatTokenCompact,
} from '@funongiwa/ui';

const BPS_DENOM = BigInt(PARAMS.BPS_DENOM);
const GRAD_POOL_ETH = (PARAMS.GRAD_RAISE * BigInt(PARAMS.POOL_SHARE_BPS)) / BPS_DENOM;
const GRAD_VAULT_ETH = (PARAMS.GRAD_RAISE * BigInt(PARAMS.VAULT_SHARE_BPS)) / BPS_DENOM;
const GRAD_POOL_PRICE = poolSpotPriceWei(GRAD_POOL_ETH, PARAMS.POOL_TOKENS);
const SAMPLE_REDEEM_TOKENS = PARAMS.REF_SUPPLY / 100n;
const MIN_SEED_TENTHS = Number((PARAMS.MIN_SEED * 10n) / PARAMS.WAD);
const STANDARD_SEED_TENTHS = Number((PARAMS.SEED_TIER_STANDARD * 10n) / PARAMS.WAD);
const DEEP_SEED_TENTHS = Number((PARAMS.SEED_TIER_DEEP * 10n) / PARAMS.WAD);

export function EarlyFeeInspector({ uiLocale }: { uiLocale: 'en' | 'ko' }) {
  const t = useTranslations('docs');
  const [elapsedSec, setElapsedSec] = useState<number>(60);

  const earlyFeeSim = useMemo(() => {
    const totalFeeBps = curveFeeBps(elapsedSec);
    const excessFeeBps = Math.max(0, totalFeeBps - PARAMS.FEE_BPS);
    const sampleBuyEth = 1_000_000_000_000_000_000n;
    const quote = quoteCurveBuy(0n, 0n, sampleBuyEth, elapsedSec);
    const walletCap = curveWalletCap(elapsedSec);
    return { totalFeeBps, excessFeeBps, quote, walletCap };
  }, [elapsedSec]);

  return (
    <div className="rounded-sm border border-border bg-surface-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text">
          <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
          {t('earlyInspectorTitle')}
        </span>
        <span className="font-mono text-xs font-semibold text-muted">
          {t('earlyInspectorTime', { seconds: elapsedSec })}
        </span>
      </div>
      <div className="mt-3">
        <label htmlFor="docs-elapsed-slider" className="sr-only">
          {t('earlySliderAria')}
        </label>
        <input
          id="docs-elapsed-slider"
          type="range"
          min={0}
          max={PARAMS.EARLY_CAP_WINDOW}
          step={15}
          value={elapsedSec}
          onChange={(e) => setElapsedSec(Number(e.target.value))}
          className="h-6 w-full cursor-pointer accent-text"
        />
        <div className="flex justify-between font-mono text-[11px] text-muted">
          <span>{t('earlyAxisStart')}</span>
          <span>{t('earlyAxisMid', { seconds: PARAMS.EARLY_DURATION })}</span>
          <span>{t('earlyAxisEnd', { seconds: PARAMS.EARLY_CAP_WINDOW })}</span>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="text-[11px] text-muted">{t('earlyMetricFee')}</p>
          <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text">
            {formatBpsPercent(earlyFeeSim.totalFeeBps, 2)}
          </p>
        </div>
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="text-[11px] text-muted">{t('earlyMetricExcess')}</p>
          <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-success-text">
            +{formatBpsPercent(earlyFeeSim.excessFeeBps, 2)}
          </p>
        </div>
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="text-[11px] text-muted">{t('earlyMetricCap')}</p>
          <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text">
            {formatTokenCompact(earlyFeeSim.walletCap, uiLocale)}
          </p>
        </div>
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="text-[11px] text-muted">{t('earlyMetricOut')}</p>
          <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text">
            {formatTokenCompact(earlyFeeSim.quote.tokensOut, uiLocale)}
          </p>
        </div>
      </div>
    </div>
  );
}

export function FloorVaultSimulator({ uiLocale }: { uiLocale: 'en' | 'ko' }) {
  const t = useTranslations('docs');
  const [seedTenths, setSeedTenths] = useState<number>(STANDARD_SEED_TENTHS);
  const [burnPct, setBurnPct] = useState<number>(0);

  const seedPresets = [
    {
      key: 'starter',
      label: t('presetStarter', { eth: formatEth(PARAMS.MIN_SEED) }),
      tenths: MIN_SEED_TENTHS,
    },
    {
      key: 'standard',
      label: t('presetStandard', { eth: formatEth(PARAMS.SEED_TIER_STANDARD) }),
      tenths: STANDARD_SEED_TENTHS,
    },
    {
      key: 'deep',
      label: t('presetDeep', { eth: formatEth(PARAMS.SEED_TIER_DEEP) }),
      tenths: DEEP_SEED_TENTHS,
    },
  ] as const;

  const floorSim = useMemo(() => {
    const seedWei = BigInt(seedTenths) * 100_000_000_000_000_000n;
    const tier = getSeedTier(seedWei);
    const vaultAtGrad = seedWei + GRAD_VAULT_ETH;
    const circulating = (PARAMS.CURVE_TOKENS * BigInt(100 - burnPct)) / 100n;
    const floorWei = floorPriceWei(vaultAtGrad, circulating);
    const ratioBps = GRAD_POOL_PRICE > 0n ? Number((floorWei * BPS_DENOM) / GRAD_POOL_PRICE) : 0;
    const gradRatioBps = estimatedGraduationFloorRatioBps(seedWei);
    const redeemQuote = quoteFloorRedeem(vaultAtGrad, circulating, SAMPLE_REDEEM_TOKENS);
    const dailyCapEth = (vaultAtGrad * BigInt(PARAMS.REDEEM_DAILY_CAP_BPS)) / BPS_DENOM;

    return {
      tier,
      vaultAtGrad,
      circulating,
      floorWei,
      ratioBps,
      gradRatioBps,
      redeemQuote,
      dailyCapEth,
    };
  }, [seedTenths, burnPct]);

  return (
    <div data-testid="floor-simulator" className="rounded-sm border border-border bg-surface-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text">
          <Vault className="h-4 w-4" aria-hidden="true" />
          {t('floorSimTitle')}
        </span>
        <Badge tone="info">{t('floorSimTier', { tier: floorSim.tier.toUpperCase() })}</Badge>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {seedPresets.map((preset) => {
          const active = seedTenths === preset.tenths;
          return (
            <Button
              key={preset.key}
              variant={active ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setSeedTenths(preset.tenths)}
            >
              {preset.label}
            </Button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="docs-seed-slider" className="font-semibold text-text">
              {t('seedSliderLabel')}
            </label>
            <span className="font-mono font-bold tabular-nums text-text">
              {(seedTenths / 10).toFixed(1)} ETH
            </span>
          </div>
          <input
            id="docs-seed-slider"
            type="range"
            min={MIN_SEED_TENTHS}
            max={50}
            step={1}
            value={seedTenths}
            onChange={(e) => setSeedTenths(Number(e.target.value))}
            className="mt-1.5 h-6 w-full cursor-pointer accent-text"
          />
          <div className="flex justify-between font-mono text-[11px] text-muted">
            <span>{formatEth(PARAMS.MIN_SEED)} ETH</span>
            <span>{formatEth(PARAMS.SEED_TIER_DEEP)} ETH</span>
            <span>5.0 ETH</span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="docs-burn-slider" className="font-semibold text-text">
              {t('burnSliderLabel')}
            </label>
            <span className="font-mono font-bold tabular-nums text-text">{burnPct}%</span>
          </div>
          <input
            id="docs-burn-slider"
            type="range"
            min={0}
            max={60}
            step={5}
            value={burnPct}
            onChange={(e) => setBurnPct(Number(e.target.value))}
            className="mt-1.5 h-6 w-full cursor-pointer accent-text"
          />
          <div className="flex justify-between font-mono text-[11px] text-muted">
            <span>0% ({formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale)})</span>
            <span>30% ({formatTokenCompact((PARAMS.CURVE_TOKENS * 70n) / 100n, uiLocale)})</span>
            <span>60% ({formatTokenCompact((PARAMS.CURVE_TOKENS * 40n) / 100n, uiLocale)})</span>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-sm border border-border bg-surface p-3">
          <p className="text-[11px] text-muted">{t('metricVaultGrad')}</p>
          <p
            data-testid="sim-vault-eth"
            className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text"
          >
            {formatEth(floorSim.vaultAtGrad)} ETH
          </p>
        </div>
        <div className="rounded-sm border border-border bg-surface p-3">
          <p className="text-[11px] text-muted">{t('metricFloorPrice')}</p>
          <p
            data-testid="sim-floor-price"
            className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text"
          >
            {formatTinyPriceEth(floorSim.floorWei)} ETH
          </p>
        </div>
        <div className="rounded-sm border border-border bg-surface p-3">
          <p className="text-[11px] text-muted">{t('metricFloorRatio')}</p>
          <p
            data-testid="sim-floor-ratio"
            className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-success-text"
          >
            {formatBpsPercent(floorSim.ratioBps, 1)}
          </p>
          {burnPct > 0 ? (
            <p className="font-mono text-[10px] text-muted">
              {t('metricBaseRatio', { ratio: formatBpsPercent(floorSim.gradRatioBps, 1) })}
            </p>
          ) : null}
        </div>
        <div className="rounded-sm border border-border bg-surface p-3">
          <p className="text-[11px] text-muted">
            {t('metricDailyCap', { pct: PARAMS.REDEEM_DAILY_CAP_BPS / 100 })}
          </p>
          <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text">
            {formatEth(floorSim.dailyCapEth)} ETH
          </p>
        </div>
      </div>

      <div className="mt-3 rounded-sm border border-border bg-surface px-3 py-2.5 text-xs text-muted">
        {t('redeemExample', {
          sampleTokens: formatTokenCompact(SAMPLE_REDEEM_TOKENS, uiLocale),
          circTokens: formatTokenCompact(floorSim.circulating, uiLocale),
          ethOut: formatEth(floorSim.redeemQuote.ethOut),
          redeemPct: PARAMS.REDEEM_FEE_BPS / 100,
          feeEth: formatEth(floorSim.redeemQuote.feeEth),
        })}
      </div>
    </div>
  );
}

export function RetentionFeeSimulator() {
  const t = useTranslations('docs');
  const [feePhase, setFeePhase] = useState<'fixed' | 'retention'>('retention');
  const [retentionPct, setRetentionPct] = useState<number>(65);

  const feeSim = useMemo(() => {
    const secondsSinceGrad =
      feePhase === 'fixed' ? 0 : (PARAMS.CREATOR_FIXED_DAYS + 1) * PARAMS.SECONDS_PER_DAY;
    const retentionBps = retentionPct * 100;
    const creatorBps = creatorShareBps(secondsSinceGrad, retentionBps);
    const unearnedToVaultBps = PARAMS.FEE_SPLIT_CREATOR_MAX_BPS - creatorBps;
    const totalFloorBps = PARAMS.FEE_SPLIT_FLOOR_BPS + unearnedToVaultBps;

    return {
      creatorBps,
      unearnedToVaultBps,
      holdersBps: PARAMS.FEE_SPLIT_HOLDERS_BPS,
      totalFloorBps,
      buybackBps: PARAMS.FEE_SPLIT_BUYBACK_BPS,
      treasuryBps: PARAMS.FEE_SPLIT_TREASURY_BPS,
    };
  }, [feePhase, retentionPct]);

  return (
    <div
      data-testid="retention-simulator"
      className="rounded-sm border border-border bg-surface-2 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text">
          <Flame className="h-4 w-4 text-danger-text" aria-hidden="true" />
          {t('feeSimTitle', { baseFee: formatBpsPercent(PARAMS.FEE_BPS, 0) })}
        </span>
        <div className="flex gap-1.5">
          <Button
            variant={feePhase === 'fixed' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setFeePhase('fixed')}
          >
            {t('phaseFixedBtn', { days: PARAMS.CREATOR_FIXED_DAYS })}
          </Button>
          <Button
            variant={feePhase === 'retention' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setFeePhase('retention')}
          >
            {t('phaseRetentionBtn', { days: PARAMS.CREATOR_FIXED_DAYS })}
          </Button>
        </div>
      </div>

      {feePhase === 'retention' ? (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="docs-retention-slider" className="font-semibold text-text">
              {t('retentionSliderLabel')}
            </label>
            <span className="font-mono font-bold tabular-nums text-text">{retentionPct}%</span>
          </div>
          <input
            id="docs-retention-slider"
            type="range"
            min={0}
            max={100}
            step={5}
            value={retentionPct}
            onChange={(e) => setRetentionPct(Number(e.target.value))}
            className="mt-1.5 h-6 w-full cursor-pointer accent-text"
          />
          <div className="flex justify-between font-mono text-[11px] text-muted">
            <span>{t('retentionAxisMin', { pct: PARAMS.CREATOR_MIN_BPS / 100 })}</span>
            <span>{t('retentionAxisMid', { pct: PARAMS.CREATOR_FIXED_BPS / 100 })}</span>
            <span>{t('retentionAxisMax', { pct: PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100 })}</span>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted">
          {t('fixedWindowExplainer', {
            days: PARAMS.CREATOR_FIXED_DAYS,
            fixedPct: PARAMS.CREATOR_FIXED_BPS / 100,
            redirectPct: (PARAMS.FEE_SPLIT_CREATOR_MAX_BPS - PARAMS.CREATOR_FIXED_BPS) / 100,
          })}
        </p>
      )}

      <div
        className="mt-4 flex h-4 w-full overflow-hidden rounded-pill border border-border bg-surface"
        role="img"
        aria-label={`${t('splitCreator')} ${formatBpsPercent(feeSim.creatorBps, 1)}, ${t('splitHolders')} ${formatBpsPercent(feeSim.holdersBps, 1)}, ${t('splitFloor')} ${formatBpsPercent(feeSim.totalFloorBps, 1)}, ${t('splitBuyback')} ${formatBpsPercent(feeSim.buybackBps, 1)}, ${t('splitTreasury')} ${formatBpsPercent(feeSim.treasuryBps, 1)}`}
      >
        <div className="bg-sun" style={{ width: `${feeSim.creatorBps / 100}%` }} />
        <div className="bg-celadon" style={{ width: `${feeSim.holdersBps / 100}%` }} />
        <div className="bg-success" style={{ width: `${feeSim.totalFloorBps / 100}%` }} />
        <div className="bg-coral" style={{ width: `${feeSim.buybackBps / 100}%` }} />
        <div className="bg-slate" style={{ width: `${feeSim.treasuryBps / 100}%` }} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className="h-2 w-2 rounded-full bg-sun" aria-hidden="true" />
            {t('splitCreator')}
          </p>
          <p
            data-testid="sim-creator-share"
            className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text"
          >
            {formatBpsPercent(feeSim.creatorBps, 1)}
          </p>
        </div>
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className="h-2 w-2 rounded-full bg-celadon" aria-hidden="true" />
            {t('splitHolders')}
          </p>
          <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text">
            {formatBpsPercent(feeSim.holdersBps, 1)}
          </p>
        </div>
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
            {t('splitFloor')}
          </p>
          <p
            data-testid="sim-floor-share"
            className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-success-text"
          >
            {formatBpsPercent(feeSim.totalFloorBps, 1)}
          </p>
          {feeSim.unearnedToVaultBps > 0 ? (
            <p className="font-mono text-[10px] text-muted">
              {t('splitRedirect', { pct: formatBpsPercent(feeSim.unearnedToVaultBps, 1) })}
            </p>
          ) : null}
        </div>
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className="h-2 w-2 rounded-full bg-coral" aria-hidden="true" />
            {t('splitBuyback')}
          </p>
          <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text">
            {formatBpsPercent(feeSim.buybackBps, 1)}
          </p>
        </div>
        <div className="rounded-sm border border-border bg-surface p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className="h-2 w-2 rounded-full bg-slate" aria-hidden="true" />
            {t('splitTreasury')}
          </p>
          <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-text">
            {formatBpsPercent(feeSim.treasuryBps, 1)}
          </p>
        </div>
      </div>
    </div>
  );
}
