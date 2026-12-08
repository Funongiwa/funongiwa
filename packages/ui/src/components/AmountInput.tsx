import { AlertCircle } from 'lucide-react';

export interface AmountInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit: string;
  balanceLabel?: string;
  quickChips?: readonly { label: string; value: string }[];
  error?: string | null;
  disabled?: boolean;
  placeholder?: string;
}

export function AmountInput({
  id,
  label,
  value,
  onChange,
  unit,
  balanceLabel,
  quickChips = [],
  error,
  disabled,
  placeholder = '0.0',
}: AmountInputProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium text-text">
          {label}
        </label>
        {balanceLabel ? (
          <span className="font-mono text-xs text-muted tabular-nums">{balanceLabel}</span>
        ) : null}
      </div>

      <div
        className={[
          'flex items-center gap-2 rounded-sm border bg-surface px-3 py-2',
          error ? 'border-danger' : 'border-border focus-within:border-focus',
        ].join(' ')}
      >
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          aria-invalid={Boolean(error) || undefined}
          onChange={(e) => {
            const next = e.target.value.replace(/[^0-9.]/g, '');
            if ((next.match(/\./g) ?? []).length <= 1) {
              onChange(next);
            }
          }}
          className="w-full min-w-0 bg-transparent font-mono text-xl font-medium tabular-nums text-text outline-none placeholder:text-muted/60 disabled:opacity-50"
        />
        <span className="shrink-0 rounded-sm bg-surface-2 px-2.5 py-1 font-mono text-xs font-semibold text-text">
          {unit}
        </span>
      </div>

      {quickChips.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {quickChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={disabled}
              onClick={() => onChange(chip.value)}
              className="min-h-[44px] flex-1 rounded-sm border border-border bg-surface-2 px-2.5 py-1 font-mono text-xs font-medium text-text transition-colors hover:border-text/30 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 sm:min-h-[36px] sm:flex-none"
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-danger-text"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
