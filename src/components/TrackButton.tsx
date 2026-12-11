import { StarIcon } from './icons.tsx';

/** Big "Track" toggle for the detail page. */
export function TrackButton({ tracked, onToggle, disabled }: { tracked: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={tracked}
      className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 font-semibold transition-colors disabled:opacity-60 ${
        tracked
          ? 'border border-amber-300/40 bg-amber-300/10 text-amber-200 hover:bg-amber-300/15'
          : 'bg-accent text-white shadow-glow hover:bg-accent/90'
      }`}
    >
      <StarIcon filled={tracked} width={18} height={18} />
      {tracked ? 'Tracking' : 'Track'}
    </button>
  );
}

/** Small round star for cards and rows. Stops the click from following the card link. */
export function StarToggle({
  tracked,
  onToggle,
  className = '',
  label,
}: {
  tracked: boolean;
  onToggle: () => void;
  className?: string;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={tracked}
      aria-label={tracked ? `Stop tracking ${label}` : `Track ${label}`}
      title={tracked ? 'Tracking' : 'Track'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={`grid size-8 place-items-center rounded-full backdrop-blur-md transition-colors ${
        tracked ? 'bg-amber-300/90 text-void' : 'bg-void/60 text-ink/80 hover:bg-void/80 hover:text-amber-200'
      } ${className}`}
    >
      <StarIcon filled={tracked} width={16} height={16} />
    </button>
  );
}
