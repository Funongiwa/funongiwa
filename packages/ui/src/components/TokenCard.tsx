import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import type { TokenSummary } from '@funongiwa/sdk/types';
import { formatBpsPercent, formatEth, formatRelativeTime, formatTinyPriceEth } from '../format.js';
import { BondingProgress } from './BondingProgress.js';
import { HealthIcon } from './HealthMeter.js';
import { SeedBadge } from './SeedBadge.js';
import { TrustBadge } from './TrustBadge.js';

const AVATAR_SWATCHES = [
  'bg-celadon text-ink border-ink/15',
  'bg-coral text-ink border-ink/15',
  'bg-sun text-ink border-ink/15',
] as const;

function pickAvatarSwatch(symbol: string): string {
  let hash = 0;
  for (let i = 0; i < symbol.length; i += 1) {
    hash = (hash * 31 + symbol.charCodeAt(i)) >>> 0;
  }
  return AVATAR_SWATCHES[hash % AVATAR_SWATCHES.length]!;
}

export function TokenAvatar({
  symbol,
  name,
  imageUrl,
  size = 44,
}: {
  symbol: string;
  name: string;
  imageUrl: string | null;
  size?: number;
}) {
  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={name}
        width={size}
        height={size}
        className="shrink-0 rounded-md border border-border object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      aria-label={name}
      style={{ width: size, height: size }}
      className={`flex shrink-0 items-center justify-center rounded-md border font-display text-sm font-extrabold ${pickAvatarSwatch(symbol)}`}
    >
      {symbol.slice(0, 3).toUpperCase()}
    </div>
  );
}

export interface TokenCardProps {
  token: TokenSummary;
  href: string;
  locale?: 'en' | 'ko';
  description?: string | null;
}

/**
 * Uniform, shadow-free grid card following FeedLoop spacing & card consistency rules.
 */
