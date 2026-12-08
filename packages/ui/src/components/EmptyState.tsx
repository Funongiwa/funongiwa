import type { ReactNode } from 'react';
import { Logo } from '../Logo.js';

export interface EmptyStateProps {
  title?: string;
  message: string;
  action?: ReactNode;
}

export function EmptyState({ title, message, action }: EmptyStateProps) {
  return (
    <div className="fog-card-surface flex flex-col items-center justify-center gap-3.5 rounded-lg border border-border bg-surface px-6 py-12 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-surface-2">
        <Logo size={34} />
      </div>
      {title ? <h2 className="font-display text-lg font-extrabold text-text">{title}</h2> : null}
      <p className="max-w-md text-sm leading-relaxed text-muted">{message}</p>
      {action ? <div className="mt-1 flex flex-wrap justify-center gap-2.5">{action}</div> : null}
    </div>
  );
}
