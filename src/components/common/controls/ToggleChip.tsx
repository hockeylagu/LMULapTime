import { FOCUS_RING } from '../buttonStyles.js';

export interface ToggleChipProps {
  pressed: boolean;
  onToggle: (pressed: boolean) => void;
  icon: React.ReactNode;
  label: string;
  ariaLabel?: string;
  /** What a click does now, as the hover. */
  title: string;
  /** How many rows the switch concerns; hidden at zero. */
  count?: number;
}

/**
 * A filter row's on/off switch (DESIGN.md, Segmented controls): a 36px chip of its own, the shared well's fill and
 * hairline while off, `lmu-raised` while on, with an optional count.
 */
export const ToggleChip: React.FC<ToggleChipProps> = ({ pressed, onToggle, icon, label, ariaLabel, title, count = 0 }) => (
  <button type="button" onClick={() => onToggle(!pressed)} aria-label={ariaLabel} aria-pressed={pressed} title={title}
    className={`h-9 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
      pressed ? 'bg-lmu-raised border-lmu-rule text-lmu-text' : 'bg-lmu-bg border-lmu-border text-lmu-muted hover:text-lmu-text'} ${FOCUS_RING}`}>
    {icon}
    <span>{label}</span>
    {count > 0 && (
      <span className={`px-1.5 py-px rounded-full text-[10px] font-mono ${pressed ? 'bg-lmu-bg text-lmu-text-soft' : 'bg-lmu-border text-lmu-muted'}`}>{count}</span>
    )}
  </button>
);
