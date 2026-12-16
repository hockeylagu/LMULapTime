import type { LucideIcon } from 'lucide-react';
import { segmentWellClass, viewSegmentClass, type SegmentWellSize } from './segmentStyles.js';

export interface SegmentOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: LucideIcon;
  /** Names an icon-only segment. */
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  /** The group's name for screen readers. */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: SegmentWellSize;
  className?: string;
}

/** A view switch (DESIGN.md, Segmented controls): one choice of a few, in the shared well. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, size = 'row', className = '' }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className={`${segmentWellClass(size)} ${className}`}>
      {options.map(({ value: option, label: text, icon: Icon, ariaLabel, title, disabled }) => {
        const pressed = option === value;
        return (
          <button key={option} type="button" aria-pressed={pressed} aria-label={ariaLabel} title={title} disabled={disabled}
            onClick={() => onChange(option)} className={`${viewSegmentClass(pressed)} ${Icon && !text ? 'w-6 px-0' : ''}`}>
            {Icon && <Icon className={`w-3.5 h-3.5 shrink-0 ${pressed && text ? 'text-lmu-text-soft' : ''}`} aria-hidden="true" />}
            {text}
          </button>
        );
      })}
    </div>
  );
}
