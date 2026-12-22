import React from 'react';
import { Timer, X } from 'lucide-react';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { IconButton } from '../../common/controls/IconButton.js';

export type InspectorSidebarTab = 'map' | 'corners';

export interface ReplayInspectorSidebarTabsProps {
  activeTab: InspectorSidebarTab;
  setActiveTab: (tab: InspectorSidebarTab) => void;
  /** Null without corner data: the panel then holds the sector consistency only. */
  cornerCount: number | null;
  onClosePanel: () => void;
}

const tabClass = (isActive: boolean) =>
  `flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold text-xs transition-all cursor-pointer border ${
    isActive
      ? 'bg-lmu-raised text-lmu-text border-transparent'
      : 'text-lmu-muted hover:text-lmu-text border-transparent'
  }`;

/** The Corners (or Consistency) toggle on top of the inspector sidebar, with a close button while a side panel is open. */
export const ReplayInspectorSidebarTabs: React.FC<ReplayInspectorSidebarTabsProps> = ({
  activeTab,
  setActiveTab,
  cornerCount,
  onClosePanel,
}) => (
  <div className="px-4 py-2 bg-lmu-strip border-b border-lmu-border flex items-center justify-between gap-2 shrink-0">
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => setActiveTab(activeTab === 'corners' ? 'map' : 'corners')}
        aria-pressed={activeTab === 'corners'}
        className={`${tabClass(activeTab === 'corners')} ${FOCUS_RING}`}
        title={`${activeTab === 'corners' ? 'Close' : 'Open'} ${cornerCount === null ? 'Consistency' : 'Corners'} Panel`}
      >
        <Timer className="w-3.5 h-3.5" /> {cornerCount === null ? 'Consistency' : `Corners (${cornerCount})`}
      </button>
    </div>

    {activeTab !== 'map' && (
      <IconButton icon={X} label="Close side panel" onClick={onClosePanel} />
    )}
  </div>
);
