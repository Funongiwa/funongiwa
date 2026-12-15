import { ArrowDownRight, ArrowUpRight, ChevronRight, Users, Vault } from 'lucide-react';
import type { TokenSummary } from '@funongiwa/sdk/types';
import {
  formatBpsPercent,
  formatEth,
  formatRelativeTime,
  formatTinyPriceEth,
  formatTinyPriceUsd,
  formatWeiAsUsd,
} from '../format.js';
import { BondingProgress } from './BondingProgress.js';
import { HealthIcon } from './HealthMeter.js';
import { SeedBadge } from './SeedBadge.js';
import { TrustBadge } from './TrustBadge.js';

const AVATAR_SWATCHES = [
  'bg-celadon text-ink border-celadon/40',
  'bg-coral text-ink border-coral/40',
  'bg-sun text-ink border-sun/40',
] as const;

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function pickAvatarSwatch(symbol: string): string {
  return AVATAR_SWATCHES[hashString(symbol) % AVATAR_SWATCHES.length]!;
}

/**
 * Deterministic lightweight SVG sparkline conveying 24h momentum at a glance.
 */
export function MiniSparkline({
  symbol,
  changeBps,
  width = 76,
  height = 28,
}: {
  symbol: string;
  changeBps: number;
  width?: number;
  height?: number;
}) {
  const positive = changeBps >= 0;
  const seed = hashString(symbol);
  const pointsCount = 9;
  const slope = Math.max(-1, Math.min(1, changeBps / 2500));
  const ys: number[] = [];

  for (let i = 0; i < pointsCount; i += 1) {
    const t = i / (pointsCount - 1);
    const wave = Math.sin((seed % 17) + i * 1.45) * 0.18 + Math.cos((seed % 11) + i * 2.1) * 0.1;
    const trend = positive
      ? 0.65 - t * (0.35 + Math.abs(slope) * 0.35)
      : 0.3 + t * (0.35 + Math.abs(slope) * 0.35);
    ys.push(Math.max(0.12, Math.min(0.88, trend + wave * (1 - t * 0.3))));
  }

  const coords = ys
    .map((y, idx) => {
      const x = ((idx / (pointsCount - 1)) * (width - 4) + 2).toFixed(1);
      const py = (y * (height - 4) + 2).toFixed(1);
      return `${x},${py}`;
    })
    .join(' ');

  const areaPoints = `2,${height - 2} ${coords} ${width - 2},${height - 2}`;
  const stroke = positive ? 'var(--primary)' : 'var(--accent)';
  const fill = positive ? 'rgba(126, 214, 190, 0.16)' : 'rgba(255, 106, 85, 0.16)';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <polygon points={areaPoints} fill={fill} />
      <polyline
        points={coords}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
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
      className={`flex shrink-0 items-center justify-center rounded-md border font-display text-sm font-extrabold tracking-tight ${pickAvatarSwatch(symbol)}`}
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
  ethUsd?: number | null;
}

/**
 * Compact, high-craft launchpad grid card with inline sparkline and instant floor/curve signal.
 */
