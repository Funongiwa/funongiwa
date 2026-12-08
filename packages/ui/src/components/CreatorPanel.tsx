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

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-extrabold text-text">Creator</h3>
          <p className="font-mono text-xs text-muted">
            {displayName ? `${displayName} · ` : ''}
            {shortAddress(creatorAddress)}
          </p>
        </div>
        <SeedBadge tier={seedTier} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Stat label="Retention (30d)" value={formatBpsPercent(retentionBps)} />
        <Stat label="Creator fee tier" value={formatBpsPercent(creatorFeeShareBps)} />
        <Stat label="Vesting remaining" value={formatTokenCompact(remainingV)} />
        <Stat label="Creator holdings" value={formatTokenCompact(holdingsWei)} />
      </div>
    </Card>
  );
}
