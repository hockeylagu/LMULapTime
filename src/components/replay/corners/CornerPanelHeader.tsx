import React from 'react';
import { Activity, Sliders, Sparkles } from 'lucide-react';
import type { CornerSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';

export type CornerSubView = 'insight' | 'consistency' | 'technique';

export interface CornerPanelHeaderProps {
  cornerSubView: CornerSubView;
  setCornerSubView: (view: CornerSubView) => void;
  selectedCorner: CornerSegmentComparison | null;
  cornerLinkNotice?: string | null;
  comparisonIncompatibleReason?: string | null;
  baselineError?: string | null;
  onRetryBaseline?: () => void;
}

const TABS: Array<{ id: CornerSubView; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'insight', label: 'Insight', Icon: Sparkles },
  { id: 'consistency', label: 'Consistency', Icon: Activity },
  { id: 'technique', label: 'Technique', Icon: Sliders },
];

/** Top tabs and link/baseline notices for the Corners sidebar pane. */
export const CornerPanelHeader: React.FC<CornerPanelHeaderProps> = ({
  cornerSubView,
  setCornerSubView,
  selectedCorner,
  cornerLinkNotice,
  comparisonIncompatibleReason,
  baselineError,
  onRetryBaseline,
}) => (
  <>
    <div className="px-3 py-1.5 border-b border-lmu-border/60 flex items-center justify-between gap-2 shrink-0">
      <div role="tablist" aria-label="Corner panel views" className="flex items-center gap-1 flex-1 min-w-0">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={cornerSubView === id}
            onClick={() => setCornerSubView(id)}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 h-7 rounded text-xs font-medium transition-colors cursor-pointer ${
              cornerSubView === id ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text'
            } ${FOCUS_RING}`}
          >
            <Icon className="w-3.5 h-3.5 text-lmu-muted" /> {label}
          </button>
        ))}
      </div>
    </div>
    {cornerLinkNotice && !selectedCorner && (
      <div role="status" className="mx-3 mt-2 rounded border border-lmu-border bg-lmu-card/80 px-2.5 py-1.5 text-xs text-lmu-muted">
        {cornerLinkNotice}
      </div>
    )}
    {(baselineError || comparisonIncompatibleReason) && (
      <div role="status" className="mx-3 mt-2 flex items-center justify-between gap-2 rounded border border-lmu-warn/40 bg-lmu-card/80 px-2.5 py-1.5 text-xs text-lmu-text-soft">
        <span>{baselineError || comparisonIncompatibleReason}</span>
        {baselineError && onRetryBaseline && (
          <button
            type="button"
            onClick={onRetryBaseline}
            className={`shrink-0 rounded border border-lmu-rule bg-lmu-raised px-2 py-0.5 text-[11px] font-medium text-lmu-text hover:bg-lmu-card-hover cursor-pointer ${FOCUS_RING}`}
          >
            Retry
          </button>
        )}
      </div>
    )}
  </>
);
