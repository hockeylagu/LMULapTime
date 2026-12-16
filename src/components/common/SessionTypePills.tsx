import React from 'react';
import { getSessionTypeStyle } from './sessionTypeStyles.js';
import { CHIP_IDLE, FILTER_CHIP, SEGMENT_NARROWED, SEGMENT_RESTING, segmentWellClass, type SegmentWellSize } from './controls/segmentStyles.js';

export const SESSION_TYPE_OPTIONS = ['All', 'Practice', 'Qualifying', 'Race'] as const;

export interface SessionTypePillsProps {
  selectedType: string;
  onSelectType: (type: string) => void;
  options?: readonly string[];
  className?: string;
  size?: SegmentWellSize;
}

/** The session type filter: "All" rests neutral, a type shows in its own hue. */
export const SessionTypePills: React.FC<SessionTypePillsProps> = ({
  selectedType,
  onSelectType,
  options = SESSION_TYPE_OPTIONS,
  className = '',
  size = 'row',
}) => (
  <div role="group" aria-label="Filter by session type" className={`${segmentWellClass(size)} ${className}`}>
    {options.map((type) => {
      const isSelected = selectedType === type;
      const style = getSessionTypeStyle(type);
      return (
        <button
          key={type}
          type="button"
          onClick={() => onSelectType(type)}
          aria-label={type}
          aria-pressed={isSelected}
          title={type}
          className={`${FILTER_CHIP} ${
            !isSelected ? CHIP_IDLE : type === 'All' ? SEGMENT_RESTING : style ? style.chip : SEGMENT_NARROWED
          }`}
        >
          {style && !isSelected && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} aria-hidden="true" />}
          {type === 'All' ? 'ALL' : type}
        </button>
      );
    })}
  </div>
);
