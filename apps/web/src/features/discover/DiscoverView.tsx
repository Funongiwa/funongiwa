'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BookOpen,
  Droplets,
  Flame,
  LayoutGrid,
  List,
  Radio,
  Rocket,
  Search,
  TrendingUp,
  Vault,
  Wallet,
} from 'lucide-react';
import { PARAMS } from '@funongiwa/config';
import type { TokenDetail, TokenSort, TokenSummary } from '@funongiwa/sdk/types';
import {
  Button,
  Card,
  EmptyState,
  formatBpsPercent,
  formatEth,
  formatWeiAsUsd,
  Skeleton,
  Tabs,
  TokenAvatar,
  TokenCard,
  TokenFeedCard,
} from '@funongiwa/ui';
import { DEMO_TOKENS, IS_LOCAL_API, listTokens } from '../../lib/api.js';
import { useEthUsdPrice } from '../../hooks/useEthUsdPrice.js';
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription.js';

interface PulseEntry {
  id: string;
  tag: 'graduated' | 'bonding' | 'launch';
  text: string;
  href?: string;
}

const FAUCET_URL = 'https://faucet.giwa.io';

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
  const { ethUsd } = useEthUsdPrice();
  const [sort, setSort] = useState<TokenSort>('trending');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'feed' | 'grid'>('grid');
  const [livePulse, setLivePulse] = useState<PulseEntry[]>([]);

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
    setLivePulse((prev) => [next, ...prev].slice(0, 6));
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['tokens', sort, search],
    queryFn: async () => {
      try {
        return await listTokens({ sort, q: search || undefined, limit: 24 });
      } catch (err) {
        if (!IS_LOCAL_API) throw err;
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
    retry: 2,
  });

  // Unfiltered snapshot for Hero KPIs and Right Rail (Protocol Snapshot + About to Graduate + Pulse)
  const { data: allData } = useQuery({
    queryKey: ['tokens', 'trending', ''],
    queryFn: async () => {
      try {
        return await listTokens({ sort: 'trending', limit: 24 });
      } catch (err) {
        if (!IS_LOCAL_API) throw err;
        return { items: DEMO_TOKENS as readonly TokenSummary[], nextCursor: null };
      }
    },
    staleTime: 10_000,
    retry: 2,
  });

  const items = data?.items ?? [];
  const allItems = allData?.items ?? items;
  const graduatedCount = allItems.filter((tok) => tok.phase === 'graduated').length;
  const totalVaultWei = allItems.reduce((acc, tok) => acc + BigInt(tok.vaultEth), 0n);
  const totalVol24hWei = allItems.reduce((acc, tok) => acc + BigInt(tok.volume24h), 0n);
  const totalVaultUsd = formatWeiAsUsd(totalVaultWei, ethUsd, { compact: true });
  const totalVol24hUsd = formatWeiAsUsd(totalVol24hWei, ethUsd, { compact: true });
  const graduatingSoon = allItems
    .filter((tok) => tok.phase === 'active')
    .sort((a, b) => b.bondingProgressBps - a.bondingProgressBps)
    .slice(0, 3);

  // Derive pulse entries strictly from live WebSocket events + real indexed tokens (never fake tokens)
  const pulseItems = useMemo<PulseEntry[]>(() => {
    const derived: PulseEntry[] = allItems.slice(0, 5).map((tok) => {
      const sym = `$${tok.symbol}`;
      if (tok.phase === 'graduated') {
        return {
          id: `tok-${tok.address}`,
          tag: 'graduated',
          text: `${t('pulseGraduated', { sym })} · ${formatBpsPercent(tok.floorRatioBps)} / ${formatEth(tok.vaultEth)} ETH`,
          href: `/${locale}/token/${tok.address}`,
        };
      }
      if (tok.bondingProgressBps >= 5000) {
        return {
          id: `tok-${tok.address}`,
          tag: 'bonding',
          text: `${sym} · ${t('bondingSummary', {
            pct: (tok.bondingProgressBps / 100).toFixed(1),
            gradEth,
          })}`,
          href: `/${locale}/token/${tok.address}`,
        };
      }
      return {
        id: `tok-${tok.address}`,
        tag: 'launch',
        text: `${t('pulseLaunched', { sym })} · ${formatEth(tok.seedWei)} ETH`,
        href: `/${locale}/token/${tok.address}`,
      };
    });
    return [...livePulse, ...derived].slice(0, 5);
  }, [allItems, gradEth, livePulse, locale, t]);

  const isBrandNewNetwork = !isLoading && allItems.length === 0 && !search.trim();

  return (
    <div className="flex flex-col gap-5">
      {/* Layered Playful-Pro Hero with integrated live protocol KPI ribbon */}
      <section className="tile-hero-pattern-ink rounded-lg border border-border bg-ink px-5 py-6 text-cloud shadow-md md:px-7 md:py-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-celadon/40 bg-celadon/15 px-2.5 py-0.5 text-celadon">
                <span className="h-1.5 w-1.5 rounded-full bg-celadon" aria-hidden="true" />
                {t('pillCurve')}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-coral/40 bg-coral/15 px-2.5 py-0.5 text-coral">
                <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />
                {t('pillPool')}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-sun/40 bg-sun/15 px-2.5 py-0.5 text-sun">
                <span className="h-1.5 w-1.5 rounded-full bg-sun" aria-hidden="true" />
                {t('pillVault')}
              </span>
            </div>

            <h1 className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight text-cloud sm:text-3xl md:text-4xl">
              {t('title')}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#C4CEDD]">{t('subtitle')}</p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <Link href={`/${locale}/create`}>
              <Button variant="primary" size="lg">
                <Rocket className="h-4 w-4" aria-hidden="true" />
                <span>{t('createFirst')}</span>
              </Button>
            </Link>
            <Link
              href={`/${locale}/docs`}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-md border border-white/20 bg-white/10 px-4 text-sm font-semibold text-cloud transition-colors hover:bg-white/15"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>{t('docsCta')}</span>
            </Link>
          </div>
        </div>

        {/* Integrated live telemetry KPI ribbon */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4 sm:grid-cols-4">
          <div className="rounded-md border border-white/10 bg-white/5 px-3 py-2.5">
            <span className="block text-[11px] font-medium text-[#B9C2CF]">{t('liveTokens')}</span>
            <span className="mt-0.5 block font-mono text-lg font-extrabold tabular-nums text-cloud">
              {allItems.length}
            </span>
          </div>
          <div className="rounded-md border border-white/10 bg-white/5 px-3 py-2.5">
            <span className="block text-[11px] font-medium text-[#B9C2CF]">{t('graduated')}</span>
            <span className="mt-0.5 block font-mono text-lg font-extrabold tabular-nums text-celadon">
              {graduatedCount}
            </span>
          </div>
          <div className="rounded-md border border-sun/25 bg-sun/10 px-3 py-2.5">
            <span className="block text-[11px] font-medium text-[#E5E9F0]">
              {t('totalVaultEth')}
            </span>
            <span className="mt-0.5 block font-mono text-lg font-extrabold tabular-nums text-sun">
              {totalVaultUsd ?? `${formatEth(totalVaultWei)} ETH`}
            </span>
            {totalVaultUsd ? (
              <span className="block font-mono text-[11px] tabular-nums text-[#E5E9F0]/80">
                {formatEth(totalVaultWei)} ETH
              </span>
            ) : null}
          </div>
          <div className="rounded-md border border-celadon/25 bg-celadon/10 px-3 py-2.5">
            <span className="block text-[11px] font-medium text-[#E5E9F0]">{t('volume24h')}</span>
            <span className="mt-0.5 block font-mono text-lg font-extrabold tabular-nums text-cloud">
              {totalVol24hUsd ?? `${formatEth(totalVol24hWei)} ETH`}
            </span>
            {totalVol24hUsd ? (
              <span className="block font-mono text-[11px] tabular-nums text-[#C4CEDD]">
                {formatEth(totalVol24hWei)} ETH
              </span>
            ) : null}
          </div>
        </div>
      </section>

      {/* Main 2-column FeedLoop layout: Scannable Launch Grid/Feed + Sticky Context Rail */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-3.5 lg:col-span-8">
          <h2 className="sr-only">{t('sortAria')}</h2>

          {/* Unified Control Bar: Search + Layout Switcher + Sort Tabs */}
          <Card className="flex flex-col gap-3" padded={false}>
            <div className="flex flex-wrap items-center gap-2 px-3.5 pt-3.5">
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
                  className="h-[44px] w-full rounded-md border border-border bg-bg pl-9 pr-3 text-sm text-text placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
              </div>

              <div
                className="flex items-center rounded-md border border-border bg-surface-2 p-0.5"
                role="group"
                aria-label={t('feedLayoutAria')}
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-pressed={viewMode === 'grid'}
                  aria-label={t('gridViewAria')}
                  className={`inline-flex h-[40px] w-[44px] items-center justify-center rounded-sm transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-surface text-text shadow-sm'
                      : 'text-muted hover:text-text'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('feed')}
                  aria-pressed={viewMode === 'feed'}
                  aria-label={t('feedViewAria')}
                  className={`inline-flex h-[40px] w-[44px] items-center justify-center rounded-sm transition-colors ${
                    viewMode === 'feed'
                      ? 'bg-surface text-text shadow-sm'
                      : 'text-muted hover:text-text'
                  }`}
                >
                  <List className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="px-3.5">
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

          {/* Main Token Grid / Stream / First-Launch Onboarding */}
          {isLoading ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-52 w-full rounded-lg" />
              ))}
            </div>
          ) : isError && items.length === 0 ? (
            <EmptyState
              title="Indexer temporarily unreachable"
              message="Could not fetch live launches from the FunOnGiwa API right now. Retry in a moment."
              action={
                <Button variant="primary" onClick={() => void refetch()}>
                  Retry
                </Button>
              }
            />
          ) : isBrandNewNetwork ? (
            <Card className="flex flex-col gap-5 p-6">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2 w-7 rounded-pill bg-celadon" />
                  <span className="h-2 w-5 rounded-pill bg-coral" />
                  <span className="h-2 w-3.5 rounded-pill bg-sun" />
                </div>
                <h3 className="font-display text-xl font-extrabold text-text">
                  {t('emptyLiveTitle')}
                </h3>
                <p className="text-sm leading-relaxed text-muted">{t('emptyLiveBody')}</p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-2/80 p-3.5">
                  <Wallet className="h-4 w-4 text-text" aria-hidden="true" />
                  <p className="font-display text-sm font-bold text-text">{t('step1Title')}</p>
                  <p className="text-xs leading-relaxed text-muted">{t('step1Body')}</p>
                </div>
                <div className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-2/80 p-3.5">
                  <Droplets className="h-4 w-4 text-text" aria-hidden="true" />
                  <p className="font-display text-sm font-bold text-text">{t('step2Title')}</p>
                  <p className="text-xs leading-relaxed text-muted">
                    {t('step2Body', { minSeed: formatEth(PARAMS.MIN_SEED) })}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-2/80 p-3.5">
                  <Rocket className="h-4 w-4 text-text" aria-hidden="true" />
                  <p className="font-display text-sm font-bold text-text">{t('step3Title')}</p>
                  <p className="text-xs leading-relaxed text-muted">{t('step3Body')}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Link href={`/${locale}/create`}>
                  <Button variant="primary" size="lg">
                    <Rocket className="h-4 w-4" aria-hidden="true" />
                    <span>{t('createFirst')}</span>
                  </Button>
                </Link>
                <a
                  href={FAUCET_URL}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-md border border-border bg-surface-2 px-4 text-sm font-semibold text-text transition-colors hover:bg-surface"
                >
                  <Droplets className="h-4 w-4" aria-hidden="true" />
                  <span>{t('faucetCta')}</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </Card>
          ) : items.length === 0 ? (
            <EmptyState
              message={t('empty')}
              action={
                <Link href={`/${locale}/create`}>
                  <Button variant="primary">{t('createFirst')}</Button>
                </Link>
              }
            />
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {items.map((tok) => (
                <TokenCard
                  key={tok.address}
                  token={tok}
                  href={`/${locale}/token/${tok.address}`}
                  locale={uiLocale}
                  ethUsd={ethUsd}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-3.5">
              {items.map((tok) => (
                <TokenFeedCard
                  key={tok.address}
                  token={tok}
                  href={`/${locale}/token/${tok.address}`}
                  locale={uiLocale}
                  description={summarizeToken(tok)}
                  ethUsd={ethUsd}
                />
              ))}
            </div>
          )}
        </div>

        {/* Sticky Context Rail: Live Pulse + About to Graduate + Protocol Snapshot */}
        <aside className="flex flex-col gap-3.5 lg:col-span-4">
          <div className="flex flex-col gap-3.5 lg:sticky lg:top-[76px]">
            {/* 1. Live Pulse Stream */}
            <Card className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-pill bg-primary px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-on-primary">
                  <span className="h-1.5 w-1.5 rounded-full bg-ink" aria-hidden="true" />
                  {t('livePulse')}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-muted">
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('onChainStream')}</span>
                </span>
              </div>

              {pulseItems.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-md border border-border/80 bg-surface-2/70 px-3 py-3 text-xs text-muted">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-celadon" aria-hidden="true" />
                  <span className="leading-relaxed">{t('pulseEmpty')}</span>
                </div>
              ) : (
                <ul aria-live="polite" className="divide-y divide-border/80">
                  {pulseItems.map((entry) => {
                    const dotColor =
                      entry.tag === 'graduated'
                        ? 'bg-sun'
                        : entry.tag === 'bonding'
                          ? 'bg-celadon'
                          : 'bg-coral';
                    const rowBody = (
                      <span className="flex min-h-[44px] items-center gap-2.5 px-1.5 py-1.5 text-xs text-text">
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
                            className="block rounded-sm transition-colors hover:bg-surface-2/80"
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
              )}
            </Card>

            {/* 2. About to Graduate Spotlight */}
            {graduatingSoon.length > 0 ? (
              <Card className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted">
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
                        className="flex min-h-[54px] flex-col justify-center gap-1.5 rounded-md border border-border bg-surface-2/70 px-3 py-2 transition-colors hover:border-primary/60 hover:bg-surface-2"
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
                          <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-text">
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-pill bg-border/60">
                          <div
                            className="h-full rounded-pill bg-gradient-to-r from-celadon to-sun"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </Card>
            ) : null}

            {/* 3. Protocol Snapshot */}
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                <Vault className="h-4 w-4 text-text" aria-hidden="true" />
                <span>{t('protocolSnapshot')}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md bg-surface-2/80 p-2.5">
                  <span className="block text-[11px] text-muted">{t('liveTokens')}</span>
                  <span className="mt-0.5 block font-mono text-base font-extrabold tabular-nums text-text">
                    {allItems.length}
                  </span>
                </div>
                <div className="rounded-md bg-surface-2/80 p-2.5">
                  <span className="block text-[11px] text-muted">{t('graduated')}</span>
                  <span className="mt-0.5 block font-mono text-base font-extrabold tabular-nums text-text">
                    {graduatedCount}
                  </span>
                </div>
                <div className="rounded-md border border-highlight/35 bg-highlight/15 p-2.5">
                  <span className="block text-[11px] font-medium text-text">
                    {t('totalVaultEth')}
                  </span>
                  <span className="mt-0.5 block font-mono text-base font-extrabold tabular-nums text-text">
                    {totalVaultUsd ?? `${formatEth(totalVaultWei)} ETH`}
                  </span>
                  {totalVaultUsd ? (
                    <span className="block font-mono text-[10px] tabular-nums text-muted">
                      {formatEth(totalVaultWei)} ETH
                    </span>
                  ) : null}
                </div>
                <div className="rounded-md border border-primary/35 bg-primary/15 p-2.5">
                  <span className="block text-[11px] font-medium text-text">{t('volume24h')}</span>
                  <span className="mt-0.5 block font-mono text-base font-extrabold tabular-nums text-text">
                    {totalVol24hUsd ?? `${formatEth(totalVol24hWei)} ETH`}
                  </span>
                  {totalVol24hUsd ? (
                    <span className="block font-mono text-[10px] tabular-nums text-muted">
                      {formatEth(totalVol24hWei)} ETH
                    </span>
                  ) : null}
                </div>
              </div>
            </Card>
          </div>
        </aside>
      </div>
    </div>
  );
}
