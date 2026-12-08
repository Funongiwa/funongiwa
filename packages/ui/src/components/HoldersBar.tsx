import type { Holder } from '@funongiwa/sdk/types';
import { formatBpsPercent, formatTokenCompact, shortAddress } from '../format.js';

export interface HoldersBarProps {
  holders: readonly Holder[];
}

const LABEL_COLOR: Record<string, string> = {
  pool: 'bg-primary/60',
  vault: 'bg-highlight/70',
  vesting: 'bg-muted/40',
  curve: 'bg-border',
  creator: 'bg-accent/60',
  health: 'bg-muted/30',
};

export function HoldersBar({ holders }: HoldersBarProps) {
  const top = holders.slice(0, 10);
  return (
    <div className="flex flex-col gap-3">
      <div
        className="flex h-3 w-full overflow-hidden rounded-pill bg-surface-2"
        role="img"
        aria-label="Top holders distribution bar"
      >
        {top.map((h) => (
          <div
            key={h.address}
            style={{ width: `${Math.max(1, h.shareBps / 100)}%` }}
            title={`${h.label ?? shortAddress(h.address)}: ${formatBpsPercent(h.shareBps)}`}
            className={h.label ? (LABEL_COLOR[h.label] ?? 'bg-muted/50') : 'bg-text/70'}
          />
        ))}
      </div>

      <div className="divide-y divide-border rounded-md border border-border bg-surface">
        {top.map((h) => (
          <div
            key={h.address}
            className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-text">{shortAddress(h.address)}</span>
              {h.label ? (
                <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium capitalize text-muted">
                  {h.label}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="text-muted">{formatTokenCompact(h.balance)}</span>
              <span className="font-medium text-text">{formatBpsPercent(h.shareBps)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
