import React from 'react';
import { Calendar } from 'lucide-react';
import { Select } from '../../common/dropdown/Select.js';
import { SegmentedControl } from '../../common/controls/SegmentedControl.js';
export type TimeRangeFilter = 'all' | 'last-5' | 'last-10' | 'last-20' | 'week' | 'month' | 'year';

export type ImprovementMetric = 'bestLap' | 'sectors' | 'bestPr' | 'consistency';

export interface ImprovementChartControlsProps {
  activeTrack: string;
  totalSessionsCount: number;
  activeRange: TimeRangeFilter;
  setRange: (range: TimeRangeFilter) => void;
  metric: ImprovementMetric;
  setMetric: (metric: ImprovementMetric) => void;
  personalBestEnabled: boolean;
}

export const ImprovementChartControls: React.FC<ImprovementChartControlsProps> = ({
  activeTrack: _activeTrack,
  totalSessionsCount,
  activeRange,
  setRange,
  metric,
  setMetric,
  personalBestEnabled,
}) => {
  return (
    <>
      {/* Range & Session Count Selector */}
      <Select<TimeRangeFilter>
        aria-label="Progression history"
        value={activeRange}
        onChange={setRange}
        icon={<Calendar aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-lmu-muted" />}
        caption="History:"
        className="shrink-0"
        options={[
          { group: 'Session Count', options: [
            { value: 'all', label: `All Sessions (${totalSessionsCount})` },
            { value: 'last-5', label: 'Last 5 Sessions' },
            { value: 'last-10', label: 'Last 10 Sessions' },
            { value: 'last-20', label: 'Last 20 Sessions' },
          ] },
          { group: 'Date Range', options: [
            { value: 'week', label: 'Last Week (7 Days)' },
            { value: 'month', label: 'Last Month (30 Days)' },
            { value: 'year', label: 'Last Year (365 Days)' },
          ] },
        ]}
      />

      <SegmentedControl label="Chart metric" value={metric} onChange={setMetric} options={[
        { value: 'bestLap', label: 'Lap Pace (Best, Top 3 & Trends)' },
        { value: 'sectors', label: 'Sectors' },
        { value: 'bestPr', label: 'Personal Best Over Time', disabled: !personalBestEnabled,
          title: personalBestEnabled ? undefined : 'Select a specific car class to view personal-best progression' },
        { value: 'consistency', label: 'Consistency Rating (%)' },
      ]} />
    </>
  );
};
