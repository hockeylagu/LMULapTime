import React from 'react';
import { baselineIdentity, playerAnalysis, turnRange } from './cornerPresentation.js';
import { useSessionCornerAnalysis } from '../analysis/conclusion/useSessionCornerAnalysis.js';
import { cornerConclusion } from '../analysis/conclusion/cornerConclusion.js';
import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import type { CornerSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import {
  cornerInsightForSegment,
  MIN_USUAL_PASSES,
  type CornerInsightIndex,
  type StripCell,
} from '../cornerCard/cornerInsight.js';
import { CornerStrip } from '../cornerCard/CornerStrip.js';
import { DASH, howText } from '../cornerCard/cornerCardText.js';
import { LapDifferenceSection } from '../analysis/conclusion/LapDifferenceSection.js';
export interface CornerInsightSelectedProps {
  trajectory: ReplayTrajectoryData;
  baselineTrajectory: ReplayTrajectoryData | null | undefined;
  isSelfAnalysis: boolean;
  corner: CornerSegmentComparison;
  pinnedTurnLabel?: string | null;
  insightIndex: CornerInsightIndex | null;
  insightLoading: boolean;
  insightReason: string | null;
  onRetryInsight?: () => void;
  selectedDriverSlot: number | null;
  selectableLaps?: ReadonlySet<number>;
  onPickHistoryPass?: (cell: StripCell) => void;
  onClose?: () => void;
}

function deltaTone(delta: number | null): string {
  if (delta === null || Math.abs(delta) < 0.0005) return 'text-lmu-text-soft';
  return delta > 0 ? 'text-lmu-loss' : 'text-lmu-gain';
}

function speedTone(delta: number | null): string {
  if (delta === null || Math.abs(delta) < 0.5) return 'text-lmu-text-soft';
  return delta > 0 ? 'text-lmu-gain' : 'text-lmu-loss';
}

/**
 * Selected-sequence Insight view matching corner-panel.html:
 * - Headline sequence label, turns, context, 24px Sequence time & Sequence min speed
 * - Single lap: session focus/mistake (exact turn labelled), shared pass history, collapsed class comparison
 * - Compare: reconciled Entry–Min / Exit split + proportional bar, per-turn measured difference, collapsed focus & history
 */
export const CornerInsightSelected: React.FC<CornerInsightSelectedProps> = ({
  trajectory,
  baselineTrajectory,
  isSelfAnalysis,
  corner,
  pinnedTurnLabel,
  insightIndex,
  insightLoading,
  insightReason,
  onRetryInsight,
  selectedDriverSlot,
  selectableLaps,
  onPickHistoryPass,
  onClose,
}) => {
  const slot = selectedDriverSlot ?? trajectory.driverSlot ?? null;
  const lapNumber = trajectory.currentLap ?? null;
  const insight = insightIndex && slot !== null && lapNumber !== null && corner.cornerId !== undefined
    ? cornerInsightForSegment(insightIndex, slot, lapNumber, corner.cornerId)
    : null;

  const seqLabel = corner.label ?? `SQ${corner.cornerNumber}`;
  const turnsLabel = turnRange(corner.turnLabels);
  const baselineLabel = baselineIdentity(baselineTrajectory,
    baselineTrajectory?.sessionId === trajectory.sessionId ? insightIndex : null);
  const analysis = playerAnalysis(useSessionCornerAnalysis(trajectory.sessionId), trajectory, insightIndex, slot);
  const conclusion = analysis && corner.cornerId != null ? cornerConclusion(analysis, corner.cornerId, trajectory.lapOrdinal) : null;
  const habit = conclusion?.habit;
  const mistake = conclusion?.mistake;
  const cue = (habit || mistake) && (
    <section className="space-y-1.5 px-4 py-4 text-[13px] leading-5 text-lmu-text-soft" data-testid="corner-conclusion">
      {habit && <>
        <div className="flex justify-between gap-2 text-lmu-muted">
          <span>Session {conclusion?.focus ? 'focus' : 'habit'}</span>
          {conclusion?.costSec != null && <span className="font-mono">vs target {formatSigned(conclusion.costSec, 2)} s/lap</span>}
        </div>
        <p className="text-sm font-semibold text-lmu-text">{habit.line}</p>
        {habit.speedCue && <p className="font-mono">{habit.speedCue}</p>}
        {habit.rule && <p className="text-lmu-muted">{Math.round(habit.share * 100)}% of measured laps</p>}
      </>}
      {mistake && (!isSelfAnalysis || !habit) && <p>{mistake.turnLabel} · {mistake.lossSec.toFixed(3)} s lost vs usual this lap</p>}
    </section>
  );
  const contextLine = isSelfAnalysis ? `Lap ${lapNumber ?? '–'}${insight?.usualSec != null ? ' vs your usual' : ''}` : `Lap ${lapNumber ?? '–'} vs ${baselineLabel}`;
  const header = <>
    {onClose && <button type="button" aria-label="Back to all sequences" onClick={onClose} className="mb-3 text-xs text-sky-400 hover:underline">‹ All {corner.segmentKind === 'turns' ? 'turns' : 'sequences'}</button>}
    <div className="flex flex-wrap items-baseline gap-2">
      <span className="text-lg font-semibold">{seqLabel}</span>
      {turnsLabel && turnsLabel !== seqLabel && <span className="text-xs text-lmu-muted">{turnsLabel}</span>}
      {pinnedTurnLabel && !corner.turnLabels?.includes(pinnedTurnLabel) && <span className="text-xs text-lmu-muted">{pinnedTurnLabel}</span>}
      {conclusion?.focus && <span className="ml-auto text-xs uppercase text-lmu-text-soft">◎ Focus</span>}
    </div>
    <p className="mt-0.5 text-xs text-lmu-muted">{contextLine}</p>
  </>;

  const historyBlock = insight ? (
    <CornerStrip
      title={seqLabel}
      cells={insight.strip}
      usualSec={insight.usualSec}
      spreadSec={insight.spreadSec}
      eligibleCount={insight.eligibleCount}
      condition={insight.wet == null ? undefined : insight.wet ? 'wet' : 'dry'}
      selectableLaps={selectableLaps}
      onPick={onPickHistoryPass}
    />
  ) : insightLoading ? (
    <p role="status" className="px-4 py-3 text-xs text-lmu-muted">Loading pass history…</p>
  ) : insightReason ? (
    <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs text-lmu-muted">
      <span>{insightReason}</span>
      {onRetryInsight && (
        <button type="button" onClick={onRetryInsight} className="text-lmu-accent-text hover:underline cursor-pointer">Retry</button>
      )}
    </div>
  ) : null;

  if (isSelfAnalysis) {
    const timeSec = insight ? insight.time.value : corner.primaryTimeSec;
    const timeDelta = insight?.time.delta ?? null;
    const minSpeed = insight?.minSpeed?.value ?? (corner.hasMeasuredMinimum === false ? null : corner.primaryMinSpeedKmh);
    const minSpeedDelta = insight?.minSpeed?.delta ?? null;

    return (
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-lmu-border/60">
        <div className="px-4 py-4">
          {header}
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-lmu-muted">Sequence time</dt>
              <dd className="font-mono text-[26px] leading-9 font-semibold tabular-nums tracking-tight text-lmu-text">
                {timeSec.toFixed(3)} <span className="text-xs font-normal text-lmu-muted">s</span>
              </dd>
              <dd className="font-mono text-[13px] tabular-nums">
                {timeDelta !== null ? (
                  <span className={`font-semibold ${deltaTone(timeDelta)}`}>{formatSigned(timeDelta, 3)} s</span>
                ) : insight ? (
                  <span className="font-sans text-lmu-muted">{insight.eligibleCount} of {MIN_USUAL_PASSES} eligible for usual</span>
                ) : (
                  <span className="text-lmu-muted">{DASH}</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-lmu-muted">Min speed{corner.turnLabels?.length === 1 ? ' · ' + corner.turnLabels[0] : ''}</dt>
              <dd className="font-mono text-[26px] leading-9 font-semibold tabular-nums tracking-tight text-lmu-text">
                {minSpeed == null ? DASH : Math.round(minSpeed)} <span className="text-xs font-normal text-lmu-muted">km/h</span>
              </dd>
              <dd className="font-mono text-[13px] tabular-nums">
                {minSpeedDelta !== null ? (
                  <span className={speedTone(minSpeedDelta)}>{formatSigned(minSpeedDelta, 0)} km/h</span>
                ) : (
                  <span className="text-lmu-muted">{DASH}</span>
                )}
              </dd>
            </div>
          </dl>
        </div>

        {cue}
        {historyBlock}

        {insight?.gain && (
          <details className="text-xs">
            <summary className="px-4 py-3.5 text-[13px] cursor-pointer font-semibold text-lmu-text-soft hover:bg-lmu-card/60">
              Class comparison · {insight.gain.deltaSec > 0.0005 ? `${insight.gain.deltaSec.toFixed(3)} s to find` : 'fastest in class'}
            </summary>
            <div className="px-4 pb-3 space-y-1 text-lmu-muted">
              <div className="flex items-baseline justify-between gap-2">
                <span>Fastest class usual · {insight.gain.carNumber ? `#${insight.gain.carNumber} ` : ''}{insight.gain.name}</span>
                <span className="font-mono text-lmu-text">rank {insight.gain.rank} of {insight.gain.of}</span>
              </div>
              <p className="text-lmu-text-soft">{howText(insight.gain)}</p>
            </div>
          </details>
        )}
      </div>
    );
  }

  // Compare mode selected sequence
  const netDelta = corner.rawTimeDeltaSec ?? corner.timeDeltaSec;
  const split = corner.compactSplit ?? null;
  const splitTotal = split ? Math.abs(split.entryToMinSec) + Math.abs(split.minToExitSec) : 0;
  const mixed = split && split.entryToMinSec * split.minToExitSec < 0;
  const scale = mixed ? 2 * Math.max(Math.abs(split.entryToMinSec), Math.abs(split.minToExitSec)) : splitTotal;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-lmu-border/60">
      <div className="px-4 py-4">
        {header}
        <dl className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-lmu-muted">Sequence time</dt>
            <dd className="font-mono text-[26px] leading-9 font-semibold tabular-nums tracking-tight text-lmu-text">
              {corner.primaryTimeSec.toFixed(3)} <span className="text-xs font-normal text-lmu-muted">s</span>
            </dd>
            <dd className={`font-mono text-[13px] font-semibold tabular-nums ${deltaTone(netDelta)}`}>
              {formatSigned(netDelta, 3)} s
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-lmu-muted">Min speed{corner.turnLabels?.length === 1 ? ' · ' + corner.turnLabels[0] : ''}</dt>
            <dd className="font-mono text-[26px] leading-9 font-semibold tabular-nums tracking-tight text-lmu-text">
              {corner.hasMeasuredMinimum === false ? DASH : Math.round(corner.primaryMinSpeedKmh)} <span className="text-xs font-normal text-lmu-muted">km/h</span>
            </dd>
            <dd className={`font-mono text-[13px] tabular-nums ${speedTone(corner.minSpeedDeltaKmh)}`}>
              {corner.hasMeasuredMinimum === false || corner.baselineMinDistM == null ? DASH : formatSigned(corner.minSpeedDeltaKmh, 0, ' km/h')}
            </dd>
          </div>
        </dl>
      </div>

      {/* Reconciled Entry-Min / Exit split + proportional bar + measured per-turn difference */}
      <div className="px-4 py-4 space-y-3">
        {split && (
          <div>
            <div className="flex items-baseline justify-between gap-2 text-xs font-mono tabular-nums">
              <span>
                <span className="font-sans text-xs font-semibold uppercase tracking-wide text-lmu-muted mr-1.5">Entry</span>
                <span className={`font-semibold ${deltaTone(split.entryToMinSec)}`}>{formatSigned(split.entryToMinSec, 3)} s</span>
              </span>
              <span>
                <span className={`font-semibold ${deltaTone(split.minToExitSec)}`}>{formatSigned(split.minToExitSec, 3)} s</span>
                <span className="font-sans text-xs font-semibold uppercase tracking-wide text-lmu-muted ml-1.5">Exit</span>
              </span>
            </div>
            {scale > 0 && <div className="relative mt-2 flex h-[7px]" aria-hidden="true">
              {mixed && <span className="absolute left-1/2 -inset-y-1 w-px bg-lmu-text-soft" />}
              {[split.entryToMinSec, split.minToExitSec].map((value, i) => (
                <span key={i} className={`h-full ${value > 0 ? 'bg-lmu-loss' : 'bg-lmu-gain'} ${i ? 'opacity-65' : ''}`}
                  style={{ width: `${100 * Math.abs(value) / scale}%`, ...(mixed ? {
                    position: 'absolute', [value < 0 ? 'right' : 'left']: '50%',
                  } : {}) }} />
              ))}
            </div>}
          </div>
        )}
        <LapDifferenceSection concise
          trajectory={trajectory}
          baseline={baselineTrajectory}
          cornerNumber={corner.cornerNumber}
        />
      </div>

      {cue && <details className="text-xs">
        <summary className="px-4 py-3.5 text-[13px] cursor-pointer font-semibold text-lmu-text-soft">
          {habit ? `Session ${conclusion?.focus ? 'focus' : 'habit'} · ${habit.line}` : `This lap · ${mistake?.turnLabel}`}
        </summary>
        {cue}
      </details>}

      {historyBlock && (
        <details className="text-xs">
          <summary className="px-4 py-3.5 text-[13px] cursor-pointer font-semibold text-lmu-text-soft hover:bg-lmu-card/60">
            Pass history{insight ? ` · ${insight.strip.length} laps` : ''}
          </summary>
          {historyBlock}
        </details>
      )}
    </div>
  );
};
