import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PARAMS } from '@funongiwa/config';
import {
  estimatedGraduationFloorRatioBps,
  floorPriceWei,
  poolSpotPriceWei,
} from '@funongiwa/sdk/math';
import { formatBpsPercent, formatEth, formatTinyPriceEth, formatTokenCompact } from '@funongiwa/ui';

function formatHoldDuration(seconds: number, locale: 'en' | 'ko'): string {
  if (seconds % 3600 === 0) {
    const h = seconds / 3600;
    return locale === 'ko' ? `${h}시간` : `${h}-hour`;
  }
  if (seconds % 60 === 0) {
    const m = seconds / 60;
    return locale === 'ko' ? `${m}분` : `${m}-minute`;
  }
  return locale === 'ko' ? `${seconds}초` : `${seconds}-second`;
}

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
    <article className="mx-auto max-w-[740px] py-2 pb-12">
      <header className="border-b border-border pb-6">
        <h1 className="font-display text-3xl font-bold leading-tight text-text">{t('title')}</h1>
        <p className="mt-2.5 text-[15.5px] leading-[1.7] text-muted">{t('subtitle')}</p>
        <div className="mt-4">
          <Link
            href={`/${locale}/docs`}
            className="inline-flex min-h-[36px] items-center text-sm font-medium text-text underline underline-offset-4"
          >
            {t('fullDocsCta')} →
          </Link>
        </div>
      </header>

      <section className="pt-8">
        <h2 className="font-display text-xl font-semibold text-text">{t('s1Title')}</h2>
        <p className="mt-2.5 text-[15px] leading-[1.7] text-muted">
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
      </section>

      <section className="mt-10 border-t border-border/70 pt-8">
        <h2 className="font-display text-xl font-semibold text-text">{t('s2Title')}</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[300px] text-left text-[13.5px]">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="py-2.5 pr-4 font-medium">{t('colParam')}</th>
                <th className="py-2.5 text-right font-medium">{t('colValue')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70 text-text">
              <tr>
                <td className="py-3 pr-4">{t('rowBaseFee')}</td>
                <td className="whitespace-nowrap py-3 text-right font-mono text-[13px]">
                  {formatBpsPercent(PARAMS.FEE_BPS)}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4">
                  {t('rowEarlyFee', { seconds: PARAMS.EARLY_DURATION })}
                </td>
                <td className="whitespace-nowrap py-3 text-right font-mono text-[13px]">
                  {formatBpsPercent(PARAMS.EARLY_FEE_START_BPS)} →{' '}
                  {formatBpsPercent(PARAMS.FEE_BPS)}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4">{t('rowFeeSplit')}</td>
                <td className="whitespace-nowrap py-3 text-right font-mono text-[13px]">
                  {PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100}% / {PARAMS.FEE_SPLIT_HOLDERS_BPS / 100}%
                  / {PARAMS.FEE_SPLIT_FLOOR_BPS / 100}% / {PARAMS.FEE_SPLIT_BUYBACK_BPS / 100}% /{' '}
                  {PARAMS.FEE_SPLIT_TREASURY_BPS / 100}%
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4">{t('rowRedeemFee')}</td>
                <td className="whitespace-nowrap py-3 text-right font-mono text-[13px]">
                  {formatBpsPercent(PARAMS.REDEEM_FEE_BPS)}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4">{t('rowDailyCap')}</td>
                <td className="whitespace-nowrap py-3 text-right font-mono text-[13px]">
                  {t('perUtcDay', { pct: formatBpsPercent(PARAMS.REDEEM_DAILY_CAP_BPS) })}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10 border-t border-border/70 pt-8">
        <h2 className="font-display text-xl font-semibold text-text">{t('s3Title')}</h2>
        <p className="mt-2.5 text-[15px] leading-[1.7] text-muted">
          {t('s3Body', {
            minSeed: formatEth(PARAMS.MIN_SEED),
            vaultEth: formatEth(vaultEth),
            totalVaultEth: formatEth(starterTotalVault),
            curveTokens: formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale),
            floorPrice: formatTinyPriceEth(starterFloor),
            floorRatio: formatBpsPercent(starterRatioBps, 1),
            poolPrice: formatTinyPriceEth(gradPoolPrice),
            redeemFeePct: PARAMS.REDEEM_FEE_BPS / 100,
            holdDuration: formatHoldDuration(PARAMS.REDEEM_HOLD, uiLocale),
            dailyCapPct: PARAMS.REDEEM_DAILY_CAP_BPS / 100,
          })}
        </p>
      </section>

      <section className="mt-10 border-t border-border/70 pt-8">
        <h2 className="font-display text-xl font-semibold text-text">{t('s4Title')}</h2>
        <p className="mt-2.5 text-[15px] leading-[1.7] text-muted">{t('s4Body')}</p>
      </section>
    </article>
  );
}
