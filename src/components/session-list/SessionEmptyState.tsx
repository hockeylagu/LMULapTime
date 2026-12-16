import React from 'react';
import { FilterX } from 'lucide-react';
import { SECONDARY_BUTTON } from '../common/buttonStyles.js';

export interface SessionEmptyStateProps {
  emptyMessage?: string;
  onResetFilters?: () => void;
  hideEmptyNotice?: React.ReactNode;
}

export const SessionEmptyState: React.FC<SessionEmptyStateProps> = ({
  emptyMessage = 'No sessions match these filters.',
  onResetFilters,
  hideEmptyNotice,
}) => {
  return (
    <div className="py-12 text-center text-lmu-muted">
      <p className="text-base font-medium">{emptyMessage}</p>
      {onResetFilters && (
        <div className="mt-3">
          <button
            type="button"
            onClick={onResetFilters}
            className={SECONDARY_BUTTON}
          >
            <FilterX className="w-3.5 h-3.5" />
            <span>Reset all filters</span>
          </button>
        </div>
      )}
      {hideEmptyNotice && (
        <div className="text-xs text-lmu-muted mt-2">
          {hideEmptyNotice}
        </div>
      )}
    </div>
  );
};
