import type { ReactNode } from 'react';

export interface StatProps {
  label: string;
  value: ReactNode;
  subtext?: ReactNode;
  className?: string;
}

export function Stat({ label, value, subtext, className = '' }: StatProps) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <span className="text-xs font-medium text-muted">{label}</span>
      <span className="whitespace-nowrap font-mono text-lg font-medium leading-tight tabular-nums text-text md:text-xl">
        {value}
      </span>
      {subtext ? <span className="text-xs text-muted">{subtext}</span> : null}
    </div>
  );
}