export function TokenCard({ token, href, locale = 'en', ethUsd }: TokenCardProps) {
  const positive = token.priceChange24hBps >= 0;
  const priceUsd = formatTinyPriceUsd(token.lastPriceWei, ethUsd);
  const fdvUsd = formatWeiAsUsd(token.fdvWei, ethUsd, { compact: true });
  const volUsd = formatWeiAsUsd(token.volume24h, ethUsd, { compact: true });
  const vaultUsd = formatWeiAsUsd(token.vaultEth, ethUsd, { compact: true });
  return (
    <a
      href={href}
      className="fog-card-interactive group flex flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-4 hover:border-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <TokenAvatar
              symbol={token.symbol}
              name={token.name}
              imageUrl={token.imageUrl}
              size={40}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="truncate font-display text-[15px] font-extrabold leading-tight text-text group-hover:text-primary">
                  {token.name}
                </h3>
                <HealthIcon state={token.healthState} />
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                <span className="font-mono font-medium text-text/80">${token.symbol}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{formatRelativeTime(token.lastTradeAt, locale)}</span>
              </div>
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-0.5 rounded-pill px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
              positive ? 'bg-success/15 text-success-text' : 'bg-danger/15 text-danger-text'
            }`}
          >
            {positive ? (
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
            )}
            {formatBpsPercent(Math.abs(token.priceChange24hBps))}
          </span>
        </div>

        {/* Price + Mini Sparkline strip */}
        <div className="flex items-center justify-between gap-3 rounded-md border border-border/70 bg-surface-2 px-3 py-2">
          <div className="min-w-0">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
              Price
            </span>
            <span className="block truncate font-mono text-sm font-semibold tabular-nums text-text">
              {priceUsd ?? `${formatTinyPriceEth(token.lastPriceWei)} ETH`}
            </span>
            {priceUsd ? (
              <span className="block truncate font-mono text-[11px] tabular-nums text-muted">
                {formatTinyPriceEth(token.lastPriceWei)} ETH
              </span>
            ) : null}
          </div>
          <MiniSparkline symbol={token.symbol} changeBps={token.priceChange24hBps} />
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider text-muted">Mkt Cap</span>
            <span className="block truncate font-mono font-medium tabular-nums text-text">
              {fdvUsd ?? `${formatEth(token.fdvWei)} ETH`}
            </span>
            {fdvUsd ? (
              <span className="block truncate font-mono text-[10px] tabular-nums text-muted">
                {formatEth(token.fdvWei)} ETH
              </span>
            ) : null}
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider text-muted">24h Vol</span>
            <span className="block truncate font-mono font-medium tabular-nums text-text">
              {volUsd ?? `${formatEth(token.volume24h)} ETH`}
            </span>
            {volUsd ? (
              <span className="block truncate font-mono text-[10px] tabular-nums text-muted">
                {formatEth(token.volume24h)} ETH
              </span>
            ) : null}
          </div>
          <div className="min-w-0 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-muted">Holders</span>
            <span className="inline-flex items-center justify-end gap-1 font-mono font-medium tabular-nums text-text">
              <Users className="h-3 w-3 text-muted" aria-hidden="true" />
              {token.holderCount}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 border-t border-border/70 pt-2.5">
        {token.phase === 'active' ? (
          <BondingProgress
            ethReserveWei={token.ethReserve}
            progressBps={token.bondingProgressBps}
            ethUsd={ethUsd}
            compact
          />
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-sm border border-highlight/40 bg-highlight/15 px-2.5 py-1.5 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-text">
              <Vault className="h-3.5 w-3.5 text-warning-text" aria-hidden="true" />
              Floor
            </span>
            <span className="font-mono font-medium tabular-nums text-text">
              {formatBpsPercent(token.floorRatioBps)} ·{' '}
              {vaultUsd
                ? `${vaultUsd} (${formatEth(token.vaultEth)} ETH)`
                : `${formatEth(token.vaultEth)} ETH`}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <TrustBadge grade={token.trustGrade} score={token.trustScore} />
            <SeedBadge tier={token.seedTier} />
          </div>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-muted transition-colors group-hover:text-text">
            <span>Trade</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      </div>
    </a>
  );
}

/**
 * Compact horizontal launchpad stream card with sparkline, metric ribbon, and floor/curve bar.
 */
export function TokenFeedCard({ token, href, locale = 'en', description, ethUsd }: TokenCardProps) {
  const positive = token.priceChange24hBps >= 0;
  const priceUsd = formatTinyPriceUsd(token.lastPriceWei, ethUsd);
  const fdvUsd = formatWeiAsUsd(token.fdvWei, ethUsd, { compact: true });
  const volUsd = formatWeiAsUsd(token.volume24h, ethUsd, { compact: true });
  const vaultUsd = formatWeiAsUsd(token.vaultEth, ethUsd, { compact: true });
  return (
    <a
      href={href}
      className="fog-card-interactive group block rounded-lg border border-border bg-surface p-3.5 hover:border-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TokenAvatar
            symbol={token.symbol}
            name={token.name}
            imageUrl={token.imageUrl}
            size={42}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="truncate font-display text-base font-extrabold text-text group-hover:text-primary">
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

        <div className="flex shrink-0 items-center gap-3">
          <div className="hidden sm:block">
            <MiniSparkline symbol={token.symbol} changeBps={token.priceChange24hBps} />
          </div>
          <span
            className={`inline-flex items-center gap-0.5 rounded-pill px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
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
      </div>

      {description ? (
        <p className="mt-2 line-clamp-1 text-xs leading-relaxed text-muted sm:text-sm">
          {description}
        </p>
      ) : null}

      <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-md border border-border/60 bg-surface-2 px-3 py-2 sm:grid-cols-4">
        <div className="min-w-0">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
            Price
          </span>
          <span className="block truncate font-mono text-xs font-semibold tabular-nums text-text sm:text-sm">
            {priceUsd ?? `${formatTinyPriceEth(token.lastPriceWei)} ETH`}
          </span>
          {priceUsd ? (
            <span className="block truncate font-mono text-[10px] tabular-nums text-muted">
              {formatTinyPriceEth(token.lastPriceWei)} ETH
            </span>
          ) : null}
        </div>
        <div className="min-w-0">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
            Mkt Cap
          </span>
          <span className="block truncate font-mono text-xs font-semibold tabular-nums text-text sm:text-sm">
            {fdvUsd ?? `${formatEth(token.fdvWei)} ETH`}
          </span>
          {fdvUsd ? (
            <span className="block truncate font-mono text-[10px] tabular-nums text-muted">
              {formatEth(token.fdvWei)} ETH
            </span>
          ) : null}
        </div>
        <div className="min-w-0">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
            24h Vol
          </span>
          <span className="block truncate font-mono text-xs font-semibold tabular-nums text-text sm:text-sm">
            {volUsd ?? `${formatEth(token.volume24h)} ETH`}
          </span>
          {volUsd ? (
            <span className="block truncate font-mono text-[10px] tabular-nums text-muted">
              {formatEth(token.volume24h)} ETH
            </span>
          ) : null}
        </div>
        <div className="min-w-0">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
            Holders
          </span>
          <span className="block truncate font-mono text-xs font-semibold tabular-nums text-text sm:text-sm">
            {token.holderCount}
          </span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          {token.phase === 'active' ? (
            <BondingProgress
              ethReserveWei={token.ethReserve}
              progressBps={token.bondingProgressBps}
              ethUsd={ethUsd}
              compact
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-highlight/40 bg-highlight/15 px-3 py-1.5 text-xs">
              <span className="font-semibold text-text">Floor reserve</span>
              <span className="font-mono font-medium tabular-nums text-text">
                {formatBpsPercent(token.floorRatioBps)} of price ·{' '}
                {vaultUsd
                  ? `${vaultUsd} (${formatEth(token.vaultEth)} ETH)`
                  : `${formatEth(token.vaultEth)} ETH`}{' '}
                vault
              </span>
            </div>
          )}
        </div>
        <span className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-md bg-primary px-3 text-xs font-bold text-on-primary transition-opacity group-hover:opacity-90">
          <span>Trade</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </a>
  );
}

export function TokenRow({ token, href, locale = 'en', ethUsd }: TokenCardProps) {
  const positive = token.priceChange24hBps >= 0;
  const priceUsd = formatTinyPriceUsd(token.lastPriceWei, ethUsd);
  return (
    <a
      href={href}
      className="fog-card-interactive flex min-h-[68px] items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3.5 hover:border-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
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

      <div className="flex shrink-0 items-center gap-3">
        <div className="hidden sm:block">
          <MiniSparkline
            symbol={token.symbol}
            changeBps={token.priceChange24hBps}
            width={64}
            height={24}
          />
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="font-mono text-sm font-semibold tabular-nums text-text">
            {priceUsd ?? `${formatTinyPriceEth(token.lastPriceWei)} ETH`}
          </span>
          {priceUsd ? (
            <span className="font-mono text-[10px] tabular-nums text-muted">
              {formatTinyPriceEth(token.lastPriceWei)} ETH
            </span>
          ) : null}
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
      </div>
    </a>
  );
}
