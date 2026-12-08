import { UserCheck } from 'lucide-react';
import type { SeedTier } from '@funongiwa/sdk/math';
import { formatBpsPercent, formatTokenCompact, shortAddress } from '../format.js';
import { Card } from './Card.js';
import { SeedBadge } from './SeedBadge.js';
import { Stat } from './Stat.js';

export interface CreatorPanelProps {
  creatorAddress: string;
  displayName?: string | null;
  seedTier: SeedTier;
  vestingTotalWei: string;
  vestingReleasedWei: string;
  holdingsWei: string;
  retentionBps: number;
  creatorFeeShareBps: number;
}

export function CreatorPanel({
  creatorAddress,
  displayName,
  seedTier,
  vestingTotalWei,
  vestingReleasedWei,
  holdingsWei,
  retentionBps,
  creatorFeeShareBps,
}: CreatorPanelProps) {
  const totalV = BigInt(vestingTotalWei);
  const relV = BigInt(vestingReleasedWei);
  const remainingV = totalV > relV ? totalV - relV : 0n;
  const releasedPct = totalV > 0n ? Number((relV * 100n) / totalV) : 0;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary/20 text-text">
            <UserCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-display text-base font-extrabold text-text">Creator</h3>
            <p className="font-mono text-xs text-muted">
              {displayName ? `${displayName} · ` : ''}
              {shortAddress(creatorAddress)}
            </p>
          </div>
        </div>
        <SeedBadge tier={seedTier} />
      </div>

      {totalV > 0n ? (
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="text-muted">Linear vesting unlocked</span>
            <span className="font-mono font-semibold tabular-nums text-text">{releasedPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-pill bg-surface-2">
            <div
              className="h-full rounded-pill bg-primary"
              style={{ width: `${Math.min(100, releasedPct)}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-md border border-border/60 bg-surface-2 p-2.5">
          <Stat label="Retention (30d)" value={formatBpsPercent(retentionBps)} />
        </div>
        <div className="rounded-md border border-border/60 bg-surface-2 p-2.5">
          <Stat label="Creator fee tier" value={formatBpsPercent(creatorFeeShareBps)} />
        </div>
        <div className="rounded-md border border-border/60 bg-surface-2 p-2.5">
          <Stat label="Vesting remaining" value={formatTokenCompact(remainingV)} />
        </div>
        <div className="rounded-md border border-border/60 bg-surface-2 p-2.5">
          <Stat label="Creator holdings" value={formatTokenCompact(holdingsWei)} />
        </div>
      </div>
    </Card>
  );
}
