import type { Holder } from '@funongiwa/sdk/types';
import { formatBpsPercent, formatTokenCompact, formatWeiAsUsd, shortAddress } from '../format.js';

export interface HoldersBarProps {
  holders: readonly Holder[];
  lastPriceWei?: string;
  ethUsd?: number | null;
}

const LABEL_COLOR: Record<string, string> = {
  pool: 'bg-primary/60',
  vault: 'bg-highlight/70',
  vesting: 'bg-muted/40',
  curve: 'bg-border',
  creator: 'bg-accent/60',
  health: 'bg-muted/30',
};

const WAD = 1_000_000_000_000_000_000n;

export function HoldersBar({ holders, lastPriceWei, ethUsd }: HoldersBarProps) {
  const top = holders.slice(0, 10);
  const priceWei = lastPriceWei ? BigInt(lastPriceWei) : 0n;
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
        {top.map((h) => {
          const valWei = priceWei > 0n ? (BigInt(h.balance) * priceWei) / WAD : 0n;
          const valUsd = valWei > 0n ? formatWeiAsUsd(valWei, ethUsd, { compact: true }) : null;
          return (
            <div
              key={h.address}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-mono text-text">{shortAddress(h.address)}</span>
                {h.label ? (
                  <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium capitalize text-muted">
                    {h.label}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums">
                <span className="text-muted">{formatTokenCompact(h.balance)}</span>
                {valUsd ? <span className="hidden text-muted sm:inline">{valUsd}</span> : null}
                <span className="font-medium text-text">{formatBpsPercent(h.shareBps)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
