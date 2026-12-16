import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FOCUS_RING } from '../buttonStyles.js';
import { formatNumber } from '../../../utils/format/countFormat.js';

export interface TablePaginationProps {
  /** 1-based. */
  page: number;
  pageCount: number;
  /** The first row shown, 0-based, and the row after the last one. */
  start: number;
  end: number;
  total: number;
  /** What a row is, plural: "1–25 of 219 sessions". */
  noun: string;
  /** The navigation's accessible name: "Session pages". */
  label: string;
  onPageChange: (page: number) => void;
  /** Holds every button while a page loads. */
  disabled?: boolean;
}

/** Page numbers to show: the first, the last and the neighbours of the current page, with gaps as null. */
export const pageWindow = (page: number, pageCount: number): (number | null)[] => {
  const shown = [...new Set([1, pageCount, page - 1, page, page + 1])].filter(p => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  return shown.flatMap((p, i) => {
    const gap = i > 0 ? p - shown[i - 1] : 1;
    // A gap of a single page shows that page: an ellipsis would take the same room and hide it.
    if (gap === 2) return [p - 1, p];
    return gap > 2 ? [null, p] : [p];
  });
};

const STEP = 'h-7 min-w-7 px-1.5 inline-flex items-center justify-center rounded-md font-mono text-[11px] tabular-nums transition-colors';

/**
 * The pagination of every paged list (DESIGN.md "Data Tables"): under a hairline, the range shown and the total in muted
 * text with mono figures, then previous, a page window and next in 28px mono steps. One page shows the range alone.
 */
export const TablePagination: React.FC<TablePaginationProps> = ({ page, pageCount, start, end, total, noun, label, onPageChange, disabled = false }) => (
  <nav aria-label={label} className="flex items-center justify-between gap-4 pt-4 border-t border-lmu-border/60">
    <p className="text-xs text-lmu-muted">
      <span className="font-mono text-lmu-text-soft tabular-nums">{formatNumber(start + 1)}–{formatNumber(end)}</span>
      {' '}of <span className="font-mono text-lmu-text-soft tabular-nums">{formatNumber(total)}</span> {noun}
    </p>
    {pageCount > 1 && (
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page === 1}
          aria-label="Previous page"
          className={`${STEP} text-lmu-text-soft hover:text-lmu-text hover:bg-lmu-raised disabled:text-lmu-faint disabled:hover:bg-transparent disabled:cursor-default cursor-pointer ${FOCUS_RING}`}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        {pageWindow(page, pageCount).map((p, i) =>
          p === null ? (
            <span key={`gap-${i}`} className={`${STEP} text-lmu-faint`} aria-hidden="true">…</span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              disabled={disabled}
              aria-label={`Page ${p}`}
              aria-current={p === page ? 'page' : undefined}
              className={`${STEP} cursor-pointer ${
                p === page ? 'bg-lmu-raised text-lmu-text font-bold' : 'text-lmu-muted hover:text-lmu-text hover:bg-lmu-raised/60 disabled:hover:bg-transparent disabled:hover:text-lmu-muted disabled:cursor-default'
              } ${FOCUS_RING}`}
            >
              {p}
            </button>
          )
        )}
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page === pageCount}
          aria-label="Next page"
          className={`${STEP} text-lmu-text-soft hover:text-lmu-text hover:bg-lmu-raised disabled:text-lmu-faint disabled:hover:bg-transparent disabled:cursor-default cursor-pointer ${FOCUS_RING}`}
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    )}
  </nav>
);