export function TokenCard({ token, href, locale = 'en' }: TokenCardProps) {
  const positive = token.priceChange24hBps >= 0;
  return (
    <a
      href={href}
      className="group flex flex-col justify-between gap-3 rounded-md border border-border bg-surface p-4 transition-colors duration-[var(--motion-hover)] hover:border-text/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <TokenAvatar
              symbol={token.symbol}
              name={token.name}
              imageUrl={token.imageUrl}
              size={40}
            />
            <div className="min-w-0">
              <h3 className="truncate font-display text-[15px] font-extrabold leading-snug text-text group-hover:underline">
                {token.name}
              </h3>
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <span className="font-mono font-medium">${token.symbol}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{formatRelativeTime(token.lastTradeAt, locale)}</span>
              </div>
            </div>
          </div>
          <HealthIcon state={token.healthState} />
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-sm bg-surface-2 px-2.5 py-2">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-muted">Price</span>
            <span className="block truncate font-mono text-sm font-semibold tabular-nums text-text">
              {formatTinyPriceEth(token.lastPriceWei)} ETH
            </span>
          </div>
          <div className="text-right">
            <span className="block text-[11px] font-medium text-muted">24h</span>
            <span
              className={`inline-flex items-center justify-end gap-0.5 font-mono text-sm font-semibold tabular-nums ${
                positive ? 'text-success-text' : 'text-danger-text'
              }`}
            >
              {positive ? (
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {formatBpsPercent(Math.abs(token.priceChange24hBps))}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-muted">
          <span>
            FDV{' '}
            <strong className="font-mono font-semibold tabular-nums text-text">
              {formatEth(token.fdvWei)} ETH
            </strong>
          </span>
          <span>
            Vol{' '}
            <strong className="font-mono font-semibold tabular-nums text-text">
              {formatEth(token.volume24h)} ETH
            </strong>
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        {token.phase === 'active' ? (
          <BondingProgress
            ethReserveWei={token.ethReserve}
            progressBps={token.bondingProgressBps}
            compact
          />
        ) : (
          <div className="flex items-center justify-between rounded-sm border border-highlight/50 bg-highlight/20 px-2.5 py-1.5 text-xs">
            <span className="font-medium text-text">Floor ratio</span>
            <span className="font-mono font-semibold tabular-nums text-text">
              {formatBpsPercent(token.floorRatioBps)} · {formatEth(token.vaultEth)} ETH
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <TrustBadge grade={token.trustGrade} score={token.trustScore} />
          <span className="font-mono text-xs text-muted tabular-nums">
            {token.holderCount} holders
          </span>
        </div>
      </div>
    </a>
  );
}

/**
 * Scroll-optimized FeedLoop stream card: scannable at speed, uniform padding/radius,
 * zero heavy shadows, compact high-signal density with clear brand accents.
 */
export function TokenFeedCard({ token, href, locale = 'en', description }: TokenCardProps) {
  const positive = token.priceChange24hBps >= 0;
  return (
    <a
      href={href}
      className="group block rounded-md border border-border bg-surface p-4 transition-colors duration-[var(--motion-hover)] hover:border-text/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {/* Top author/token identity row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <TokenAvatar
            symbol={token.symbol}
            name={token.name}
            imageUrl={token.imageUrl}
            size={44}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="truncate font-display text-base font-extrabold text-text group-hover:underline">
                {token.name}
              </h3>
              <span className="font-mono text-xs font-semibold text-muted">${token.symbol}</span>
              <span className="text-xs text-muted" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-muted">
                {formatRelativeTime(token.lastTradeAt, locale)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <TrustBadge grade={token.trustGrade} score={token.trustScore} />
              <SeedBadge tier={token.seedTier} />
              <span className="inline-flex items-center gap-1 rounded-pill border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text">
                <HealthIcon state={token.healthState} />
                <span>{token.healthState}</span>
              </span>
            </div>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-0.5 rounded-pill px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
            positive ? 'bg-success/15 text-success-text' : 'bg-danger/15 text-danger-text'
          }`}
        >
          {positive ? (
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {formatBpsPercent(Math.abs(token.priceChange24hBps))}
        </span>
      </div>

      {/* Concise feed summary */}
      {description ? (
        <p className="mt-2.5 line-clamp-2 text-sm leading-snug text-muted">{description}</p>
      ) : null}

      {/* Scannable 4-column metric bar */}
      <div className="mt-3 grid grid-cols-2 gap-2 rounded-sm bg-surface-2 px-3 py-2 sm:grid-cols-4">
        <div className="min-w-0">
          <span className="block text-[11px] font-medium text-muted">Price</span>
          <span className="block truncate font-mono text-xs font-semibold tabular-nums text-text sm:text-sm">
            {formatTinyPriceEth(token.lastPriceWei)} ETH
          </span>
        </div>
        <div className="min-w-0">
          <span className="block text-[11px] font-medium text-muted">FDV</span>
          <span className="block truncate font-mono text-xs font-semibold tabular-nums text-text sm:text-sm">
            {formatEth(token.fdvWei)} ETH
          </span>
        </div>
        <div className="min-w-0">
          <span className="block text-[11px] font-medium text-muted">24h Vol</span>
          <span className="block truncate font-mono text-xs font-semibold tabular-nums text-text sm:text-sm">
            {formatEth(token.volume24h)} ETH
          </span>
        </div>
        <div className="min-w-0">
          <span className="block text-[11px] font-medium text-muted">Holders</span>
          <span className="block truncate font-mono text-xs font-semibold tabular-nums text-text sm:text-sm">
            {token.holderCount}
          </span>
        </div>
      </div>

      {/* Bottom floor / curve status + action affordance */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {token.phase === 'active' ? (
            <BondingProgress
              ethReserveWei={token.ethReserve}
              progressBps={token.bondingProgressBps}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-highlight/50 bg-highlight/20 px-3 py-1.5 text-xs">
              <span className="font-medium text-text">Floor reserve</span>
              <span className="font-mono font-semibold tabular-nums text-text">
                {formatBpsPercent(token.floorRatioBps)} of price · {formatEth(token.vaultEth)} ETH
                vault
              </span>
            </div>
          )}
        </div>
        <span className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-sm bg-primary px-3 text-xs font-semibold text-on-primary transition-filter group-hover:brightness-[0.96]">
          <span>Trade</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </a>
  );
}

export function TokenRow({ token, href, locale = 'en' }: TokenCardProps) {
  const positive = token.priceChange24hBps >= 0;
  return (
    <a
      href={href}
      className="flex min-h-[68px] items-center justify-between gap-3 rounded-md border border-border bg-surface p-3.5 transition-colors duration-[var(--motion-hover)] hover:border-text/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <TokenAvatar symbol={token.symbol} name={token.name} imageUrl={token.imageUrl} size={40} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-display text-sm font-extrabold text-text">
              {token.name}
            </span>
            <HealthIcon state={token.healthState} />
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <span className="font-mono font-medium">${token.symbol}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{formatRelativeTime(token.lastTradeAt, locale)}</span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="font-mono text-sm font-semibold tabular-nums text-text">
          {formatTinyPriceEth(token.lastPriceWei)} ETH
        </span>
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center font-mono text-xs font-medium tabular-nums ${
              positive ? 'text-success-text' : 'text-danger-text'
            }`}
          >
            {positive ? (
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
            )}
            {formatBpsPercent(Math.abs(token.priceChange24hBps))}
          </span>
          <TrustBadge grade={token.trustGrade} score={token.trustScore} />
        </div>
      </div>
    </a>
  );
}
