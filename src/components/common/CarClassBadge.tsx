import React from 'react';
import { FOCUS_RING } from './buttonStyles.js';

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

export function getCarClassBadgeConfig(
  carClass?: string | null,
  category?: string | null,
  isElmsOverride?: boolean,
  hasOrangeCornerOverride?: boolean
): CarClassBadgeConfig | null {
  if (!carClass) return null;

  const isElms = isElmsOverride ?? (carClass === 'LMP2_ELMS' || /elms/i.test(category ?? ''));

  // 1. Hypercar (HY) - Red
  if (carClass === 'Hyper') {
    return {
      badgeType: 'HY',
      label: 'HY',
      borderClass: 'border-lmu-loss-strong/90',
      textClass: 'text-lmu-loss',
      bgClass: 'bg-lmu-loss-deep/40',
      fadedClass:
        'border-lmu-loss-strong/30 text-lmu-loss-faded bg-transparent hover:border-lmu-loss-strong/90 hover:text-lmu-loss hover:bg-lmu-loss-deep/40',
      hasOrangeCorner: false,
      title: 'Hypercar (HY)',
    };
  }

  // 2. LMP2 - Blue (WEC: plain blue, ELMS: blue with orange corner)
  if (carClass === 'LMP2' || carClass === 'LMP2_ELMS') {
    const hasCorner = hasOrangeCornerOverride ?? isElms;
    return {
      badgeType: 'LMP2',
      label: 'LMP2',
      borderClass: 'border-lmu-info-strong/90',
      textClass: 'text-lmu-info',
      bgClass: 'bg-lmu-info-deep/40',
      fadedClass:
        'border-lmu-info-strong/30 text-lmu-info-faded bg-transparent hover:border-lmu-info-strong/90 hover:text-lmu-info hover:bg-lmu-info-deep/40',
      hasOrangeCorner: hasCorner,
      title: hasCorner ? 'LMP2 (ELMS)' : 'LMP2 (WEC)',
    };
  }

  // 3. LMP3 - Purple
  if (carClass === 'LMP3') {
    return {
      badgeType: 'LMP3',
      label: 'LMP3',
      borderClass: 'border-lmu-purple-strong/90',
      textClass: 'text-lmu-purple',
      bgClass: 'bg-lmu-purple-deep/40',
      fadedClass:
        'border-lmu-purple-strong/30 text-lmu-purple-faded bg-transparent hover:border-lmu-purple-strong/90 hover:text-lmu-purple hover:bg-lmu-purple-deep/40',
      hasOrangeCorner: false,
      title: 'LMP3',
    };
  }

  // 4. GT3 - Green (WEC: plain green, ELMS / orange corner: green with orange corner)
  if (carClass === 'GT3') {
    const hasCorner = hasOrangeCornerOverride ?? isElms;
    return {
      badgeType: 'GT3',
      label: 'GT3',
      borderClass: 'border-lmu-gain-strong/90',
      textClass: 'text-lmu-gain',
      bgClass: 'bg-lmu-gain-deep/40',
      fadedClass:
        'border-lmu-gain-strong/30 text-lmu-gain-faded bg-transparent hover:border-lmu-gain-strong/90 hover:text-lmu-gain hover:bg-lmu-gain-deep/40',
      hasOrangeCorner: hasCorner,
      title: hasCorner ? 'GT3 (ELMS)' : 'GT3 (WEC)',
    };
  }

  // 5. GTE - Orange
  if (carClass === 'GTE') {
    return {
      badgeType: 'GTE',
      label: 'GTE',
      borderClass: 'border-lmu-warn-strong/90',
      textClass: 'text-lmu-warn',
      bgClass: 'bg-lmu-warn-deep/40',
      fadedClass:
        'border-lmu-warn-strong/30 text-lmu-warn-faded bg-transparent hover:border-lmu-warn-strong/90 hover:text-lmu-warn hover:bg-lmu-warn-deep/40',
      hasOrangeCorner: false,
      title: 'GTE',
    };
  }

  // 6. Innovative (Garage 56) - Gray, labelled IC as in the game
  if (carClass === 'Innovative') {
    return {
      badgeType: 'IC',
      label: 'IC',
      borderClass: 'border-lmu-gray-strong/90',
      textClass: 'text-lmu-gray-soft',
      bgClass: 'bg-lmu-gray-deep/60',
      fadedClass:
        'border-lmu-gray-strong/30 text-lmu-gray-faded bg-transparent hover:border-lmu-gray-strong/90 hover:text-lmu-gray-soft hover:bg-lmu-gray-deep/60',
      hasOrangeCorner: false,
      title: 'Innovative',
    };
  }

  // Fallback for custom or unknown classes
  const fallbackLabel = carClass.toUpperCase().slice(0, 5);
  return {
    badgeType: 'OTHER',
    label: fallbackLabel,
    borderClass: 'border-lmu-rule',
    textClass: 'text-lmu-text-soft',
    bgClass: 'bg-lmu-card/60',
    fadedClass: 'border-lmu-border text-lmu-faint bg-transparent hover:border-lmu-rule hover:text-lmu-text-soft',
    hasOrangeCorner: false,
    title: carClass,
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
    ? `cursor-pointer focus-visible:outline-2 focus-visible:outline-lmu-accent-text focus-visible:outline-offset-2 transition-colors ${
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

