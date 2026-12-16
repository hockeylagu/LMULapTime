import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Activity, Sliders, Sparkles, X } from 'lucide-react';
import type { RaceReplayOverview } from '../../../../shared/types/index.js';
import type { RaceClock } from '../race/raceClock.js';
import { lapAt } from '../race/raceLaps.js';
import { cornerInsightAt, cornerInsightForSegment, currentPass, lapCounts, MIN_USUAL_PASSES } from '../cornerCard/cornerInsight.js';
import { useCornerInsightIndex } from '../cornerCard/useCornerInsightIndex.js';
import { CornerStrip } from '../cornerCard/CornerStrip.js';
import { PassContext } from '../cornerCard/PassContext.js';
import { ConsistencyPanel } from '../analysis/ConsistencyPanel.js';
import { DASH, howText } from '../cornerCard/cornerCardText.js';
import { computeCornerConsistencyStats, turnDisplayName } from '../../../utils/cornerConsistency.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import { useLapSegmentState } from '../inspector/useLapSegments.js';
import { CornerTechniquePanel } from './CornerTechniquePanel.js';
import { useRaceTechniqueLap } from './useRaceTechniqueLap.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';

type RaceReviewTab = 'insight' | 'consistency' | 'technique';

export interface RaceCornerReviewPanelProps {
  sessionId: string;
  overview: RaceReplayOverview;
  clock: RaceClock;
  followSlot: number | null;
  onCollapse: () => void;
  className?: string;
}

function deltaTone(delta: number | null): string {
  if (delta === null || Math.abs(delta) < 0.0005) return 'text-lmu-text-soft';
  return delta > 0 ? 'text-lmu-loss' : 'text-lmu-gain';
}

/**
 * Expanded corner review drawer for Race Replay: replaces `RaceStandingsTower` on demand without
 * moving the race clock, offers Insight, Consistency, and Technique tabs for the followed car,
 * follows the car by default, and holds a manually selected sequence until released.
 */
