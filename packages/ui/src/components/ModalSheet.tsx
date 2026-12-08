'use client';

import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface ModalSheetProps {
  open: boolean;
  onClose?: () => void;
  title: string;
  blocking?: boolean;
  zIndexClass?: string;
  children: ReactNode;
}

export function ModalSheet({
  open,
  onClose,
  title,
  blocking = false,
  zIndexClass = 'z-overlay',
  children,
}: ModalSheetProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !blocking && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, blocking, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`fixed inset-0 ${zIndexClass} flex items-end justify-center bg-[#0E1424]/60 p-0 sm:items-center sm:p-4`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !blocking && onClose) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg rounded-t-xl border border-border bg-surface p-5 [box-shadow:var(--shadow-overlay)] sm:rounded-xl">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-extrabold text-text">{title}</h2>
          {!blocking && onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}
