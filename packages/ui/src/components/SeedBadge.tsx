import { Layers } from 'lucide-react';
import type { SeedTier } from '@funongiwa/sdk/math';

export interface SeedBadgeProps {
  tier: SeedTier;
}

export function SeedBadge({ tier }: SeedBadgeProps) {
  if (tier === 'starter') {
    return (
      <span className="inline-flex items-center gap-1 rounded-pill border border-border bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-muted">
        <span>Starter seed</span>
      </span>
    );
  }

  const isDeep = tier === 'deep';
  return (
    <span
      className={[
        'inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-semibold text-[#0E1424]',
        isDeep ? 'bg-highlight' : 'bg-primary',
      ].join(' ')}
    >
      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{isDeep ? 'Deep floor' : 'Solid floor'}</span>
    </span>
  );
}
