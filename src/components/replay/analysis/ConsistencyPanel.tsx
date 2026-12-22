import React from 'react';
import { Loader2 } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../shared/types/index.js';
import { LapConsistencyStats } from '../../../utils/lapConsistency.js';
import { bestAndWorstTimeLaps, CornerConsistencyStat } from '../../../utils/cornerConsistency.js';
import { LapSelectorDropdown, LapConsistencyOption } from './LapSelectorDropdown.js';
import { EMPTY_ARRAY } from '../../../utils/emptyDefaults.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import type { CornerSegmentKind } from '../../../../shared/types/corners/cornerPasses.js';
import { consistencySegments } from './consistencySegments.js';
import { useStoredSetting } from '../../../utils/storedSetting.js';
import { cornerInsightForSegment, type CornerInsightIndex, type StripCell } from '../cornerCard/cornerInsight.js';
import { CornerStrip } from '../cornerCard/CornerStrip.js';
import { DASH } from '../cornerCard/cornerCardText.js';

export interface ConsistencyPanelProps {
  stats: LapConsistencyStats;
  cornerStats?: CornerConsistencyStat[];
  isLoadingCornerStats?: boolean;
  onSelectCorner?: (cornerNumber: number) => void;
  cornerStatsUnavailableReason?: string | null;
  onSelectBaselineLap?: (lapNumber: number) => void;
  formatLapTime: (sec?: number | null) => string;
  trackPoints?: ReplayTrajectoryPoint[];
  trackBounds?: { minX: number; maxX: number; minZ: number; maxZ: number; spanX: number; spanZ: number } | null;
  trackLengthM?: number;
  availableLaps?: LapConsistencyOption[];
  excludedLaps?: Set<number>;
  onToggleLapExclusion?: (lapNumber: number) => void;
  currentLapNumber?: number;
  selectedTurnId?: number | null;
  onSelectTurn?: (id: number, parent: number) => void;
  sequencesOnly?: boolean;
  officialOnly?: boolean;
  /** Without corner data (no track data package): the sectors alone. */
  sectorsOnly?: boolean;
  selectedCornerNumber?: number | null;
  insightIndex?: CornerInsightIndex | null;
  selectedDriverSlot?: number | null;
  selectableLaps?: ReadonlySet<number>;
  onPickHistoryPass?: (cell: StripCell) => void;
  onCloseCorner?: () => void;
  className?: string;
}

const NO_EXCLUDED_LAPS = new Set<number>();

/** Sequences (as the class drives them) or the official turns, one by one. */
function SegmentSwitch() {
  const segments = useStoredSetting(consistencySegments);
  const option = (value: CornerSegmentKind, label: string, title: string) => (
    <button
      type="button" aria-pressed={segments === value} title={title} onClick={() => consistencySegments.set(value)}
      className={`rounded px-1.5 py-0.5 font-sans text-xs font-semibold transition-colors cursor-pointer ${
        segments === value ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text'
      } ${FOCUS_RING}`}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Corners as" className="flex items-center gap-0.5">
      {option('sequences', 'Sequences', "The corners as the class drives them, grouped as on the corner card")}
      {option('turns', 'Turns', "The circuit's official turns, one by one")}
    </div>
  );
}

