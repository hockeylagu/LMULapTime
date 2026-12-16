import React from 'react';
import { Replace, Target, Trash2 } from 'lucide-react';
import { computeLapDeltas, type DeltaTone } from '../../../shared/domain/lapComparison.js';
import { ReferenceLaptimeEntry, ComparableLap } from '../../../shared/types/index.js';
import { formatTime, formatPitStopDuration } from '../../../shared/domain/timing/timeFormat.js';
import { getPaceCategoryFromPercentage } from '../../../shared/domain/paceCategory.js';
import { PaceBadge } from '../common/PaceBadge.js';
import { LapStatusBadge } from '../common/LapStatusBadge.js';
import { CarIdentity } from '../vehicle/CarIdentity.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { SessionTypeChip } from '../session-list/SessionRowParts.js';

/** A lap's tag without the emoji some stored tags still start with; the card's colour carries the meaning. */
export const plainTag = (tag?: string) => tag?.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '');

const TIME_DELTA_CLASSES: Record<DeltaTone, string> = {
  faster: 'text-lmu-lap-faster font-bold',
  slower: 'text-lmu-loss font-medium',
  equal: 'text-lmu-text font-semibold',
  none: 'text-lmu-muted',
};

export interface CompareLapCardProps {
  lap: ComparableLap;
  isBaseline: boolean;
  /** The lap is the player's rival's best. */
  isRival?: boolean;
  deltas: ReturnType<typeof computeLapDeltas> | null;
  color: string;
  onSetBaseline: (id: string) => void;
  onRemoveLap: (lap: ComparableLap) => void;
  /** Opens the lap picker to put another lap in this card's place. */
  onChangeLap?: (lap: ComparableLap) => void;
  onSelectSession?: (sessionId: string) => void;
  benchmarks: ReferenceLaptimeEntry[];
  selectedCarClass: string;
}