export const RaceCornerReviewPanel: React.FC<RaceCornerReviewPanelProps> = ({
  sessionId,
  overview,
  clock,
  followSlot,
  onCollapse,
  className = '',
}) => {
  const [picking, setPicking] = useState(false);
  const [tab, setTab] = useState<RaceReviewTab>('insight');
  // Held sequence scoped to the followed slot: switching followed car clears the hold.
  const [held, setHeld] = useState<{ slot: number; segment: number } | null>(null);
  if (held && held.slot !== followSlot) setHeld(null);
  const heldSegment = held && held.slot === followSlot ? held.segment : null;

  const { index, reason, loading, retry } = useCornerInsightIndex(sessionId);
  const tenth = useSyncExternalStore(clock.subscribe, () => Math.floor(clock.getState().timeSec * 10));
  const timeSec = tenth / 10;

  const car = useMemo(
    () => (followSlot === null ? null : overview.cars.find(c => c.slot === followSlot) ?? null),
    [overview.cars, followSlot],
  );
  const currentLap = useMemo(
    () => (followSlot === null ? null : lapAt(overview, followSlot, timeSec)),
    [overview, followSlot, timeSec],
  );

  // Follow current pass by default; if a sequence is manually held, resolve it on the current lap.
  const insight = useMemo(() => {
    if (!index || followSlot === null) return null;
    if (heldSegment !== null) {
      if (!currentLap) return null;
      return cornerInsightForSegment(index, followSlot, currentLap.lapNumber, heldSegment);
    }
    const entered = currentPass(index, followSlot, clock.getState().timeSec)?.entrySec ?? timeSec;
    return cornerInsightAt(index, followSlot, Math.max(timeSec, entered));
  }, [index, followSlot, heldSegment, currentLap, clock, timeSec]);

  // Consistency stats for the followed car in the current lap's condition, largest stdDev first.
  const consistencyStats = useMemo(() => {
    if (!index || followSlot === null) return [];
    const laps = index.data.laps.filter(l => l.slot === followSlot);
    const wet = laps.find(l => l.lapNumber === currentLap?.lapNumber)?.wet;
    if (wet == null) return [];
    const counted = new Set(laps.filter(l => lapCounts(l) && l.wet === wet).map(l => l.lapNumber));
    const driverPasses = index.passes.get(followSlot) ?? [];
    const carClass = index.cars.get(followSlot)?.carClass;
    const turns = index.data.turns.filter(t => !t.sequence || t.sequence.carClass === carClass);
    return computeCornerConsistencyStats(driverPasses, turns, counted)
      .map(stat => ({ ...stat, cornerNumber: stat.turnId }));
  }, [index, followSlot, currentLap]);

  // Technique loads the followed lap's VCR trajectory lazily only while Technique tab is active.
  const techniqueLap = useRaceTechniqueLap(tab === 'technique', sessionId, overview, clock, followSlot);
  const { segments } = useLapSegmentState(techniqueLap.trajectory, null);
  const cornerSegments = useMemo(() => segments.filter(s => s.type === 'corner'), [segments]);
  const selectedTechCorner = useMemo(() => {
    const segId = heldSegment ?? insight?.turn.id ?? null;
    return segId !== null ? cornerSegments.find(c => c.cornerId === segId) ?? null : null;
  }, [cornerSegments, heldSegment, insight?.turn.id]);

  const selectPass = (segment: number) => {
    if (followSlot === null) return;
    setPicking(false);
    setHeld({ slot: followSlot, segment });
    const pass = index?.passes.get(followSlot)?.find(p => p.segment === segment && p.lapNumber === currentLap?.lapNumber);
    if (pass) clock.seek(pass.entrySec);
  };

  return (
    <aside
      aria-label="Expanded corner review"
      data-testid="race-corner-review"
      className={`flex flex-col min-h-0 border-l border-lmu-border bg-lmu-bg text-lmu-text ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-lmu-border px-3 py-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-lmu-text truncate">
            {car ? `${car.carNumber ? `#${car.carNumber} ` : ''}${car.name}` : 'Corner review'}
          </h2>
          {heldSegment !== null && (
            <button
              type="button"
              onClick={() => { setPicking(false); setHeld(null); }}
              className={`mt-0.5 text-[11px] font-medium text-sky-400 hover:text-sky-300 hover:underline cursor-pointer rounded ${FOCUS_RING}`}
            >
              Follow car
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onCollapse}
          aria-label="Collapse corner review to standings"
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-lmu-muted hover:bg-lmu-raised hover:text-lmu-text cursor-pointer ${FOCUS_RING}`}
        >
          <X className="h-3.5 w-3.5" /> Standings
        </button>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Race corner review views" className="flex items-center gap-1 border-b border-lmu-border/60 px-3 py-1.5 shrink-0">
        <button
          type="button" role="tab" aria-selected={tab === 'insight'} onClick={() => { setPicking(false); setTab('insight'); }}
          className={`flex-1 flex items-center justify-center gap-1.5 h-7 rounded text-xs font-medium cursor-pointer ${tab === 'insight' ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text'} ${FOCUS_RING}`}
        >
          <Sparkles className="w-3.5 h-3.5" /> Insight
        </button>
        <button
          type="button" role="tab" aria-selected={tab === 'consistency'} onClick={() => { setPicking(false); setTab('consistency'); }}
          className={`flex-1 flex items-center justify-center gap-1.5 h-7 rounded text-xs font-medium cursor-pointer ${tab === 'consistency' ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text'} ${FOCUS_RING}`}
        >
          <Activity className="w-3.5 h-3.5" /> Consistency
        </button>
        <button
          type="button" role="tab" aria-selected={tab === 'technique'} onClick={() => { setPicking(false); setTab('technique'); }}
          className={`flex-1 flex items-center justify-center gap-1.5 h-7 rounded text-xs font-medium cursor-pointer ${tab === 'technique' ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text'} ${FOCUS_RING}`}
        >
          <Sliders className="w-3.5 h-3.5" /> Technique
        </button>
      </div>

      {/* Body */}
      {followSlot === null ? (
        <p className="p-4 text-xs text-lmu-muted">Follow a car to review its corners.</p>
      ) : tab === 'insight' ? (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-lmu-border/60">
          {loading ? (
            <p role="status" className="p-4 text-xs text-lmu-muted">Loading corner passes…</p>
          ) : reason ? (
            <div className="p-4 text-xs text-lmu-muted flex items-center justify-between gap-2">
              <span>{reason}</span>
              <button type="button" onClick={retry} className="text-lmu-accent-text hover:underline cursor-pointer">Retry</button>
            </div>
          ) : !insight ? (
            <p className="p-4 text-xs text-lmu-muted">
              {heldSegment !== null ? 'No matching pass on this lap.' : 'Car has not reached a corner yet.'}
            </p>
          ) : (
            <>
              <div className="px-4 py-4 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-lmu-text">{turnDisplayName(insight.turn)}</h3>
                  <span className="text-xs text-lmu-muted">{held ? 'Held' : 'Following'} · {car?.carClass}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 font-mono tabular-nums">
                  <div>
                    <div className="text-xs font-semibold uppercase text-lmu-muted font-sans">Pass time</div>
                    <div className="text-2xl font-semibold">{insight.time.value.toFixed(3)} s</div>
                    <div className={`text-xs ${deltaTone(insight.time.delta)}`}>
                      {insight.time.delta !== null
                        ? `${formatSigned(insight.time.delta, 3)} s vs usual`
                        : `${insight.eligibleCount} of ${MIN_USUAL_PASSES} eligible`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase text-lmu-muted font-sans">Min speed</div>
                    <div className="text-2xl font-semibold">{insight.minSpeed ? `${Math.round(insight.minSpeed.value)} km/h` : DASH}</div>
                    <div className="text-xs text-lmu-muted">
                      {insight.minSpeed?.delta != null ? `${formatSigned(insight.minSpeed.delta, 0)} km/h vs usual` : DASH}
                    </div>
                  </div>
                </div>
              </div>
              <PassContext insight={insight} />
              <CornerStrip marksInContext
                cells={insight.strip}
                usualSec={insight.usualSec}
                spreadSec={insight.spreadSec}
                eligibleCount={insight.eligibleCount}
                condition={insight.wet == null ? undefined : insight.wet ? 'wet' : 'dry'}
                onPick={cell => clock.seek(cell.entrySec)}
              />
              {insight.gain && (
                <details className="px-4 py-3 text-[13px]">
                  <summary className="cursor-pointer font-medium text-lmu-text-soft hover:text-lmu-text">
                    Class comparison ({insight.gain.deltaSec > 0.0005 ? `+${insight.gain.deltaSec.toFixed(3)} s` : 'fastest in class'})
                  </summary>
                  <p className="mt-1 text-lmu-muted">{howText(insight.gain)}</p>
                </details>
              )}
            </>
          )}
        </div>
      ) : tab === 'consistency' ? (
        <ConsistencyPanel
          sequencesOnly
          stats={{ stats: [], lapCount: consistencyStats.reduce((n, s) => Math.max(n, s.lapsSampled), 0), leastConsistent: null }}
          formatLapTime={value => value?.toFixed(3) ?? DASH}
          cornerStats={consistencyStats}
          selectedCornerNumber={heldSegment}
          onSelectCorner={selectPass}
          onCloseCorner={() => setHeld(null)}
          selectedDriverSlot={followSlot}
          currentLapNumber={currentLap?.lapNumber}
          insightIndex={index}
          isLoadingCornerStats={loading}
          cornerStatsUnavailableReason={reason}
          onPickHistoryPass={cell => clock.seek(cell.entrySec)}
        />
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {techniqueLap.loading ? (
            <p role="status" className="p-4 text-xs text-lmu-muted">Loading lap trajectory for Technique…</p>
          ) : techniqueLap.error ? (
            <div className="p-4 text-xs text-lmu-muted flex items-center justify-between gap-2">
              <span>{techniqueLap.error}</span>
              <button type="button" onClick={techniqueLap.retry} className="text-lmu-accent-text hover:underline cursor-pointer">Retry</button>
            </div>
          ) : (
            <CornerTechniquePanel
              cornerSegments={cornerSegments}
              selectedCorner={picking ? null : selectedTechCorner}
              onClose={() => { setPicking(true); setHeld(null); }}
              primaryLabel={currentLap ? `L${currentLap.lapNumber}` : 'Lap'}
              isCompareMode={false}
              onSelectCorner={num => {
                const seg = cornerSegments.find(c => c.cornerNumber === num);
                if (seg?.cornerId !== undefined) selectPass(seg.cornerId);
              }}
            />
          )}
        </div>
      )}
    </aside>
  );
};
