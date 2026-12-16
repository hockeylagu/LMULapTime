import React from 'react';
import { LayoutGrid, Table as TableIcon } from 'lucide-react';
import { SegmentedControl } from '../common/controls/SegmentedControl.js';

export interface SessionListHeaderProps {
  headerTitle?: React.ReactNode;
  headerSubtitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  viewMode: 'grid' | 'table';
  onViewModeChange: (mode: 'grid' | 'table') => void;
}

export interface SessionViewModeToggleProps {
  viewMode: 'grid' | 'table';
  onViewModeChange: (mode: 'grid' | 'table') => void;
}

const VIEW_MODES = [
  { value: 'grid', label: null, icon: LayoutGrid, ariaLabel: 'Cards view', title: 'Cards view' },
  { value: 'table', label: null, icon: TableIcon, ariaLabel: 'Table view', title: 'Table view' },
] as const;

export const SessionViewModeToggle: React.FC<SessionViewModeToggleProps> = ({ viewMode, onViewModeChange }) => (
  <SegmentedControl label="Session view" options={VIEW_MODES} value={viewMode} onChange={onViewModeChange} />
);

export const SessionListHeader: React.FC<SessionListHeaderProps> = ({
  headerTitle,
  headerSubtitle,
  headerActions,
  viewMode,
  onViewModeChange,
}) => {
  const hasHeaderContent = Boolean(headerTitle || headerSubtitle || headerActions);

  const toggleButtons = <SessionViewModeToggle viewMode={viewMode} onViewModeChange={onViewModeChange} />;

  if (!hasHeaderContent) {
    return <div className="flex justify-end mb-2">{toggleButtons}</div>;
  }

  return (
    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-lmu-border/50 pb-4">
      <div>
        {headerTitle && (
          <div className="text-base font-bold text-lmu-text uppercase tracking-wider flex items-center gap-2">
            {headerTitle}
          </div>
        )}
        {headerSubtitle && (
          <div className="text-xs text-lmu-muted mt-0.5">
            {headerSubtitle}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {headerActions}
        {toggleButtons}
      </div>
    </div>
  );
};
