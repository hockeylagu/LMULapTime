import React from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { TelemetryPreset } from './telemetryPresets.js';
import { FOCUS_RING } from '../../../common/buttonStyles.js';
import { READOUT_LABEL } from '../../../common/labelStyles.js';

export interface TelemetryPresetSidebarProps {
  presets: TelemetryPreset[];
  selectedId: string;
  activePresetId: string;
  onSelectId: (id: string) => void;
  onCreateNew: () => void;
  onResetDefaults: () => void;
}

export const TelemetryPresetSidebar: React.FC<TelemetryPresetSidebarProps> = React.memo(({
  presets,
  selectedId,
  activePresetId,
  onSelectId,
  onCreateNew,
  onResetDefaults,
}) => {
  return (
    <div className="w-full md:w-56 bg-lmu-deep border-b md:border-b-0 md:border-r border-lmu-border/60 flex flex-col shrink-0">
      <div className="p-2.5 flex items-center justify-between border-b border-lmu-wash/5 shrink-0">
        <span className={READOUT_LABEL}>Presets</span>
        <button
          type="button"
          onClick={onCreateNew}
          className={`px-2 py-0.5 rounded text-lmu-muted hover:text-lmu-text hover:bg-lmu-wash/5 flex items-center gap-1 font-bold text-[10px] transition-all cursor-pointer ${FOCUS_RING}`}
          title="Create a new custom telemetry preset"
        >
          <Plus className="w-3 h-3" /> New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {presets.map(p => {
          const isSelected = p.id === selectedId;
          const isActive = p.id === activePresetId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectId(p.id)}
              aria-pressed={isSelected}
              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-left transition-all cursor-pointer ${
                isSelected
                  ? 'bg-lmu-raised/60 border border-transparent text-lmu-text font-semibold'
                  : 'text-lmu-muted hover:bg-lmu-wash/5 hover:text-lmu-text border border-transparent'
              } ${FOCUS_RING}`}
            >
              <div className="flex items-center gap-1.5 truncate">
                {isActive && <span className="w-1.5 h-1.5 rounded-full bg-lmu-gain shrink-0" />}
                <span className="truncate">{p.name}</span>
              </div>
              <span className="text-[10px] text-lmu-muted shrink-0">
                {p.channels.length}
              </span>
            </button>
          );
        })}
      </div>

      <div className="p-2 border-t border-lmu-wash/5 shrink-0">
        <button
          type="button"
          onClick={onResetDefaults}
          className={`w-full py-1 px-2 rounded text-[10px] text-lmu-muted hover:text-lmu-warn-soft hover:bg-lmu-warn-strong/10 flex items-center justify-center gap-1.5 transition-all cursor-pointer ${FOCUS_RING}`}
          title="Reset all presets to factory defaults"
        >
          <RotateCcw className="w-3 h-3" /> Reset to Defaults
        </button>
      </div>
    </div>
  );
});
