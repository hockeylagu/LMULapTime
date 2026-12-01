import React from 'react';
import { Flag } from 'lucide-react';
import { PageHeader } from '../common/layout/PageHeader.js';
import { VehicleClassPills } from '../common/VehicleClassPills.js';
import { SortDropdown } from '../common/dropdown/SortDropdown.js';
import { TRACK_SORT_OPTIONS } from './tracksSortOptions.js';
import type { TracksSortOption } from './tracksSortOptions.js';

interface TrackSummariesHeaderProps {
  benchmarkSortAvailable: boolean;
  sortBy: TracksSortOption;
  onSortByChange: (sort: TracksSortOption) => void;
  selectedCarClass: string;
  onSelectCarClass: (carClass: string) => void;
}

export const TrackSummariesHeader: React.FC<TrackSummariesHeaderProps> = ({
  benchmarkSortAvailable,
  sortBy,
  onSortByChange,
  selectedCarClass,
  onSelectCarClass,
}) => (
  <PageHeader
    icon={Flag}
    title="Tracks"
    subtitle="Personal bests and benchmark pace"
    actions={(
      <>
        <SortDropdown
          value={sortBy}
          onChange={onSortByChange}
          options={TRACK_SORT_OPTIONS.map(option => ({ ...option, disabled: option.value === 'pace-asc' && !benchmarkSortAvailable }))}
        />
        <VehicleClassPills
          selectedClass={selectedCarClass}
          onSelectClass={onSelectCarClass}
          className="shrink-0 text-xs"
        />
      </>
    )}
  />
);
