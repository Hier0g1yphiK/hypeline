import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { CheckIcon } from './icons.tsx';

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  selected: boolean;
  count?: number;
  children: ReactNode;
  showCheck?: boolean;
};

/** Toggleable pill used for genre/platform filters and pickers. */
export function Chip({ selected, count, children, showCheck = false, className = '', ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors
        ${selected
          ? 'border-accent/60 bg-accent/15 text-ink shadow-[0_0_20px_-6px_rgb(139_108_255/0.7)]'
          : 'border-line bg-surface/60 text-ink-muted hover:border-line-strong hover:text-ink'}
        ${className}`}
      {...rest}
    >
      {showCheck && selected && <CheckIcon width={14} height={14} className="text-accent-soft" />}
      {children}
      {count !== undefined && <span className={`tabular-nums text-xs ${selected ? 'text-accent-soft' : 'text-ink-faint'}`}>{count}</span>}
    </button>
  );
}
