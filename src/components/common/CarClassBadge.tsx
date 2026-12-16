import React from 'react';
import { FOCUS_RING } from './buttonStyles.js';
import { carClassTone } from './carClassTone.js';

export type CarClassBadgeType = 'HY' | 'LMP2' | 'LMP3' | 'GT3' | 'GTE' | 'IC' | 'OTHER';

export interface CarClassBadgeConfig {
  badgeType: CarClassBadgeType;
  label: string;
  borderClass: string;
  textClass: string;
  bgClass: string;
  /** Unselected filter look: the class hue at low chroma (still 4.5:1), full color back on hover */
  fadedClass: string;
  hasOrangeCorner: boolean;
  title: string;
}

/** Each known class's badge: its game label and its name; `elms` marks the classes the ELMS runs too. */
const BADGES: Record<string, { badgeType: CarClassBadgeType; label: string; title: string; elms: boolean }> = {
  Hyper: { badgeType: 'HY', label: 'HY', title: 'Hypercar (HY)', elms: false },
  LMP2: { badgeType: 'LMP2', label: 'LMP2', title: 'LMP2', elms: true },
  LMP2_ELMS: { badgeType: 'LMP2', label: 'LMP2', title: 'LMP2', elms: true },
  LMP3: { badgeType: 'LMP3', label: 'LMP3', title: 'LMP3', elms: false },
  GT3: { badgeType: 'GT3', label: 'GT3', title: 'GT3', elms: true },
  GTE: { badgeType: 'GTE', label: 'GTE', title: 'GTE', elms: false },
  // Garage 56, labelled IC as in the game.
  Innovative: { badgeType: 'IC', label: 'IC', title: 'Innovative', elms: false },
};

export function getCarClassBadgeConfig(
  carClass?: string | null,
  category?: string | null,
  isElmsOverride?: boolean,
  hasOrangeCornerOverride?: boolean
): CarClassBadgeConfig | null {
  if (!carClass) return null;

  const isElms = isElmsOverride ?? (carClass === 'LMP2_ELMS' || /elms/i.test(category ?? ''));

  const badge = Object.hasOwn(BADGES, carClass) ? BADGES[carClass] : null;
  if (!badge) {
    // A custom or unknown class: its own name, neutral.
    return {
      badgeType: 'OTHER', label: carClass.toUpperCase().slice(0, 5), borderClass: 'border-lmu-rule', textClass: 'text-lmu-text-soft',
      bgClass: 'bg-lmu-card/60', fadedClass: carClassTone(carClass).faded, hasOrangeCorner: false, title: carClass,
    };
  }
  const tone = carClassTone(carClass);
  // LMP2 and GT3 run in the WEC (plain) and the ELMS (an orange corner).
  const hasOrangeCorner = badge.elms ? hasOrangeCornerOverride ?? isElms : false;
  return {
    badgeType: badge.badgeType, label: badge.label, borderClass: tone.border, textClass: tone.text, bgClass: tone.bg, fadedClass: tone.faded,
    hasOrangeCorner, title: badge.elms ? `${badge.label} (${hasOrangeCorner ? 'ELMS' : 'WEC'})` : badge.title,
  };
}

export interface CarClassBadgeProps {
  carClass?: string | null;
  carType?: string | null;
  category?: string | null;
  isElms?: boolean;
  hasOrangeCorner?: boolean;
  size?: 'xs' | 'sm' | 'md';
  ariaHidden?: boolean;
  'aria-hidden'?: boolean | 'true' | 'false';
  ariaLabel?: string;
  'aria-label'?: string;
  className?: string;
  title?: string;
  selected?: boolean;
  selectable?: boolean;
  onClick?: () => void;
}

export const CarClassBadge: React.FC<CarClassBadgeProps> = ({
  carClass,
  category,
  isElms,
  hasOrangeCorner,
  size = 'sm',
  ariaHidden,
  'aria-hidden': ariaHiddenProp,
  ariaLabel,
  'aria-label': ariaLabelProp,
  className = '',
  title,
  selected,
  selectable,
  onClick,
}) => {
  const config = getCarClassBadgeConfig(carClass, category, isElms, hasOrangeCorner);
  if (!config) return null;

  const isHidden = ariaHidden || ariaHiddenProp === true || ariaHiddenProp === 'true';
  const isButton = typeof onClick === 'function' || selectable;
  const effectiveAriaLabel = ariaLabel || ariaLabelProp || title || config.title;

  const sizeClasses = isButton
    ? size === 'xs'
      ? config.hasOrangeCorner
        ? 'h-[20px] text-[11px] pl-2.5 pr-3.5'
        : 'h-[20px] text-[11px] px-2.5'
      : size === 'md'
      ? config.hasOrangeCorner
        ? 'h-[28px] text-xs pl-4 pr-5'
        : 'h-[28px] text-xs px-4'
      : config.hasOrangeCorner
      ? 'h-[24px] text-xs pl-3 pr-4'
      : 'h-[24px] text-xs px-3.5'
    : size === 'xs'
    ? config.hasOrangeCorner
      ? 'text-[10px] pl-2 pr-3 py-0.5'
      : 'text-[10px] px-2 py-0.5'
    : size === 'md'
    ? config.hasOrangeCorner
      ? 'text-xs pl-3 pr-4 py-1'
      : 'text-xs px-3 py-1'
    : config.hasOrangeCorner
    ? 'text-[11px] pl-2.5 pr-3.5 py-0.5'
    : 'text-[11px] px-2.5 py-0.5';

  const isFaded = isButton && selected === false;
  const colorClasses = isFaded ? config.fadedClass : `${config.borderClass} ${config.textClass} ${config.bgClass}`;
  const interactiveClasses = isButton
    ? `cursor-pointer ${FOCUS_RING} transition-colors ${
        selected === true ? 'brightness-110 opacity-100 z-10' : selected === false ? '' : 'hover:brightness-110'
      }`
    : '';

  const badgeContent = (
    <>
      <span className="relative z-0 tracking-wider">{config.label}</span>
      {config.hasOrangeCorner && (
        <svg
          data-testid="badge-orange-corner"
          className="absolute top-0 right-0 w-2.5 h-2.5 pointer-events-none z-10"
          viewBox="0 0 10 10"
          aria-hidden="true"
        >
          <polygon points="0,0 10,0 10,10" className={isFaded ? 'fill-lmu-warn-faded' : 'fill-lmu-warn-strong'} />
        </svg>
      )}
    </>
  );

  const sharedClasses = `relative inline-flex items-center justify-center font-mono font-bold uppercase rounded-[5px] border overflow-hidden select-none shrink-0 leading-none box-border ${colorClasses} ${sizeClasses} ${interactiveClasses} ${className}`;

  if (isButton) {
    return (
      <button
        type="button"
        data-testid="car-class-badge"
        onClick={onClick}
        aria-label={effectiveAriaLabel}
        aria-pressed={selected}
        title={title || config.title}
        className={`${sharedClasses} ${FOCUS_RING}`}
      >
        {badgeContent}
      </button>
    );
  }

  return (
    <span
      data-testid="car-class-badge"
      aria-hidden={isHidden ? 'true' : undefined}
      className={sharedClasses}
      title={title || config.title}
    >
      {badgeContent}
    </span>
  );
};

