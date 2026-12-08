import type { ReactNode } from 'react';
import { Logo } from '../Logo.js';

export interface EmptyStateProps {
  message: string;
  action?: ReactNode;
}

export function EmptyState({ message, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-border bg-surface px-6 py-12 text-center">
      <Logo size={44} />
      <p className="max-w-md text-sm text-muted">{message}</p>
      {action ? <div>{action}</div> : null}
    </div>
  );
}
