import React from 'react';
import { FilterX } from 'lucide-react';
import { FOCUS_RING } from '../common/buttonStyles.js';

/** Shown only while a filter narrows the list: one click back to every session. */
export const ClearFiltersButton: React.FC<{ onClear?: () => void }> = ({ onClear }) =>
  onClear ? (
    <button
      type="button"
      onClick={onClear}
      className={`h-9 inline-flex items-center gap-1.5 px-2.5 rounded-xl text-xs font-semibold text-lmu-text-soft hover:text-lmu-text hover:bg-lmu-raised transition-colors cursor-pointer shrink-0 ${FOCUS_RING}`}
    >
      <FilterX className="w-3.5 h-3.5" />
      <span>Clear filters</span>
    </button>
  ) : null;

/**
 * Two-row toolbar of a session list: what to look at and how to order it on top,
 * what to narrow it to underneath, with the clear action at the end of that row.
 */
export const SessionFilterRows: React.FC<{
  find: React.ReactNode;
  order: React.ReactNode;
  narrow: React.ReactNode;
  onClear?: () => void;
  className?: string;
}> = ({ find, order, narrow, onClear, className = '' }) => (
  <div className={`space-y-3 ${className}`}>
    <div className="flex flex-wrap items-center gap-3">
      {find}
      <div className="flex items-center gap-3 ml-auto">{order}</div>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      {narrow}
      <div className="ml-auto">
        <ClearFiltersButton onClear={onClear} />
      </div>
    </div>
  </div>
);
