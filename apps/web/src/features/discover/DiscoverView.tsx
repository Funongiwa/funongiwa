'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Flame, LayoutGrid, List, Search, TrendingUp, Vault } from 'lucide-react';
import { PARAMS } from '@funongiwa/config';
import type { TokenDetail, TokenSort, TokenSummary } from '@funongiwa/sdk/types';
import {
  Button,
  Card,
  EmptyState,
  formatBpsPercent,
  formatEth,
  Skeleton,
  Tabs,
  TokenAvatar,
  TokenCard,
  TokenFeedCard,
} from '@funongiwa/ui';
import { DEMO_TOKENS, listTokens } from '../../lib/api.js';
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription.js';

interface PulseEntry {
  id: string;
  tag: 'graduated' | 'bonding' | 'launch';
  text: string;
  href?: string;
}

export function DiscoverView({ locale }: { locale: string }) {
  const t = useTranslations('discover');
  const uiLocale: 'en' | 'ko' = locale === 'ko' ? 'ko' : 'en';
  const gradEth = formatEth(PARAMS.GRAD_RAISE);

  const summarizeToken = (tok: TokenSummary): string => {
    const maybeDesc = (tok as Partial<TokenDetail>).description;
    if (maybeDesc) return maybeDesc;
    if (tok.phase === 'graduated') {
      return t('graduatedSummary', {
        ratio: formatBpsPercent(tok.floorRatioBps),
        vaultEth: formatEth(tok.vaultEth),
      });
    }
    return t('bondingSummary', {
      pct: (tok.bondingProgressBps / 100).toFixed(1),
      gradEth,
    });
  };
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<TokenSort>('trending');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'feed' | 'grid'>('feed');
  const [pulseItems, setPulseItems] = useState<PulseEntry[]>([
    {
      id: 'init-1',
      tag: 'graduated',
      text: `${t('pulseGraduated', { sym: '$TILE' })} · 18.0% / 4.65 ETH`,
      href: `/${locale}/token/0x1111111111111111111111111111111111111111`,
    },
    {
      id: 'init-2',
      tag: 'bonding',
      text: `$CLAY · ${t('bondingSummary', { pct: '91.5', gradEth })}`,
      href: `/${locale}/token/0x2222222222222222222222222222222222222222`,
    },
    {
      id: 'init-3',
      tag: 'bonding',
      text: `$CLDN · ${t('bondingSummary', { pct: '65.0', gradEth })}`,
      href: `/${locale}/token/0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`,
    },
    {
      id: 'init-4',
      tag: 'launch',
      text: `${t('pulseLaunched', { sym: '$KILN' })} · ${formatEth(PARAMS.MIN_SEED)} ETH`,
      href: `/${locale}/token/0x4444444444444444444444444444444444444444`,
    },
  ]);

  useRealtimeSubscription(['feed:new', 'feed:graduated'], queryClient, (msg) => {
    const payload = msg.data as { symbol?: string; address?: string; token?: string };
    const sym = payload.symbol ? `$${payload.symbol}` : 'Token';
    const addr = payload.address ?? payload.token;
    const isGrad = msg.channel === 'feed:graduated';
    const next: PulseEntry = {
      id: `${Date.now()}-${Math.random()}`,
      tag: isGrad ? 'graduated' : 'launch',
      text: isGrad ? t('pulseGraduated', { sym }) : t('pulseLaunched', { sym }),
      href: addr ? `/${locale}/token/${addr}` : undefined,
    };
    setPulseItems((prev) => [next, ...prev].slice(0, 8));
  });

  const { data, isLoading } = useQuery({
    queryKey: ['tokens', sort, search],
    queryFn: async () => {
      try {
        return await listTokens({ sort, q: search || undefined, limit: 24 });
      } catch {
        const q = search.trim().toLowerCase();
        const filtered = DEMO_TOKENS.filter((tok) => {
          if (sort === 'graduated' && tok.phase !== 'graduated') return false;
          if (sort === 'graduating' && tok.phase !== 'active') return false;
          if (
            sort === 'winding' &&
            tok.healthState !== 'Watch' &&
            tok.healthState !== 'Warning' &&
            tok.healthState !== 'WindDown'
          ) {
            return false;
          }
          if (q) {
            return (
              tok.name.toLowerCase().includes(q) ||
              tok.symbol.toLowerCase().includes(q) ||
              tok.address.toLowerCase().includes(q)
            );
          }
          return true;
        });
        return { items: filtered as TokenSummary[], nextCursor: null };
      }
    },
    staleTime: 5000,
  });

  // Unfiltered snapshot for the right-hand context rail (Protocol Snapshot + About to Graduate)
  const { data: allData } = useQuery({
    queryKey: ['tokens', 'trending', ''],
    queryFn: async () => {
      try {
        return await listTokens({ sort: 'trending', limit: 24 });
      } catch {
        return { items: DEMO_TOKENS as readonly TokenSummary[], nextCursor: null };
      }
    },
    staleTime: 10_000,
  });

  const items = data?.items ?? [];
  const allItems = allData?.items ?? items;
  const graduatedCount = allItems.filter((tok) => tok.phase === 'graduated').length;
  const totalVaultWei = allItems.reduce((acc, tok) => acc + BigInt(tok.vaultEth), 0n);
  const totalVol24hWei = allItems.reduce((acc, tok) => acc + BigInt(tok.volume24h), 0n);
  const graduatingSoon = allItems
    .filter((tok) => tok.phase === 'active')
    .sort((a, b) => b.bondingProgressBps - a.bondingProgressBps)
    .slice(0, 3);

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Ink brand header bar — keeps the feed immediately above the fold */}
      <section className="tile-hero-pattern-ink rounded-md border border-border bg-ink px-4 py-4 text-cloud md:px-6 md:py-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-pill border border-celadon/40 bg-celadon/15 px-2 py-0.5 text-celadon">
                <span className="h-1.5 w-1.5 rounded-full bg-celadon" aria-hidden="true" />
                {t('pillCurve')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-pill border border-coral/40 bg-coral/15 px-2 py-0.5 text-coral">
                <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />
                {t('pillPool')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-pill border border-sun/40 bg-sun/15 px-2 py-0.5 text-sun">
                <span className="h-1.5 w-1.5 rounded-full bg-sun" aria-hidden="true" />
                {t('pillVault')}
              </span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight text-cloud md:text-3xl">
              {t('title')}
            </h1>
            <p className="mt-1 text-sm text-[#B9C2CF]">{t('subtitle')}</p>
          </div>
          <Link href={`/${locale}/create`} className="shrink-0">
            <Button variant="primary" size="md">
              {t('createFirst')}
            </Button>
          </Link>
        </div>
      </section>

      {/* FeedLoop 2-column content-first layout: Scrollable Feed + Sticky Context Rail */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-8">
          <h2 className="sr-only">{t('sortAria')}</h2>
          {/* Compact Feed Control Card: Search + View Switcher + Sort Tabs */}
          <Card className="flex flex-col gap-3" padded={false}>
            <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
              <div className="relative min-w-0 flex-1">
                <label htmlFor="discover-search" className="sr-only">
                  {t('searchPlaceholder')}
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  id="discover-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="h-[44px] w-full rounded-sm border border-border bg-bg pl-9 pr-3 text-sm text-text placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
              </div>

              <div
                className="flex items-center rounded-sm border border-border bg-surface-2 p-0.5"
                role="group"
                aria-label={t('feedLayoutAria')}
              >
                <button
                  type="button"
                  onClick={() => setViewMode('feed')}
                  aria-pressed={viewMode === 'feed'}
                  aria-label={t('feedViewAria')}
                  className={`inline-flex h-[40px] w-[44px] items-center justify-center rounded-sm transition-colors ${
                    viewMode === 'feed' ? 'bg-surface text-text' : 'text-muted hover:text-text'
                  }`}
                >
                  <List className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-pressed={viewMode === 'grid'}
                  aria-label={t('gridViewAria')}
                  className={`inline-flex h-[40px] w-[44px] items-center justify-center rounded-sm transition-colors ${
                    viewMode === 'grid' ? 'bg-surface text-text' : 'text-muted hover:text-text'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="px-3">
              <Tabs
                ariaLabel={t('sortAria')}
                activeId={sort}
                onChange={setSort}
                className="border-b-0"
                items={[
                  { id: 'trending', label: t('tabs.trending') },
                  { id: 'new', label: t('tabs.new') },
                  { id: 'graduating', label: t('tabs.graduating') },
                  { id: 'graduated', label: t('tabs.graduated') },
                  { id: 'trust', label: t('tabs.trust') },
                  { id: 'winding', label: t('tabs.winding') },
                ]}
              />
            </div>
          </Card>

          {/* Main Uniform Feed Cards */}
          {isLoading ? (
            <div className="flex flex-col gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-44 w-full rounded-md" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              message={t('empty')}
              action={
                <Link href={`/${locale}/create`}>
                  <Button variant="primary">{t('createFirst')}</Button>
                </Link>
              }
            />
          ) : viewMode === 'feed' ? (
            <div className="flex flex-col gap-3">
              {items.map((tok) => (
                <TokenFeedCard
                  key={tok.address}
                  token={tok}
                  href={`/${locale}/token/${tok.address}`}
                  locale={uiLocale}
                  description={summarizeToken(tok)}
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {items.map((tok) => (
                <TokenCard
                  key={tok.address}
                  token={tok}
                  href={`/${locale}/token/${tok.address}`}
                  locale={uiLocale}
                />
              ))}
            </div>
          )}
        </div>

        {/* Sticky FeedLoop Right Context Rail */}
        <aside className="flex flex-col gap-3 lg:col-span-4">
          <div className="flex flex-col gap-3 lg:sticky lg:top-[72px]">
            {/* 1. Live Pulse Stream */}
            <Card className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-pill bg-primary px-2.5 py-0.5 font-mono text-[11px] font-bold text-on-primary">
                  <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />
                  {t('livePulse')}
                </span>
                <span className="text-xs text-muted">{t('onChainStream')}</span>
              </div>

              <ul aria-live="polite" className="divide-y divide-border">
                {pulseItems.slice(0, 5).map((entry) => {
                  const dotColor =
                    entry.tag === 'graduated'
                      ? 'bg-sun'
                      : entry.tag === 'bonding'
                        ? 'bg-celadon'
                        : 'bg-coral';
                  const rowBody = (
                    <span className="flex min-h-[44px] items-center gap-2.5 py-1.5 text-xs text-text">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 leading-snug">{entry.text}</span>
                    </span>
                  );
                  return (
                    <li key={entry.id}>
                      {entry.href ? (
                        <Link
                          href={entry.href}
                          className="block rounded-sm transition-colors hover:bg-surface-2/70"
                        >
                          {rowBody}
                        </Link>
                      ) : (
                        rowBody
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>

            {/* 2. Protocol Snapshot */}
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                <Vault className="h-4 w-4 text-text" aria-hidden="true" />
                <span>{t('protocolSnapshot')}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-sm bg-surface-2 p-2.5">
                  <span className="block text-[11px] text-muted">{t('liveTokens')}</span>
                  <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-text">
                    {allItems.length}
                  </span>
                </div>
                <div className="rounded-sm bg-surface-2 p-2.5">
                  <span className="block text-[11px] text-muted">{t('graduated')}</span>
                  <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-text">
                    {graduatedCount}
                  </span>
                </div>
                <div className="rounded-sm border border-highlight/40 bg-highlight/20 p-2.5">
                  <span className="block text-[11px] font-medium text-text">
                    {t('totalVaultEth')}
                  </span>
                  <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-text">
                    {formatEth(totalVaultWei)} ETH
                  </span>
                </div>
                <div className="rounded-sm border border-primary/40 bg-primary/15 p-2.5">
                  <span className="block text-[11px] font-medium text-text">{t('volume24h')}</span>
                  <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-text">
                    {formatEth(totalVol24hWei)} ETH
                  </span>
                </div>
              </div>
            </Card>

            {/* 3. About to Graduate Spotlight */}
            {graduatingSoon.length > 0 ? (
              <Card className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                    <Flame className="h-4 w-4 text-danger-text" aria-hidden="true" />
                    <span>{t('closestToGrad', { gradEth })}</span>
                  </span>
                  <TrendingUp className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </div>

                <div className="flex flex-col gap-2">
                  {graduatingSoon.map((tok) => {
                    const pct = Math.min(100, tok.bondingProgressBps / 100);
                    return (
                      <Link
                        key={tok.address}
                        href={`/${locale}/token/${tok.address}`}
                        className="flex min-h-[52px] flex-col justify-center gap-1.5 rounded-sm border border-border bg-surface-2/60 px-3 py-2 transition-colors hover:border-text/30 hover:bg-surface-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <TokenAvatar
                              symbol={tok.symbol}
                              name={tok.name}
                              imageUrl={tok.imageUrl}
                              size={26}
                            />
                            <span className="truncate text-xs font-bold text-text">{tok.name}</span>
                            <span className="font-mono text-[11px] text-muted">${tok.symbol}</span>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-text">
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-pill bg-border/60">
                          <div
                            className="h-full rounded-pill bg-primary"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </Card>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