export const CompareLapCard: React.FC<CompareLapCardProps> = ({
  lap,
  isBaseline,
  isRival = false,
  deltas,
  color,
  onSetBaseline,
  onRemoveLap,
  onChangeLap,
  onSelectSession,
  benchmarks,
}) => {
  let cat = lap.paceCategory;
  let pct = lap.pacePercentage;

  if (!cat && lap.lapTime && lap.lapTime > 0) {
    const matchingRef =
      benchmarks.find((b) => (b.carClass === lap.carClass));

    // Pace is only ever measured against the class benchmark; without one it stays empty.
    if (matchingRef?.targets.alienSec) {
      pct = parseFloat(((lap.lapTime / matchingRef.targets.alienSec) * 100).toFixed(2));
      cat = getPaceCategoryFromPercentage(pct);
    }
  }

  const hasStatus = lap.isPitStop || lap.isOutLap || lap.isInferred || !lap.isValid;

  return (
    <div
      data-testid={isBaseline ? 'compare-baseline' : undefined}
      className="p-4 rounded-2xl border transition-all relative flex flex-col justify-between bg-lmu-card/50 border-lmu-border hover:border-lmu-border/80"
    >
      {/* Card Header */}
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: color }} />
            <span
              className={`text-xs font-bold uppercase tracking-wider truncate ${
                lap.isAllTimePB ? 'text-lmu-personal-best' : lap.isSessionBest ? 'text-lmu-session-best' : 'text-lmu-text'
              }`}
            >
              {plainTag(lap.tag) || `Lap ${lap.lapNumber || '-'}`}
            </span>
            {isRival && (
              <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-lmu-warn-soft shrink-0">
                <Target className="w-3 h-3" /> Your rival
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isBaseline ? (
              <span
                className="text-[10px] uppercase tracking-wider text-lmu-warn-soft font-semibold px-1.5 py-0.5"
                title="The other laps' deltas are measured against this one"
              >
                Baseline
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onSetBaseline(lap.id)}
                className={`text-[10px] text-lmu-muted hover:text-lmu-warn-soft font-semibold transition-colors px-1.5 py-0.5 rounded hover:bg-lmu-bg cursor-pointer ${FOCUS_RING}`}
                title="Set as baseline for deltas"
              >
                Set Baseline
              </button>
            )}
            {onChangeLap && (
              <button
                type="button"
                onClick={() => onChangeLap(lap)}
                className={`flex items-center gap-1 text-[10px] text-lmu-muted hover:text-lmu-text font-semibold transition-colors px-1.5 py-0.5 rounded hover:bg-lmu-bg cursor-pointer ${FOCUS_RING}`}
                title="Put another of your laps in place of this one"
              >
                <Replace className="w-3 h-3" aria-hidden="true" />
                Change
              </button>
            )}
            <button
              type="button"
              onClick={() => onRemoveLap(lap)}
              className={`text-lmu-muted hover:text-lmu-loss p-0.5 rounded transition-colors cursor-pointer ${FOCUS_RING}`}
              title="Remove from comparison"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Driver & Car Info */}
        <div className="mt-3">
          <p className="text-xs text-lmu-muted truncate" title={lap.driverName}>
            {lap.driverName}
          </p>
          <CarIdentity carType={lap.carType} carClass={lap.carClass} nameClassName="text-xs font-medium text-lmu-text" className="mt-0.5" linked />
          {(lap.sessionName || lap.sessionType) && (
            <p className="flex items-center gap-2 mt-1.5 text-[11px] text-lmu-muted min-w-0">
              <SessionTypeChip session={{ sessionType: lap.sessionType ?? '', sessionName: lap.sessionName }} />
              {lap.timeString && <span className="font-mono truncate">{lap.timeString.slice(0, 16)}</span>}
            </p>
          )}
          <div className="flex items-baseline gap-2 mt-0.5">
            <h4
              className={`text-2xl font-extrabold font-mono ${
                lap.isAllTimePB ? 'text-lmu-personal-best' : lap.isSessionBest ? 'text-lmu-session-best' : 'text-lmu-text'
              }`}
            >
              {formatTime(lap.lapTime)}
            </h4>
            {deltas && !isBaseline && deltas.lapTimeDelta !== null && (
              <span className={`text-sm font-mono ${TIME_DELTA_CLASSES[deltas.lapTimeDeltaTone]}`} data-testid="lap-time-delta">
                {deltas.lapTimeDeltaFormatted}
              </span>
            )}
          </div>

          {(cat || lap.guest || hasStatus) && (
            <div className="mt-1 flex items-center gap-1.5">
              {(cat || lap.guest) && (
                <PaceBadge
                  category={cat}
                  percentage={pct}
                  guest={lap.guest}
                  showPercentage={true}
                  size="xs"
                />
              )}
              {hasStatus && (
                <LapStatusBadge
                  isPitStop={lap.isPitStop}
                  isOutLap={lap.isOutLap}
                  isValid={lap.isValid}
                  isInferred={lap.isInferred}
                  pitTooltip={lap.pitStopDuration ? `Estimated pit loss: ${formatPitStopDuration(lap.pitStopDuration)}` : undefined}
                  size="xs"
                />
              )}
            </div>
          )}
        </div>

        {/* Sector Breakdown */}
        <div className="mt-3 space-y-2 text-xs font-mono">
          {([
            { label: 'S1', time: formatTime(lap.s1), delta: deltas?.s1DeltaFormatted, tone: deltas?.s1DeltaTone },
            { label: 'S2', time: formatTime(lap.s2), delta: deltas?.s2DeltaFormatted, tone: deltas?.s2DeltaTone },
            { label: 'S3', time: formatTime(lap.s3), delta: deltas?.s3DeltaFormatted, tone: deltas?.s3DeltaTone },
          ]).map((sector) => (
            <div key={sector.label} className="flex items-center justify-between p-2 rounded-lg bg-lmu-bg/40 border border-lmu-border/40">
              <span className="text-lmu-text font-sans font-semibold">{sector.label}</span>
              <div className="flex items-baseline gap-2">
                <span className="font-bold text-lmu-text">{sector.time}</span>
                {deltas && !isBaseline && (
                  <span className={`text-[11px] font-bold ${TIME_DELTA_CLASSES[sector.tone ?? 'none']}`}>{sector.delta}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Open Session Link */}
      {lap.sessionId && onSelectSession && (
        <div className="mt-3 pt-2 border-t border-lmu-border/40 text-right">
          <button
            type="button"
            onClick={() => onSelectSession(lap.sessionId!)}
            className={`text-[11px] text-lmu-muted hover:text-lmu-text transition-colors font-medium cursor-pointer ${FOCUS_RING}`}
          >
            View Full Session →
          </button>
        </div>
      )}
    </div>
  );
};
