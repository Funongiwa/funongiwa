import { PARAMS } from '@funongiwa/config';
import { formatEth } from '../format.js';

export interface BondingProgressProps {
  ethReserveWei: string | bigint;
  progressBps: number;
  compact?: boolean;
}

export function BondingProgress({
  ethReserveWei,
  progressBps,
  compact = false,
}: BondingProgressProps) {
  const clamped = Math.min(10000, Math.max(0, progressBps));
  const pct = (clamped / 100).toFixed(clamped >= 10000 ? 0 : 1);
  const graduated = clamped >= 10000;
  const targetEth = formatEth(PARAMS.GRAD_RAISE);
  const raisedEth = graduated ? targetEth : formatEth(ethReserveWei);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-muted">Bonding progress</span>
        <span className="font-mono font-medium tabular-nums text-text">
          {pct}% {!compact ? `(${raisedEth} / ${targetEth} ETH)` : ''}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={Math.round(clamped / 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Bonding curve progress"
        className="h-2.5 w-full overflow-hidden rounded-pill bg-surface-2"
      >
        <div
          className={[
            'h-full rounded-pill transition-[width] duration-[var(--motion-state)] ease-[var(--ease-standard)]',
            graduated ? 'bg-highlight' : 'bg-primary',
          ].join(' ')}
          style={{ width: `${clamped / 100}%` }}
        />
      </div>
    </div>
  );
}
