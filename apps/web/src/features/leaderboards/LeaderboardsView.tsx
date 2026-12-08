'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import type { LeaderboardKind } from '@funongiwa/sdk/types';
import { Card, formatBpsPercent, formatEth, Tabs, TokenAvatar, TrustBadge } from '@funongiwa/ui';
import { DEMO_TOKENS, getLeaderboard } from '../../lib/api.js';

function rankBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-sun text-ink';
  if (rank === 2) return 'bg-celadon text-ink';
  if (rank === 3) return 'bg-coral text-ink';
  return 'bg-surface-2 text-muted';
}

export function LeaderboardsView({ locale }: { locale: string }) {
  const t = useTranslations('leaderboards');
  const [kind, setKind] = useState<LeaderboardKind>('trust');

  const { data: rows = [] } = useQuery({
    queryKey: ['leaderboard', kind],
    queryFn: async () => {
      try {
        return await getLeaderboard(kind);
      } catch {
        return DEMO_TOKENS.map((t, i) => ({
          rank: i + 1,
          token: t,
          metricValue:
            kind === 'trust'
              ? String(t.trustScore ?? 0)
              : kind === 'retention'
                ? String(t.retentionBps)
                : t.volume24h,
          metricLabel: kind,
          rewardWei: null,
        }));
      }
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="tile-hero-pattern-ink rounded-md border border-border bg-ink px-5 py-4 text-cloud">
        <h1 className="font-display text-2xl font-extrabold text-cloud md:text-3xl">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-[#B9C2CF]">{t('subtitle')}</p>
      </div>

      <Card padded={false}>
        <div className="px-3 pt-1">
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

      <Card padded={false}>
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.token.address}>
              <Link
                href={`/${locale}/token/${row.token.address}`}
                className="flex min-h-[68px] flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-surface-2/60"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm font-mono text-xs font-extrabold ${rankBadgeClass(row.rank)}`}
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
                  <span className="font-mono text-sm font-semibold tabular-nums text-text">
                    {kind === 'launches'
                      ? `${formatEth(row.metricValue)} ETH`
                      : kind === 'retention'
                        ? formatBpsPercent(Number(row.metricValue))
                        : `${row.metricValue}/100`}
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
