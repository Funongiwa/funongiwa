import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, BookOpen } from 'lucide-react';
import { PARAMS } from '@funongiwa/config';
import {
  estimatedGraduationFloorRatioBps,
  floorPriceWei,
  poolSpotPriceWei,
} from '@funongiwa/sdk/math';
import {
  Card,
  formatBpsPercent,
  formatEth,
  formatTinyPriceEth,
  formatTokenCompact,
} from '@funongiwa/ui';

export default async function HelpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('help');
  const uiLocale: 'en' | 'ko' = locale === 'ko' ? 'ko' : 'en';

  const bpsDenom = BigInt(PARAMS.BPS_DENOM);
  const poolEth = (PARAMS.GRAD_RAISE * BigInt(PARAMS.POOL_SHARE_BPS)) / bpsDenom;
  const vaultEth = (PARAMS.GRAD_RAISE * BigInt(PARAMS.VAULT_SHARE_BPS)) / bpsDenom;
  const starterTotalVault = PARAMS.MIN_SEED + vaultEth;
  const starterFloor = floorPriceWei(starterTotalVault, PARAMS.CURVE_TOKENS);
  const gradPoolPrice = poolSpotPriceWei(poolEth, PARAMS.POOL_TOKENS);
  const starterRatioBps = estimatedGraduationFloorRatioBps(PARAMS.MIN_SEED);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="tile-hero-pattern-ink rounded-lg border border-border bg-ink px-5 py-5 text-cloud md:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-cloud md:text-3xl">
              {t('title')}
            </h1>
            <p className="mt-1 text-sm text-[#B9C2CF]">{t('subtitle')}</p>
          </div>
          <Link
            href={`/${locale}/docs`}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-md bg-celadon px-4 text-sm font-bold text-ink transition-opacity hover:opacity-90"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            {t('fullDocsCta')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <Card className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-celadon font-mono text-xs font-extrabold text-ink">
            1
          </span>
          <h2 className="font-display text-lg font-extrabold text-text">{t('s1Title')}</h2>
        </div>
        <p className="text-sm leading-relaxed text-muted">
          {t('s1Body', {
            minSeed: formatEth(PARAMS.MIN_SEED),
            curveTokens: formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale),
            gradRaise: formatEth(PARAMS.GRAD_RAISE),
            poolPct: PARAMS.POOL_SHARE_BPS / 100,
            poolEth: formatEth(poolEth),
            poolTokens: formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale),
            vaultPct: PARAMS.VAULT_SHARE_BPS / 100,
            vaultEth: formatEth(vaultEth),
          })}
        </p>
      </Card>

      <Card className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-coral font-mono text-xs font-extrabold text-ink">
            2
          </span>
          <h2 className="font-display text-lg font-extrabold text-text">{t('s2Title')}</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[300px] text-left text-xs">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-3">{t('colParam')}</th>
                <th className="py-2 text-right">{t('colValue')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-text">
              <tr>
                <td className="py-2.5 pr-3 font-sans">{t('rowBaseFee')}</td>
                <td className="whitespace-nowrap py-2.5 text-right">
                  {formatBpsPercent(PARAMS.FEE_BPS)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-sans">
                  {t('rowEarlyFee', { seconds: PARAMS.EARLY_DURATION })}
                </td>
                <td className="whitespace-nowrap py-2.5 text-right">
                  {formatBpsPercent(PARAMS.EARLY_FEE_START_BPS)} →{' '}
                  {formatBpsPercent(PARAMS.FEE_BPS)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-sans">{t('rowFeeSplit')}</td>
                <td className="whitespace-nowrap py-2.5 text-right">
                  {PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100}% / {PARAMS.FEE_SPLIT_HOLDERS_BPS / 100}%
                  / {PARAMS.FEE_SPLIT_FLOOR_BPS / 100}% / {PARAMS.FEE_SPLIT_BUYBACK_BPS / 100}% /{' '}
                  {PARAMS.FEE_SPLIT_TREASURY_BPS / 100}%
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-sans">{t('rowRedeemFee')}</td>
                <td className="whitespace-nowrap py-2.5 text-right">
                  {formatBpsPercent(PARAMS.REDEEM_FEE_BPS)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-sans">{t('rowDailyCap')}</td>
                <td className="whitespace-nowrap py-2.5 text-right">
                  {t('perUtcDay', { pct: formatBpsPercent(PARAMS.REDEEM_DAILY_CAP_BPS) })}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-sun font-mono text-xs font-extrabold text-ink">
            3
          </span>
          <h2 className="font-display text-lg font-extrabold text-text">{t('s3Title')}</h2>
        </div>
        <p className="text-sm leading-relaxed text-muted">
          {t('s3Body', {
            minSeed: formatEth(PARAMS.MIN_SEED),
            vaultEth: formatEth(vaultEth),
            totalVaultEth: formatEth(starterTotalVault),
            curveTokens: formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale),
            floorPrice: formatTinyPriceEth(starterFloor),
            floorRatio: formatBpsPercent(starterRatioBps, 1),
            poolPrice: formatTinyPriceEth(gradPoolPrice),
            redeemFeePct: PARAMS.REDEEM_FEE_BPS / 100,
            holdHours: PARAMS.REDEEM_HOLD / 3600,
            dailyCapPct: PARAMS.REDEEM_DAILY_CAP_BPS / 100,
          })}
        </p>
      </Card>

      <Card className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-ink font-mono text-xs font-extrabold text-cloud">
            4
          </span>
          <h2 className="font-display text-lg font-extrabold text-text">{t('s4Title')}</h2>
        </div>
        <p className="text-sm leading-relaxed text-muted">{t('s4Body')}</p>
      </Card>
    </div>
  );
}
