import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  ExternalLink,
  Flame,
  Sparkles,
  Vault,
} from 'lucide-react';
import type { ActivityItem } from '@funongiwa/sdk/types';
import {
  formatBpsPercent,
  formatEth,
  formatRelativeTime,
  formatTokenCompact,
  formatWeiAsUsd,
  shortAddress,
} from '../format.js';

export interface ActivityFeedProps {
  items: readonly ActivityItem[];
  explorerBaseUrl: string;
  locale?: 'en' | 'ko';
  ethUsd?: number | null;
}

function formatHoldingShare(bps: number): string {
  if (bps <= 0) return '0%';
  if (bps < 1) return '<0.01%';
  if (bps < 100) return formatBpsPercent(bps, 2);
  return formatBpsPercent(bps, 1);
}

function ActivityBadge({ type }: { type: ActivityItem['type'] }) {
  switch (type) {
    case 'buy':
      return (
        <span className="inline-flex items-center gap-1 rounded-pill border border-primary/40 bg-primary/20 px-2 py-0.5 text-[11px] font-semibold text-text">
          <ArrowUpRight className="h-3 w-3 text-success-text" aria-hidden="true" />
          Buy
        </span>
      );
    case 'sell':
      return (
        <span className="inline-flex items-center gap-1 rounded-pill border border-danger/30 bg-danger/15 px-2 py-0.5 text-[11px] font-semibold text-danger-text">
          <ArrowDownLeft className="h-3 w-3" aria-hidden="true" />
          Sell
        </span>
      );
    case 'redeem':
      return (
        <span className="inline-flex items-center gap-1 rounded-pill border border-highlight/50 bg-highlight/20 px-2 py-0.5 text-[11px] font-semibold text-text">
          <Vault className="h-3 w-3" aria-hidden="true" />
          Redeem
        </span>
      );
    case 'buyback':
      return (
        <span className="inline-flex items-center gap-1 rounded-pill border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-text">
          <Flame className="h-3 w-3 text-danger-text" aria-hidden="true" />
          Buyback
        </span>
      );
    case 'graduation':
      return (
        <span className="inline-flex items-center gap-1 rounded-pill bg-highlight px-2 py-0.5 text-[11px] font-semibold text-on-highlight">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          Graduated
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-pill border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
          <Activity className="h-3 w-3" aria-hidden="true" />
          {type.replace('_', ' ')}
        </span>
      );
  }
}

export function ActivityFeed({ items, explorerBaseUrl, locale = 'en', ethUsd }: ActivityFeedProps) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-sm text-muted">No activity recorded yet.</p>;
  }

  return (
    <ul className="divide-y divide-border rounded-md border border-border bg-surface">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex min-h-[52px] items-center justify-between gap-3 px-3 py-2 text-xs transition-colors hover:bg-surface-2/60"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <ActivityBadge type={item.type} />
            <div className="min-w-0">
              <p className="truncate font-mono font-medium tabular-nums text-text">
                {item.ethAmount ? `${formatEth(item.ethAmount)} ETH` : ''}
                {item.ethAmount && formatWeiAsUsd(item.ethAmount, ethUsd) ? (
                  <span className="text-muted"> ({formatWeiAsUsd(item.ethAmount, ethUsd)})</span>
                ) : null}
                {item.ethAmount && item.tokenAmount ? ' · ' : ''}
                {item.tokenAmount ? `${formatTokenCompact(item.tokenAmount)} tokens` : ''}
              </p>
              {item.actor ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted">
                  <span>{shortAddress(item.actor)}</span>
                  {item.actorHoldingBps != null ? (
                    <span
                      className="inline-flex items-center rounded-sm bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-text"
                      title={
                        locale === 'ko'
                          ? `현재 총공급량 대비 보유 비율: ${formatHoldingShare(item.actorHoldingBps)}`
                          : `Currently holds ${formatHoldingShare(item.actorHoldingBps)} of total supply`
                      }
                    >
                      {locale === 'ko'
                        ? `보유 ${formatHoldingShare(item.actorHoldingBps)}`
                        : `Holds ${formatHoldingShare(item.actorHoldingBps)}`}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 text-muted">
            <span className="text-[11px]">{formatRelativeTime(item.timestamp, locale)}</span>
            <a
              href={`${explorerBaseUrl.replace(/\/+$/, '')}/tx/${item.txHash}`}
              target="_blank"
              rel="noreferrer noopener"
              aria-label="View transaction on explorer"
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-sm hover:bg-surface-2 hover:text-text sm:h-8 sm:w-8"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}
