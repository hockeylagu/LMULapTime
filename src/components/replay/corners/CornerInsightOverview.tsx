import { baselineIdentity, playerAnalysis, turnRange } from './cornerPresentation.js';
import React, { useMemo } from 'react';
import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import type { CornerSegmentComparison, LapSegmentComparison, StraightSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { comparisonConfidence, rankDebriefCorners } from '../../../utils/sessionDebrief.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import { cornerInsightForSegment, type CornerInsightIndex } from '../cornerCard/cornerInsight.js';
import { useSessionCornerAnalysis } from '../analysis/conclusion/useSessionCornerAnalysis.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';

export interface CornerInsightOverviewProps {
  trajectory: ReplayTrajectoryData | null;
  baselineTrajectory: ReplayTrajectoryData | null | undefined;
  isSelfAnalysis: boolean;
  lapSegments: LapSegmentComparison[];
  totalDeltaSec?: number;
  cornerSegments: CornerSegmentComparison[];
  insightIndex: CornerInsightIndex | null;
  selectedDriverSlot: number | null;
  onSelectCorner: (cornerNumber: number) => void;
}

function deltaTone(delta: number | null): string {
  if (delta === null || Math.abs(delta) < 0.0005) return 'text-lmu-muted';
  return delta > 0 ? 'text-lmu-loss' : 'text-lmu-gain';
}

/**
 * Insight overview matching corner-panel.html:
 * - Lap context header (counted passes & condition, or baseline & whole-lap delta)
 * - Top finding (up to 2 session focus cues in single-lap, up to 3 biggest losses via rankDebriefCorners in compare)
 * - Track-order sequence list with focus markers, time, diverging gain/loss axis bar, and signed delta
 * - Start-straight reconciliation row in compare mode (never in corner ranking)
 */
export const CornerInsightOverview: React.FC<CornerInsightOverviewProps> = ({
  trajectory,
  baselineTrajectory,
  isSelfAnalysis,
  lapSegments, totalDeltaSec,
  cornerSegments,
  insightIndex,
  selectedDriverSlot,
  onSelectCorner,
}) => {
  const analysisState = useSessionCornerAnalysis(trajectory?.sessionId);
  const slot = selectedDriverSlot ?? trajectory?.driverSlot ?? null;
  const analysis = playerAnalysis(analysisState, trajectory, insightIndex, slot);
  const focusCorners = useMemo(() => analysis?.focus.corners.slice(0, 2) ?? [], [analysis]);
  const focusIds = useMemo(() => new Set(focusCorners.map(f => f.cornerId)), [focusCorners]);

  const topLosses = useMemo(() => {
    if (isSelfAnalysis || !trajectory || !baselineTrajectory) return [];
    const confidence = comparisonConfidence(trajectory, baselineTrajectory);
    return rankDebriefCorners(lapSegments, null, confidence);
  }, [isSelfAnalysis, trajectory, baselineTrajectory, lapSegments]);

  const lapNumber = trajectory?.currentLap ?? null;

  const rowData = useMemo(() => cornerSegments.map(corner => {
    const passInsight = insightIndex && slot !== null && lapNumber !== null && corner.cornerId !== undefined
      ? cornerInsightForSegment(insightIndex, slot, lapNumber, corner.cornerId)
      : null;
    const timeSec = isSelfAnalysis && passInsight ? passInsight.time.value : corner.primaryTimeSec;
    const deltaSec = isSelfAnalysis ? (passInsight?.time.delta ?? null) : (corner.rawTimeDeltaSec ?? corner.timeDeltaSec);
    return { corner, passInsight, timeSec, deltaSec };
  }), [cornerSegments, insightIndex, slot, lapNumber, isSelfAnalysis]);

  const maxAbsDelta = useMemo(() => {
    let max = 0;
    for (const r of rowData) {
      if (r.deltaSec !== null) max = Math.max(max, Math.abs(r.deltaSec));
    }
    return Math.max(max, 0.05);
  }, [rowData]);

  const wet = insightIndex?.data.laps.find(l => l.slot === slot && l.lapNumber === lapNumber)?.wet;
  const counts = rowData.flatMap(r => r.passInsight?.wet == null ? [] : [r.passInsight.eligibleCount]);
  const count = counts.length && Math.min(...counts) === Math.max(...counts) ? counts[0] : null;
  const initialStraight = useMemo((): StraightSegmentComparison | null => {
    if (lapSegments.length > 0 && lapSegments[0].type === 'straight') return lapSegments[0];
    return null;
  }, [lapSegments]);
  const wholeLapDelta = useMemo(() => {
    if (isSelfAnalysis || lapSegments.length === 0) return null;
    return totalDeltaSec ?? lapSegments.reduce((sum, s) => sum + (s.rawTimeDeltaSec ?? s.timeDeltaSec), 0);
  }, [isSelfAnalysis, lapSegments, totalDeltaSec]);

  if (cornerSegments.length === 0) {
    return <div className="p-4 text-xs text-lmu-muted">No corner placement is available for this lap yet.</div>;
  }

  const baselineLabel = baselineIdentity(baselineTrajectory,
    baselineTrajectory?.sessionId === trajectory?.sessionId ? insightIndex : null);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-lmu-border/60">
      {/* Lap context header */}
      <div className="px-4 py-3 flex items-baseline justify-between gap-2 flex-wrap">
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span className="text-lg font-semibold text-lmu-text">Lap {lapNumber ?? '–'}</span>
          <span className="text-xs text-lmu-muted truncate">
            {isSelfAnalysis
              ? (count != null ? `· ${count} counted passes` : '')
              : `vs ${baselineLabel}`}
          </span>
        </div>
        {isSelfAnalysis ? (
          <span className="text-xs text-lmu-muted">
            {wet == null ? 'Condition unknown' : wet ? 'Wet' : 'Dry'} · {cornerSegments.length} {cornerSegments[0]?.segmentKind === 'turns' ? 'turns' : 'sequences'}
          </span>
        ) : wholeLapDelta !== null && (
          <span className="text-xs text-lmu-muted font-mono tabular-nums">
            Whole lap <span className={`font-semibold ${deltaTone(wholeLapDelta)}`}>{formatSigned(wholeLapDelta, 3)} s</span>
          </span>
        )}
      </div>

      {/* Top finding section */}
      {isSelfAnalysis ? (
        focusCorners.length > 0 && (
          <section className="px-4 py-3 space-y-2" aria-label="Session focus">
            <div className="flex items-baseline justify-between text-xs font-semibold uppercase tracking-wide text-lmu-muted">
              <span>Session focus</span>
              <span className="font-normal normal-case tracking-normal">vs target</span>
            </div>
            <div className="divide-y divide-lmu-border/40">
              {focusCorners.map(item => {
                const seg = cornerSegments.find(c => c.cornerId === item.cornerId);
                const turnLabel = turnRange(seg?.turnLabels) || item.habit?.turnLabel;
                return (
                  <button
                    key={item.cornerId} data-row={`focus-${item.cornerId}`} type="button" disabled={!seg}
                    onClick={() => seg && onSelectCorner(seg.cornerNumber)}
                    className={`w-full flex items-center justify-between gap-2 py-2 px-1.5 rounded text-left hover:bg-lmu-card/70 transition-colors disabled:opacity-60 cursor-pointer ${FOCUS_RING}`}
                  >
                    <span className="min-w-0">
                      <span className="text-xs font-semibold text-lmu-text">
                        {seg?.label ?? item.name}
                        {turnLabel ? <span className="ml-1.5 font-normal text-lmu-muted">{turnLabel}</span> : null}
                      </span>
                      {item.habit?.line && (
                        <small className="block text-xs text-lmu-text-soft mt-0.5 line-clamp-2">{item.habit.line}</small>
                      )}
                    </span>
                    {item.costSec !== null && (
                      <span className="font-mono text-xs text-lmu-text shrink-0">+{item.costSec.toFixed(2)} s/lap</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )
      ) : (
        <section className="px-4 py-3 space-y-2" aria-label="Biggest losses">
          <div className="flex items-baseline justify-between text-xs font-semibold uppercase tracking-wide text-lmu-muted">
            <span>Biggest losses</span>
            <span className="font-normal normal-case tracking-normal">vs {baselineLabel}</span>
          </div>
          {topLosses.length === 0 ? (
            <p className="text-xs text-lmu-muted">No corner lost 0.030 s or more against this baseline.</p>
          ) : (
            <div className="divide-y divide-lmu-border/40">
              {topLosses.map(loss => {
                const seg = cornerSegments.find(c => c.cornerNumber === loss.cornerNumber);
                const isFocus = seg?.cornerId !== undefined && focusIds.has(seg.cornerId);
                const turns = turnRange(seg?.turnLabels);
                return (
                  <button
                    key={loss.cornerNumber ?? loss.label} type="button" disabled={loss.cornerNumber === null}
                    data-row={`loss-${loss.cornerNumber}`} onClick={() => loss.cornerNumber !== null && onSelectCorner(loss.cornerNumber)}
                    className={`w-full flex items-center justify-between gap-2 py-2 px-1.5 rounded text-left hover:bg-lmu-card/70 transition-colors cursor-pointer ${FOCUS_RING}`}
                  >
                    <span className="min-w-0 flex items-baseline gap-1.5 flex-wrap text-xs">
                      <span className="font-semibold text-lmu-text">{loss.label}</span>
                      {turns && turns !== loss.label && <span className="text-lmu-muted">{turns}</span>}
                      {isFocus && (
                        <span className="rounded bg-lmu-raised px-1.5 py-0.5 text-[11px] font-semibold text-lmu-text-soft">
                          ◎ FOCUS
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-xs font-semibold text-lmu-loss shrink-0">+{loss.timeLossSec.toFixed(3)} s</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Track-order sequence list with diverging gain/loss axis */}
      <section className="px-4 py-3" aria-label="Sequences in track order">
        <div className="flex items-baseline justify-between text-xs font-semibold uppercase tracking-wide text-lmu-muted mb-1">
          <span>Track order</span>
          {focusIds.size > 0 && <span className="font-normal normal-case tracking-normal">◎ Session focus</span>}
        </div>
        <div className="grid grid-cols-[minmax(0,1.65fr)_minmax(3.25rem,0.7fr)_0.9fr_minmax(3.75rem,0.75fr)] items-center gap-2 px-1 py-1 text-[11px] font-semibold uppercase tracking-wide text-lmu-muted border-b border-lmu-border/60">
          <span>Sequence</span>
          <span className="text-right">Time (s)</span>
          <span />
          <span className="text-right">{isSelfAnalysis ? 'vs usual' : 'Δ (s)'}</span>
        </div>
        <ul className="divide-y divide-lmu-border/40">
          {rowData.map(({ corner, timeSec, deltaSec }) => {
            const isFocus = corner.cornerId !== undefined && focusIds.has(corner.cornerId);
            const turnsLabel = turnRange(corner.turnLabels);
            const barPct = deltaSec !== null ? Math.min(49, (Math.abs(deltaSec) / maxAbsDelta) * 49) : 0;
            return (
              <li key={corner.cornerNumber}>
                <button
                  type="button"
                  data-row={corner.cornerNumber} onClick={() => onSelectCorner(corner.cornerNumber)}
                  className={`w-full grid grid-cols-[minmax(0,1.65fr)_minmax(3.25rem,0.7fr)_0.9fr_minmax(3.75rem,0.75fr)] items-center gap-2 py-2 px-1 rounded hover:bg-lmu-card/70 transition-colors text-[13px] leading-4 cursor-pointer ${FOCUS_RING}`}
                >
                  <span className="min-w-0 flex items-baseline gap-1.5 text-left">
                    <span className={focusIds.size ? 'w-3 shrink-0 text-lmu-text-soft' : 'hidden'} aria-label={isFocus ? 'Session focus' : undefined}>
                      {isFocus ? '◎' : ''}
                    </span>
                    <span className="shrink-0 font-mono font-semibold text-lmu-text">{corner.label ?? `SQ${corner.cornerNumber}`}</span>
                    {turnsLabel && turnsLabel !== corner.label && (
                      <span className="min-w-0 text-xs text-lmu-text-soft [overflow-wrap:anywhere]">{turnsLabel}</span>
                    )}
                  </span>
                  <span className="font-mono tabular-nums text-right text-lmu-text-soft">{timeSec.toFixed(3)}</span>
                  <span className="relative h-1.5 block" aria-hidden="true">
                    <span className="absolute inset-y-0 left-1/2 w-px bg-lmu-muted/60" />
                    {deltaSec !== null && barPct > 0.5 && (
                      <span
                        className={`absolute inset-y-0 rounded-[1px] ${deltaSec > 0 ? 'bg-lmu-loss' : 'bg-lmu-gain'}`}
                        style={{ width: `${barPct}%`, left: deltaSec > 0 ? '50%' : `${50 - barPct}%` }}
                      />
                    )}
                  </span>
                  <span className={`font-mono tabular-nums text-right font-semibold ${deltaTone(deltaSec)}`}>
                    {deltaSec === null ? '–' : formatSigned(deltaSec, 3)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Initial straight accounting row in Compare mode (never in corner ranking) */}
      {!isSelfAnalysis && initialStraight && (
        <div className="px-4 py-2.5 flex items-baseline justify-between gap-2 text-xs">
          <span className="text-lmu-muted">Start straight · {initialStraight.lengthM} m</span>
          <span className={`font-mono tabular-nums font-semibold ${deltaTone(initialStraight.rawTimeDeltaSec ?? initialStraight.timeDeltaSec)}`}>
            {formatSigned(initialStraight.rawTimeDeltaSec ?? initialStraight.timeDeltaSec, 3)} s
          </span>
        </div>
      )}
    </div>
  );
};
