import type { LucideIcon } from 'lucide-react';
import { FOCUS_RING } from '../buttonStyles.js';

export type IconButtonSize = 'sm' | 'md' | 'lg';

const SIZE: Record<IconButtonSize, { box: string; icon: string }> = {
  sm: { box: 'w-6 h-6 rounded', icon: 'w-3.5 h-3.5' },
  md: { box: 'w-7 h-7 rounded-lg', icon: 'w-4 h-4' },
  lg: { box: 'w-8 h-8 rounded-lg', icon: 'w-5 h-5' },
};

export interface IconButtonProps {
  icon: LucideIcon;
  /** The button's name for screen readers. */
  label: string;
  onClick: () => void;
  /** The hover; the label when not given. */
  title?: string;
  /** `sm` in a row or a compact readout, `md` in a panel heading, `lg` in a dialog heading. */
  size?: IconButtonSize;
  disabled?: boolean;
  /** Placement only (`absolute top-1 right-1`, `ml-auto`). */
  className?: string;
}

/**
 * Every icon-only action that closes, dismisses or removes (DESIGN.md, Buttons): a square muted glyph that turns white
 * on a raised fill on hover.
 */
export const IconButton: React.FC<IconButtonProps> = ({ icon: Icon, label, onClick, title, size = 'md', disabled, className = '' }) => (
  <button type="button" onClick={onClick} aria-label={label} title={title ?? label} disabled={disabled}
    className={`${SIZE[size].box} inline-flex items-center justify-center shrink-0 text-lmu-muted hover:text-lmu-text hover:bg-lmu-raised transition-colors cursor-pointer disabled:text-lmu-faint disabled:hover:bg-transparent disabled:cursor-not-allowed ${FOCUS_RING} ${className}`}>
    <Icon className={SIZE[size].icon} aria-hidden="true" />
  </button>
);
