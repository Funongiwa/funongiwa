import { ShieldCheck, HelpCircle } from 'lucide-react';
import type { TrustBreakdown, TrustGrade } from '@funongiwa/sdk/types';

export interface TrustBadgeProps {
  grade: TrustGrade;
  score: number | null;
  breakdown?: TrustBreakdown;
  notRatedLabel?: string;
}

const GRADE_BG: Record<Exclude<TrustGrade, null>, string> = {
  A: 'bg-[var(--grade-a)]',
  B: 'bg-[var(--grade-b)]',
  C: 'bg-[var(--grade-c)]',
  D: 'bg-[var(--grade-d)]',
  E: 'bg-[var(--grade-e)]',
};

export function TrustBadge({
  grade,
  score,
  breakdown,
  notRatedLabel = 'Not rated yet',
}: TrustBadgeProps) {
  if (!grade || score === null) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-pill border border-border bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-muted"
        title={notRatedLabel}
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{notRatedLabel}</span>
      </span>
    );
  }

  const tooltip = breakdown
    ? `Trust ${grade} (${score}/100) — Floor ${breakdown.components.floorRatio}/25, Retention ${breakdown.components.retention}/20, Seed ${breakdown.components.seedTier}/15, Conduct ${breakdown.components.creatorConduct}/15, Distribution ${breakdown.components.holderDistribution}/15, Health ${breakdown.components.health}/10`
    : `Trust ${grade} (${score}/100)`;

  return (
    <span
      title={tooltip}
      className={[
        'inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-semibold text-[#0E1424] tabular-nums',
        GRADE_BG[grade],
      ].join(' ')}
    >
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Trust {grade}</span>
      <span className="font-mono">{score}</span>
    </span>
  );
}
