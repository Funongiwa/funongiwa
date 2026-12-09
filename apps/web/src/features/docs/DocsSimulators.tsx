'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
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
const SAMPLE_BUY_ETH = PARAMS.GRAD_RAISE / 6n;
const SEED_UNIT_WEI = PARAMS.MIN_SEED;
const MIN_SEED_UNITS = 1;
const STANDARD_SEED_UNITS = Math.max(1, Number(PARAMS.SEED_TIER_STANDARD / SEED_UNIT_WEI));
const DEEP_SEED_UNITS = Math.max(1, Number(PARAMS.SEED_TIER_DEEP / SEED_UNIT_WEI));
const MAX_SEED_UNITS = 50;

export function EarlyFeeInspector({ uiLocale }: { uiLocale: 'en' | 'ko' }) {
  const t = useTranslations('docs');
  const [elapsedSec, setElapsedSec] = useState<number>(Math.floor(PARAMS.EARLY_DURATION / 2));

  const earlyFeeSim = useMemo(() => {
    const totalFeeBps = curveFeeBps(elapsedSec);
    const excessFeeBps = Math.max(0, totalFeeBps - PARAMS.FEE_BPS);
    const quote = quoteCurveBuy(0n, 0n, SAMPLE_BUY_ETH, elapsedSec);
    const walletCap = curveWalletCap(elapsedSec);
    return { totalFeeBps, excessFeeBps, quote, walletCap };
  }, [elapsedSec]);

  return (
    <div className="rounded-md border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-display text-sm font-semibold text-text">{t('earlyInspectorTitle')}</p>
        <span className="font-mono text-xs text-muted">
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
          step={Math.max(5, Math.floor(PARAMS.EARLY_CAP_WINDOW / 40))}
          value={elapsedSec}
          onChange={(e) => setElapsedSec(Number(e.target.value))}
          className="h-6 w-full cursor-pointer accent-primary"
        />
        <div className="flex justify-between font-mono text-[11px] text-muted">
          <span>{t('earlyAxisStart')}</span>
          <span>{t('earlyAxisMid', { seconds: PARAMS.EARLY_DURATION })}</span>
          <span>{t('earlyAxisEnd', { seconds: PARAMS.EARLY_CAP_WINDOW })}</span>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-border/70 pt-4 sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted">{t('earlyMetricFee')}</dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-text">
            {formatBpsPercent(earlyFeeSim.totalFeeBps, 2)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t('earlyMetricExcess')}</dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-success-text">
            +{formatBpsPercent(earlyFeeSim.excessFeeBps, 2)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t('earlyMetricCap')}</dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-text">
            {formatTokenCompact(earlyFeeSim.walletCap, uiLocale)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">
            {t('earlyMetricOut', { eth: formatEth(SAMPLE_BUY_ETH) })}
          </dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-text">
            {formatTokenCompact(earlyFeeSim.quote.tokensOut, uiLocale)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function FloorVaultSimulator({ uiLocale }: { uiLocale: 'en' | 'ko' }) {
  const t = useTranslations('docs');
  const [seedUnits, setSeedUnits] = useState<number>(STANDARD_SEED_UNITS);
  const [burnPct, setBurnPct] = useState<number>(0);

  const seedPresets = [
    {
      key: 'starter',
      label: t('presetStarter', { eth: formatEth(PARAMS.MIN_SEED) }),
      units: MIN_SEED_UNITS,
    },
    {
      key: 'standard',
      label: t('presetStandard', { eth: formatEth(PARAMS.SEED_TIER_STANDARD) }),
      units: STANDARD_SEED_UNITS,
    },
    {
      key: 'deep',
      label: t('presetDeep', { eth: formatEth(PARAMS.SEED_TIER_DEEP) }),
      units: DEEP_SEED_UNITS,
    },
  ] as const;

  const floorSim = useMemo(() => {
    const seedWei = BigInt(seedUnits) * SEED_UNIT_WEI;
    const tier = getSeedTier(seedWei);
    const vaultAtGrad = seedWei + GRAD_VAULT_ETH;
    const circulating = (PARAMS.CURVE_TOKENS * BigInt(100 - burnPct)) / 100n;
    const floorWei = floorPriceWei(vaultAtGrad, circulating);
    const ratioBps = GRAD_POOL_PRICE > 0n ? Number((floorWei * BPS_DENOM) / GRAD_POOL_PRICE) : 0;
    const gradRatioBps = estimatedGraduationFloorRatioBps(seedWei);
    const redeemQuote = quoteFloorRedeem(vaultAtGrad, circulating, SAMPLE_REDEEM_TOKENS);
    const dailyCapEth = (vaultAtGrad * BigInt(PARAMS.REDEEM_DAILY_CAP_BPS)) / BPS_DENOM;

    return {
      seedWei,
      tier,
      vaultAtGrad,
      circulating,
      floorWei,
      ratioBps,
      gradRatioBps,
      redeemQuote,
      dailyCapEth,
    };
  }, [seedUnits, burnPct]);

  return (
    <div data-testid="floor-simulator" className="rounded-md border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-display text-sm font-semibold text-text">{t('floorSimTitle')}</p>
        <span className="font-mono text-xs text-muted">
          {t('floorSimTier', { tier: floorSim.tier.toUpperCase() })}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {seedPresets.map((preset) => {
          const active = seedUnits === preset.units;
          return (
            <Button
              key={preset.key}
              variant={active ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setSeedUnits(preset.units)}
            >
              {preset.label}
            </Button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="docs-seed-slider" className="font-medium text-text">
              {t('seedSliderLabel')}
            </label>
            <span className="font-mono font-medium tabular-nums text-text">
              {formatEth(floorSim.seedWei)} ETH
            </span>
          </div>
          <input
            id="docs-seed-slider"
            type="range"
            min={MIN_SEED_UNITS}
            max={MAX_SEED_UNITS}
            step={1}
            value={seedUnits}
            onChange={(e) => setSeedUnits(Number(e.target.value))}
            className="mt-1.5 h-6 w-full cursor-pointer accent-primary"
          />
          <div className="flex justify-between font-mono text-[11px] text-muted">
            <span>{formatEth(PARAMS.MIN_SEED)} ETH</span>
            <span>{formatEth(PARAMS.SEED_TIER_DEEP)} ETH</span>
            <span>{formatEth(BigInt(MAX_SEED_UNITS) * SEED_UNIT_WEI)} ETH</span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="docs-burn-slider" className="font-medium text-text">
              {t('burnSliderLabel')}
            </label>
            <span className="font-mono font-medium tabular-nums text-text">{burnPct}%</span>
          </div>
          <input
            id="docs-burn-slider"
            type="range"
            min={0}
            max={60}
            step={5}
            value={burnPct}
            onChange={(e) => setBurnPct(Number(e.target.value))}
            className="mt-1.5 h-6 w-full cursor-pointer accent-primary"
          />
          <div className="flex justify-between font-mono text-[11px] text-muted">
            <span>0% ({formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale)})</span>
            <span>30% ({formatTokenCompact((PARAMS.CURVE_TOKENS * 70n) / 100n, uiLocale)})</span>
            <span>60% ({formatTokenCompact((PARAMS.CURVE_TOKENS * 40n) / 100n, uiLocale)})</span>
          </div>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-border/70 pt-4 sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted">{t('metricVaultGrad')}</dt>
          <dd
            data-testid="sim-vault-eth"
            className="mt-1 font-mono text-sm font-semibold tabular-nums text-text"
          >
            {formatEth(floorSim.vaultAtGrad)} ETH
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t('metricFloorPrice')}</dt>
          <dd
            data-testid="sim-floor-price"
            className="mt-1 font-mono text-sm font-semibold tabular-nums text-text"
          >
            {formatTinyPriceEth(floorSim.floorWei)} ETH
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t('metricFloorRatio')}</dt>
          <dd
            data-testid="sim-floor-ratio"
            className="mt-1 font-mono text-sm font-semibold tabular-nums text-success-text"
          >
            {formatBpsPercent(floorSim.ratioBps, 1)}
          </dd>
          {burnPct > 0 ? (
            <dd className="font-mono text-[11px] text-muted">
              {t('metricBaseRatio', { ratio: formatBpsPercent(floorSim.gradRatioBps, 1) })}
            </dd>
          ) : null}
        </div>
        <div>
          <dt className="text-xs text-muted">
            {t('metricDailyCap', { pct: PARAMS.REDEEM_DAILY_CAP_BPS / 100 })}
          </dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-text">
            {formatEth(floorSim.dailyCapEth)} ETH
          </dd>
        </div>
      </dl>

      <p className="mt-4 border-t border-border/70 pt-3 text-xs leading-relaxed text-muted">
        {t('redeemExample', {
          sampleTokens: formatTokenCompact(SAMPLE_REDEEM_TOKENS, uiLocale),
          circTokens: formatTokenCompact(floorSim.circulating, uiLocale),
          ethOut: formatEth(floorSim.redeemQuote.ethOut),
          redeemPct: PARAMS.REDEEM_FEE_BPS / 100,
          feeEth: formatEth(floorSim.redeemQuote.feeEth),
        })}
      </p>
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
      className="rounded-md border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display text-sm font-semibold text-text">
          {t('feeSimTitle', { baseFee: formatBpsPercent(PARAMS.FEE_BPS, 0) })}
        </p>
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
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="docs-retention-slider" className="font-medium text-text">
              {t('retentionSliderLabel')}
            </label>
            <span className="font-mono font-medium tabular-nums text-text">{retentionPct}%</span>
          </div>
          <input
            id="docs-retention-slider"
            type="range"
            min={0}
            max={100}
            step={5}
            value={retentionPct}
            onChange={(e) => setRetentionPct(Number(e.target.value))}
            className="mt-1.5 h-6 w-full cursor-pointer accent-primary"
          />
          <div className="flex justify-between font-mono text-[11px] text-muted">
            <span>{t('retentionAxisMin', { pct: PARAMS.CREATOR_MIN_BPS / 100 })}</span>
            <span>{t('retentionAxisMid', { pct: PARAMS.CREATOR_FIXED_BPS / 100 })}</span>
            <span>{t('retentionAxisMax', { pct: PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100 })}</span>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-muted">
          {t('fixedWindowExplainer', {
            days: PARAMS.CREATOR_FIXED_DAYS,
            fixedPct: PARAMS.CREATOR_FIXED_BPS / 100,
            redirectPct: (PARAMS.FEE_SPLIT_CREATOR_MAX_BPS - PARAMS.CREATOR_FIXED_BPS) / 100,
          })}
        </p>
      )}

      <div
        className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2"
        role="img"
        aria-label={`${t('splitCreator')} ${formatBpsPercent(feeSim.creatorBps, 1)}, ${t('splitHolders')} ${formatBpsPercent(feeSim.holdersBps, 1)}, ${t('splitFloor')} ${formatBpsPercent(feeSim.totalFloorBps, 1)}, ${t('splitBuyback')} ${formatBpsPercent(feeSim.buybackBps, 1)}, ${t('splitTreasury')} ${formatBpsPercent(feeSim.treasuryBps, 1)}`}
      >
        <div className="bg-sun" style={{ width: `${feeSim.creatorBps / 100}%` }} />
        <div className="bg-celadon" style={{ width: `${feeSim.holdersBps / 100}%` }} />
        <div className="bg-success" style={{ width: `${feeSim.totalFloorBps / 100}%` }} />
        <div className="bg-coral" style={{ width: `${feeSim.buybackBps / 100}%` }} />
        <div className="bg-slate" style={{ width: `${feeSim.treasuryBps / 100}%` }} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border/70 pt-4 sm:grid-cols-5">
        <div>
          <dt className="flex items-center gap-1.5 text-xs text-muted">
            <span className="h-2 w-2 rounded-full bg-sun" aria-hidden="true" />
            {t('splitCreator')}
          </dt>
          <dd
            data-testid="sim-creator-share"
            className="mt-1 font-mono text-sm font-semibold tabular-nums text-text"
          >
            {formatBpsPercent(feeSim.creatorBps, 1)}
          </dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-xs text-muted">
            <span className="h-2 w-2 rounded-full bg-celadon" aria-hidden="true" />
            {t('splitHolders')}
          </dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-text">
            {formatBpsPercent(feeSim.holdersBps, 1)}
          </dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-xs text-muted">
            <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
            {t('splitFloor')}
          </dt>
          <dd
            data-testid="sim-floor-share"
            className="mt-1 font-mono text-sm font-semibold tabular-nums text-success-text"
          >
            {formatBpsPercent(feeSim.totalFloorBps, 1)}
          </dd>
          {feeSim.unearnedToVaultBps > 0 ? (
            <dd className="font-mono text-[11px] text-muted">
              {t('splitRedirect', { pct: formatBpsPercent(feeSim.unearnedToVaultBps, 1) })}
            </dd>
          ) : null}
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-xs text-muted">
            <span className="h-2 w-2 rounded-full bg-coral" aria-hidden="true" />
            {t('splitBuyback')}
          </dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-text">
            {formatBpsPercent(feeSim.buybackBps, 1)}
          </dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-xs text-muted">
            <span className="h-2 w-2 rounded-full bg-slate" aria-hidden="true" />
            {t('splitTreasury')}
          </dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-text">
            {formatBpsPercent(feeSim.treasuryBps, 1)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
