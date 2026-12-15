'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Award, ChevronRight, Crown, Rocket, Trophy } from 'lucide-react';
import type { LeaderboardKind } from '@funongiwa/sdk/types';
import {
  Button,
  Card,
  EmptyState,
  formatBpsPercent,
  formatEth,
  formatWeiAsUsd,
  Tabs,
  TokenAvatar,
  TrustBadge,
} from '@funongiwa/ui';
import { DEMO_TOKENS, getLeaderboard, IS_LOCAL_API } from '../../lib/api.js';
import { useEthUsdPrice } from '../../hooks/useEthUsdPrice.js';

function rankBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-sun text-ink';
  if (rank === 2) return 'bg-celadon text-ink';
  if (rank === 3) return 'bg-coral text-ink';
  return 'bg-surface-2 text-muted';
}

function podiumBorderClass(rank: number): string {
  if (rank === 1) return 'border-highlight/60';
  if (rank === 2) return 'border-primary/60';
  return 'border-accent/60';
}

export function LeaderboardsView({ locale }: { locale: string }) {
  const t = useTranslations('leaderboards');
  const { ethUsd } = useEthUsdPrice();
  const [kind, setKind] = useState<LeaderboardKind>('trust');

  const { data: rows = [] } = useQuery({
    queryKey: ['leaderboard', kind],
    queryFn: async () => {
      try {
        return await getLeaderboard(kind);
      } catch (err) {
        if (!IS_LOCAL_API) throw err;
        return DEMO_TOKENS.map((tok, i) => ({
          rank: i + 1,
          token: tok,
          metricValue:
            kind === 'trust'
              ? String(tok.trustScore ?? 0)
              : kind === 'retention'
                ? String(tok.retentionBps)
                : tok.volume24h,
          metricLabel: kind,
          rewardWei: null,
        }));
      }
    },
  });

  const formatMetric = (value: string): string => {
    if (kind === 'launches') {
      const usd = formatWeiAsUsd(value, ethUsd, { compact: true });
      return usd ? `${usd} (${formatEth(value)} ETH)` : `${formatEth(value)} ETH`;
    }
    if (kind === 'retention') return formatBpsPercent(Number(value));
    return `${value}/100`;
  };

  const metricLabel =
    kind === 'launches'
      ? t('metricVolume')
      : kind === 'retention'
        ? t('metricRetention')
        : t('metricTrust');

  const podium = rows.length >= 3 ? rows.slice(0, 3) : [];

  return (
    <div className="flex flex-col gap-5">
      <div className="tile-hero-pattern-ink rounded-lg border border-border bg-ink px-5 py-5 text-cloud md:px-6">
        <div className="flex items-center gap-2 text-xs font-semibold text-sun">
          <Trophy className="h-4 w-4" aria-hidden="true" />
          <span>FunOnGiwa</span>
        </div>
        <h1 className="mt-1.5 font-display text-2xl font-extrabold text-cloud md:text-3xl">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-[#C4CEDD]">{t('subtitle')}</p>
      </div>

      <Card padded={false}>
        <div className="px-3.5 pt-1">
          <Tabs
            ariaLabel={t('tabsAria')}
            activeId={kind}
            onChange={setKind}
            className="border-b-0"
            items={[
              { id: 'trust', label: t('tabTrust') },
              { id: 'retention', label: t('tabRetention') },
              { id: 'launches', label: t('tabLaunches') },
            ]}
          />
        </div>
      </Card>

      {rows.length === 0 ? (
        <EmptyState
          message={t('empty')}
          action={
            <Link href={`/${locale}/create`}>
              <Button variant="primary">
                <Rocket className="h-4 w-4" aria-hidden="true" />
                <span>{t('launchFirst')}</span>
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          {podium.length > 0 ? (
            <section className="flex flex-col gap-3">
              <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-muted">
                {t('podiumHeading')}
              </h2>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                {podium.map((row) => (
                  <Link
                    key={row.token.address}
                    href={`/${locale}/token/${row.token.address}`}
                    className="block rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <Card
                      interactive
                      className={`flex h-full flex-col justify-between gap-3 ${podiumBorderClass(row.rank)}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 font-mono text-xs font-extrabold ${rankBadgeClass(row.rank)}`}
                        >
                          {row.rank === 1 ? (
                            <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Award className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>#{row.rank}</span>
                        </span>
                        <TrustBadge grade={row.token.trustGrade} score={row.token.trustScore} />
                      </div>

                      <div className="flex items-center gap-3">
                        <TokenAvatar
                          symbol={row.token.symbol}
                          name={row.token.name}
                          imageUrl={row.token.imageUrl}
                          size={44}
                        />
                        <div className="min-w-0">
                          <p className="truncate font-display text-base font-extrabold text-text">
                            {row.token.name}
                          </p>
                          <p className="font-mono text-xs text-muted">${row.token.symbol}</p>
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between rounded-md bg-surface-2/80 px-3 py-2">
                        <span className="text-[11px] font-medium text-muted">{metricLabel}</span>
                        <span className="font-mono text-base font-extrabold tabular-nums text-text">
                          {formatMetric(row.metricValue)}
                        </span>
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <Card padded={false}>
            <ul className="divide-y divide-border/80">
              {rows.map((row) => (
                <li key={row.token.address}>
                  <Link
                    href={`/${locale}/token/${row.token.address}`}
                    className="flex min-h-[68px] flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-surface-2/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-xs font-extrabold ${rankBadgeClass(row.rank)}`}
                      >
                        #{row.rank}
                      </span>
                      <TokenAvatar
                        symbol={row.token.symbol}
                        name={row.token.name}
                        imageUrl={row.token.imageUrl}
                        size={40}
                      />
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-extrabold text-text">
                          {row.token.name}
                        </p>
                        <p className="font-mono text-xs text-muted">${row.token.symbol}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <TrustBadge grade={row.token.trustGrade} score={row.token.trustScore} />
                      <span className="font-mono text-sm font-bold tabular-nums text-text">
                        {formatMetric(row.metricValue)}
                      </span>
                      <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
