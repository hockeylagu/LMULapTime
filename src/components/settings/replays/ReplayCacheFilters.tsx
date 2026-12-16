import React from 'react';
import { CHIP_IDLE, FILTER_CHIP, SEGMENT_NARROWED, SEGMENT_RESTING, segmentWellClass } from '../../common/controls/segmentStyles.js';
import { REPLAY_SHOW_HINTS, REPLAY_SHOW_OPTIONS, ReplayCounts, ReplayShow } from './replayModel.js';
import { SearchField } from '../../common/controls/SearchField.js';

export interface ReplayCacheFiltersProps {
  text: string;
  onTextChange: (text: string) => void;
  show: ReplayShow;
  onShowChange: (show: ReplayShow) => void;
  counts: ReplayCounts | null;
  /** "12 of 350 replays" while the list is narrowed, empty otherwise. */
  resultText: string;
}

function countFor(show: ReplayShow, counts: ReplayCounts | null): number | null {
  if (!counts) return null;
  switch (show) {
    case 'disk': return counts.onDisk;
    case 'archived': return counts.archived;
    case 'all': return counts.total;
  }
}

/** The name filter and the All / On disk / Archived segments, with a count on each. */
export const ReplayCacheFilters: React.FC<ReplayCacheFiltersProps> = ({ text, onTextChange, show, onShowChange, counts, resultText }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div className="flex flex-wrap items-center gap-3">
      <SearchField value={text} onChange={onTextChange} placeholder="Filter by replay name" label="Filter replays by name" className="w-72" />

      <div
        role="group"
        aria-label="Show replays"
        className={segmentWellClass('row')}
      >
        {REPLAY_SHOW_OPTIONS.map((option) => {
          const selected = show === option.value;
          const count = countFor(option.value, counts);
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onShowChange(option.value)}
              aria-pressed={selected}
              title={REPLAY_SHOW_HINTS[option.value]}
              aria-description={REPLAY_SHOW_HINTS[option.value]}
              className={`${FILTER_CHIP} ${
                !selected
                  ? CHIP_IDLE
                  : option.value === 'all'
                  ? SEGMENT_RESTING
                  : SEGMENT_NARROWED
              }`}
            >
              {option.label}
              {count !== null && <span className="tabular-nums">{count}</span>}
            </button>
          );
        })}
      </div>
    </div>
    <span aria-live="polite" className="text-[11px] text-lmu-muted font-mono">{resultText}</span>
  </div>
);
