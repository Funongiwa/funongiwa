import { Activity, AlertOctagon, AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { HealthState } from '@funongiwa/sdk/types';

export interface HealthMeterProps {
  state: HealthState;
  daysToNext?: number | null;
  compact?: boolean;
}

const SEGMENTS: Array<{ key: HealthState; label: string; color: string }> = [
  { key: 'Healthy', label: 'Healthy', color: 'bg-success' },
  { key: 'Watch', label: 'Watch', color: 'bg-highlight' },
  { key: 'Warning', label: 'Warning', color: 'bg-warning' },
  { key: 'WindDown', label: 'Wind-down', color: 'bg-danger' },
];

export function HealthIcon({ state }: { state: HealthState }) {
  switch (state) {
    case 'Healthy':
      return <CheckCircle2 className="h-4 w-4 text-success-text" aria-hidden="true" />;
    case 'Watch':
      return <Activity className="h-4 w-4 text-warning-text" aria-hidden="true" />;
    case 'Warning':
      return <AlertTriangle className="h-4 w-4 text-warning-text" aria-hidden="true" />;
    case 'WindDown':
      return <AlertOctagon className="h-4 w-4 text-danger-text" aria-hidden="true" />;
    case 'PreBond':
      return <Clock className="h-4 w-4 text-muted" aria-hidden="true" />;
    default:
      return <XCircle className="h-4 w-4 text-muted" aria-hidden="true" />;
  }
}

export function HealthMeter({ state, daysToNext, compact = false }: HealthMeterProps) {
  const activeIdx = SEGMENTS.findIndex((s) => s.key === state);

  if (compact) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-text">
        <HealthIcon state={state} />
        <span>{state}</span>
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-2" aria-label={`Health status: ${state}`}>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 font-medium text-text">
          <HealthIcon state={state} />
          <span>{state === 'WindDown' ? 'Wind-down' : state}</span>
        </span>
        {daysToNext != null ? (
          <span className="font-mono text-xs text-muted tabular-nums">
            {daysToNext}d to next stage
          </span>
        ) : null}
      </div>
      <div
        className="grid grid-cols-4 gap-1.5"
        role="img"
        aria-label={`Stage ${activeIdx + 1} of 4`}
      >
        {SEGMENTS.map((seg, idx) => {
          const isCurrent = idx === activeIdx;
          return (
            <div key={seg.key} className="flex flex-col gap-1">
              <div
                className={[
                  'h-2 rounded-pill transition-colors duration-[var(--motion-state)]',
                  isCurrent ? seg.color : 'bg-surface-2',
                ].join(' ')}
              />
              <span
                className={`text-[11px] ${isCurrent ? 'font-semibold text-text' : 'text-muted'}`}
              >
                {seg.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
