import React from 'react';
import { CloudRain, UserRound } from 'lucide-react';
import { PaceCategory } from '../../../shared/types/index.js';
import { formatPacePercentage } from '../../../shared/domain/paceCategory.js';
import { getPaceCategoryStyle } from '../../utils/paceCategoryStyles.js';

/** A lap's benchmark rating, or `wet` when it was run in the wet and has no dry rating. */
export interface PaceBadgeValue {
  category?: PaceCategory | null;
  percentage?: number | null;
  wet?: boolean;
}

export interface PaceBadgeProps extends PaceBadgeValue {
  showPercentage?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  /** Replaces the badge's own hover text (its category and percentage). */
  title?: string;
  /** The lap's session was driven by a guest: a guest icon follows the badge, which also shows without a rating. */
  guest?: boolean;
}

export const GUEST_MARK_TITLE = 'Driven by a guest: not counted in your stats';

/** The guest icon of a session marked as driven by a guest, with its own hover text. */
export const GuestMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex shrink-0 items-center text-lmu-warn ${className}`} title={GUEST_MARK_TITLE}
    role="img" aria-label="Guest session">
    <UserRound className="w-3 h-3" aria-hidden="true" />
  </span>
);

/** The badge's own hover text: its category, and its percentage when it has one. */
export const paceBadgeTitle = (category: PaceCategory, percentage?: number | null): string =>
  `Benchmark Pace: ${getPaceCategoryStyle(category).label}${percentage != null ? ` (${formatPacePercentage(percentage)})` : ''}`;

/**
 * The benchmark pace of a lap, flat and the same everywhere: the band's color as a dot, its name in that
 * color, the percentage as a muted readout. No box, so it reads the same in tables, cards and headers.
 * A wet lap reads "Wet" in the rain hue instead: the benchmark targets are dry laps.
 */
export const PaceBadge: React.FC<PaceBadgeProps> = ({
  category,
  percentage,
  showPercentage = false,
  size = 'sm',
  className = '',
  wet = false,
  title,
  guest = false,
}) => {
  const sizeClasses = {
    xs: 'text-[11px] gap-1.5',
    sm: 'text-xs gap-1.5',
    md: 'text-sm gap-2',
  }[size];

  if (wet) {
    return (
      <span
        className={`inline-flex shrink-0 items-center whitespace-nowrap leading-none font-bold text-lmu-azure ${sizeClasses} ${className}`}
        title={title ?? 'Run in the wet: not rated, the benchmark targets are dry laps'}
      >
        <CloudRain className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span className="tracking-[0.02em]">Wet</span>
        {guest && <GuestMark />}
      </span>
    );
  }

  if (!category) return guest ? <GuestMark className={className} /> : null;

  const style = getPaceCategoryStyle(category);

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap leading-none font-bold ${style.textClass} ${sizeClasses} ${className}`}
      title={title ?? paceBadgeTitle(category, percentage)}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />
      <span className="tracking-[0.02em]">{style.label}</span>
      {showPercentage && percentage != null && (
        <span className="font-mono text-lmu-muted">{formatPacePercentage(percentage)}</span>
      )}
      {guest && <GuestMark />}
    </span>
  );
};
