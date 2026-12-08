'use client';

import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'pending';
  message: string;
  txUrl?: string;
}

export interface ToastListProps {
  toasts: readonly ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastList({ toasts, onDismiss }: ToastListProps) {
  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 z-toast flex flex-col gap-2 sm:bottom-auto sm:left-auto sm:right-4 sm:top-4 sm:w-96"
    >
      {toasts.map((t) => (
        <SingleToast key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function SingleToast({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: string) => void }) {
  useEffect(() => {
    if (toast.kind === 'error') return;
    const timer = setTimeout(() => onDismiss(toast.id), 5000);
    return () => clearTimeout(timer);
  }, [toast.id, toast.kind, onDismiss]);

  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-lg border border-border bg-surface p-3.5 [box-shadow:var(--shadow-overlay)]"
    >
      {toast.kind === 'success' ? (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success-text" aria-hidden="true" />
      ) : toast.kind === 'error' ? (
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger-text" aria-hidden="true" />
      ) : (
        <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-text" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1 text-sm text-text">
        <p>{toast.message}</p>
        {toast.txUrl ? (
          <a
            href={toast.txUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-muted underline hover:text-text"
          >
            <span>View transaction</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-text"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
