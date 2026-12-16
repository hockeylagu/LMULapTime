import React from 'react';
import { SessionTypePills } from '../common/SessionTypePills.js';
import { SessionFilterToggles } from '../session-list/SessionFilterToggles.js';
import { SortDropdown } from '../common/dropdown/SortDropdown.js';
import { SessionFilterRows } from '../session-list/SessionFilterParts.js';
import { SearchField } from '../common/controls/SearchField.js';
import { TRACK_DETAIL_SORT_OPTIONS } from './trackDetailSortOptions.js';
import type { TrackDetailSortOption } from './trackDetailSortOptions.js';

export interface TrackSessionsToolbarProps {
  filterType: string;
  setFilterType: (type: string) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  hideEmpty: boolean;
  setHideEmpty: (hide: boolean) => void;
  emptyCount: number;
  hasReplay: boolean;
  setHasReplay: (hasReplay: boolean) => void;
  replayCount: number;
  sortBy: TrackDetailSortOption;
  setSortBy: (sort: TrackDetailSortOption) => void;
  viewToggle?: React.ReactNode;
  onClearFilters?: () => void;
}

export const TrackSessionsToolbar: React.FC<TrackSessionsToolbarProps> = ({
  filterType,
  setFilterType,
  searchQuery,
  setSearchQuery,
  hideEmpty,
  setHideEmpty,
  emptyCount,
  hasReplay,
  setHasReplay,
  replayCount,
  sortBy,
  setSortBy,
  viewToggle,
  onClearFilters,
}) => {
  return (
    <SessionFilterRows
      className="pb-4 mb-4 border-b border-lmu-border/50"
      onClear={onClearFilters}
      find={<SearchField value={searchQuery} onChange={setSearchQuery} placeholder="Search car, file, driver..." label="Search sessions" className="flex-1 min-w-[240px]" />}
      order={
        <>
          <SortDropdown value={sortBy} onChange={setSortBy} options={TRACK_DETAIL_SORT_OPTIONS} />
          {viewToggle}
        </>
      }
      narrow={
        <>
          <SessionTypePills selectedType={filterType} onSelectType={setFilterType} />
          <SessionFilterToggles hideEmpty={hideEmpty} setHideEmpty={setHideEmpty} emptyCount={emptyCount}
            hasReplay={hasReplay} setHasReplay={setHasReplay} replayCount={replayCount} />
        </>
      }
    />
  );
};