export const ConsistencyPanel: React.FC<ConsistencyPanelProps> = ({
  stats,
  cornerStats = EMPTY_ARRAY,
  isLoadingCornerStats = false,
  cornerStatsUnavailableReason = null,
  onSelectCorner,
  formatLapTime,
  availableLaps = EMPTY_ARRAY,
  excludedLaps = NO_EXCLUDED_LAPS,
  onToggleLapExclusion,
  currentLapNumber,
  selectedCornerNumber = null,
  selectedTurnId = null,
  onSelectTurn,
  sequencesOnly = false, officialOnly = false, sectorsOnly = false,
  insightIndex = null,
  selectedDriverSlot = null,
  selectableLaps,
  onPickHistoryPass,
  onCloseCorner,
  className = '',
}) => {
  const kind = useStoredSetting(consistencySegments);
  const turns = !sequencesOnly && kind === 'turns';
  const wet = insightIndex?.data.laps.find(l => l.slot === selectedDriverSlot && l.lapNumber === currentLapNumber)?.wet;
  const condLabel = wet == null ? 'Condition unknown' : wet ? 'Wet' : 'Dry';
  const rankedCornerStats = React.useMemo(
    () => [...cornerStats].sort((a, b) => b.time.stdDev - a.time.stdDev),
    [cornerStats],
  );
  const maxStdDev = React.useMemo(
    () => Math.max(0.001, ...rankedCornerStats.map(c => c.time.stdDev)),
    [rankedCornerStats],
  );
  const selectedStat = rankedCornerStats.find(c => turns
    ? c.turnId === selectedTurnId
    : selectedCornerNumber !== null && c.cornerNumber === selectedCornerNumber);
  const selectedInsight = React.useMemo(() => {
    if (!selectedStat || !insightIndex || selectedDriverSlot === null || currentLapNumber === undefined) return null;
    return cornerInsightForSegment(insightIndex, selectedDriverSlot, currentLapNumber, selectedStat.turnId);
  }, [selectedStat, insightIndex, selectedDriverSlot, currentLapNumber]);

  const sectorDisclosure = stats.stats.length > 0 && (
    <details open={sectorsOnly || undefined} className="text-xs border-t border-lmu-border/60">
      <summary className="px-4 py-3 cursor-pointer font-semibold text-lmu-text-soft hover:bg-lmu-card/60">
        Sector consistency
      </summary>
      <div className="px-4 pb-3 space-y-1.5 font-mono tabular-nums">
        {stats.stats.map(s => (
          <div key={s.key} className="flex items-baseline justify-between gap-2">
            <span className="font-sans text-lmu-muted">{s.label}</span>
            <span className="text-lmu-text">
              {s.count > 0 ? formatLapTime(s.avgSec) : DASH}
              <span className="ml-2 text-lmu-text-soft">{s.count >= 2 ? `±${s.stdDevSec.toFixed(3)} s` : DASH}</span>
            </span>
          </div>
        ))}
      </div>
    </details>
  );

  if (selectedStat) {
    const { bestLapNumber, worstLapNumber } = bestAndWorstTimeLaps(selectedStat.time);
    const medianSec = selectedStat.time.median ?? selectedStat.time.avg;
    const inputRows = [
      selectedStat.brakingDistM && { label: 'Brake point', value: `±${Math.round(selectedStat.brakingDistM.stdDev)} m` },
      selectedStat.apexSpeedKmh && { label: 'Minimum speed', value: `±${selectedStat.apexSpeedKmh.stdDev.toFixed(1)} km/h` },
      selectedStat.throttleOnDistM && { label: 'Throttle point', value: `±${Math.round(selectedStat.throttleOnDistM.stdDev)} m` },
    ].filter(Boolean) as Array<{ label: string; value: string }>;

    return (
      <div className={`flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-lmu-border/60 ${className}`}>
        {onCloseCorner && <button type="button" onClick={onCloseCorner} className="w-full text-left px-4 py-2.5 text-[13px] text-sky-400">‹ All {turns || officialOnly ? 'turns' : 'sequences'}</button>}
        <div className="px-4 py-3 flex items-start justify-between gap-2">
          <div>
            <div className="text-[17px] font-semibold text-lmu-text">{selectedStat.label}</div>
            <p className="text-xs text-lmu-muted">{selectedStat.lapsSampled} included passes · {condLabel}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {availableLaps.length > 0 && onToggleLapExclusion && (
              <LapSelectorDropdown
                availableLaps={availableLaps}
                excludedLaps={excludedLaps}
                onToggleLapExclusion={onToggleLapExclusion}
                formatLapTime={formatLapTime}
              />
            )}
          </div>
        </div>

        {!selectedInsight && <p className="px-4 py-2 text-xs text-lmu-muted">No matching pass on this lap.</p>}
        {selectedInsight && (
          <CornerStrip
            title={selectedStat.label}
            cells={selectedInsight.strip}
            usualSec={selectedInsight.usualSec}
            spreadSec={selectedStat.time.stdDev}
            eligibleCount={selectedInsight.eligibleCount}
            condition={selectedInsight.wet == null ? undefined : selectedInsight.wet ? 'wet' : 'dry'}
            excludedLaps={excludedLaps}
            selectableLaps={selectableLaps}
            onPick={onPickHistoryPass}
          />
        )}

        <dl className="px-4 py-4 grid grid-cols-3 gap-2 font-mono tabular-nums">
          <div>
            <dt className="font-sans text-[11.5px] font-semibold uppercase tracking-wide text-lmu-muted">Best · L{bestLapNumber}</dt>
            <dd className="mt-1.5 text-base font-semibold text-lmu-gain">
              {selectedStat.time.min !== null ? `${selectedStat.time.min.toFixed(3)} s` : DASH}
            </dd>
          </div>
          <div className="text-center">
            <dt className="font-sans text-[11.5px] font-semibold uppercase tracking-wide text-lmu-muted">Median</dt>
            <dd className="mt-1.5 text-base font-semibold text-lmu-text">{medianSec.toFixed(3)} s</dd>
          </div>
          <div className="text-right">
            <dt className="font-sans text-[11.5px] font-semibold uppercase tracking-wide text-lmu-muted">Slowest · L{worstLapNumber}</dt>
            <dd className="mt-1.5 text-base font-semibold text-lmu-loss">
              {selectedStat.time.max !== null ? `${selectedStat.time.max.toFixed(3)} s` : DASH}
            </dd>
          </div>
        </dl>

        {inputRows.length > 0 && (
          <div className="px-4 py-4 space-y-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-wide text-lmu-muted">Variation by input</div>
            <div className="space-y-2.5 text-[13px]">
              {inputRows.map(row => (
                <div key={row.label} className="flex items-baseline justify-between gap-2">
                  <span className="text-lmu-text-soft">{row.label}</span>
                  <span className="font-mono tabular-nums text-lmu-text">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {sectorDisclosure}
      </div>
    );
  }

  if (!insightIndex && !availableLaps.length && !sequencesOnly && stats.lapCount < 2 && cornerStats.length === 0 && !isLoadingCornerStats) {
    return (
      <div className={`flex items-center justify-center h-32 text-lmu-muted text-xs text-center px-4 ${className}`}>
        {(!sectorsOnly && cornerStatsUnavailableReason) || 'Need at least 2 valid laps in this replay to analyze consistency.'}
      </div>
    );
  }

  return (
    <div className={`flex-1 min-h-0 flex flex-col overflow-hidden ${className}`}>
      <div className="px-4 py-3 border-b border-lmu-border/60 shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[17px] font-semibold text-lmu-text">Time spread {!sectorsOnly && <small className="text-xs font-normal text-lmu-muted">{condLabel}</small>}</span>
          {availableLaps.length > 0 && onToggleLapExclusion ? (
            <LapSelectorDropdown
              availableLaps={availableLaps}
              excludedLaps={excludedLaps}
              onToggleLapExclusion={onToggleLapExclusion}
              formatLapTime={formatLapTime}
            />
          ) : (
            <span className="text-xs text-lmu-muted font-mono">{stats.lapCount} laps</span>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          {!sequencesOnly && !sectorsOnly && <SegmentSwitch />}
          <span className="text-[11px] text-lmu-muted">Standard deviation · seconds</span>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
        {sectorsOnly ? null : isLoadingCornerStats ? (
          <div className="px-4 py-6 flex items-center justify-center gap-2 text-xs text-lmu-muted">
            <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
            <span>Loading corner passes…</span>
          </div>
        ) : rankedCornerStats.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-lmu-muted">
            {cornerStatsUnavailableReason ?? (insightIndex && wet == null ? 'Lap conditions unavailable. No matching sample.'
              : 'Need at least 2 eligible passes per corner to measure spread.')}
          </div>
        ) : (
          <div className="px-4 pb-3">
            <div className="grid grid-cols-[1fr_1.2fr_0.9fr_0.95fr] items-center gap-2 px-1 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-lmu-muted border-b border-lmu-border/60">
              <span>{turns || officialOnly ? 'Turn' : 'Sequence'}</span>
              <span />
              <span className="text-right">Mean (s)</span>
              <span className="text-right">Spread (s)</span>
            </div>
            <ul className="divide-y divide-lmu-border/40">
              {rankedCornerStats.map(c => {
                const widthPct = Math.max(4, (c.time.stdDev / maxStdDev) * 100);
                const clickable = Boolean(onSelectCorner && typeof c.cornerNumber === 'number');
                return (
                  <li key={c.turnId}>
                    <button
                      type="button" data-row={c.turnId}
                      disabled={!clickable}
                      onClick={() => {
                        if (typeof c.cornerNumber !== 'number') return;
                        if (turns && onSelectTurn) onSelectTurn(c.turnId, c.cornerNumber);
                        else onSelectCorner?.(c.cornerNumber);
                      }}
                      className={`w-full grid grid-cols-[1fr_1.2fr_0.9fr_0.95fr] items-center gap-2 py-2.5 px-1 rounded text-[13px] leading-4 transition-colors ${
                        clickable ? 'hover:bg-lmu-card/70 cursor-pointer' : 'cursor-default'
                      } ${FOCUS_RING}`}
                    >
                      <span className="font-mono font-semibold text-lmu-text text-left truncate" title={c.title || undefined}>
                        {c.label} <span className="font-normal text-[11px] text-lmu-muted">({c.lapsSampled})</span>
                      </span>
                      <span className="block h-[5px] rounded-[1px] bg-lmu-card overflow-hidden" aria-hidden="true">
                        <span className="block h-full bg-slate-400/80" style={{ width: `${widthPct}%` }} />
                      </span>
                      <span className="font-mono tabular-nums text-right text-lmu-text-soft">{c.time.avg.toFixed(3)}</span>
                      <span className="font-mono tabular-nums text-right font-semibold text-lmu-text">±{c.time.stdDev.toFixed(3)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {sectorDisclosure}
      </div>
    </div>
  );
};
