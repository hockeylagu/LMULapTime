import React from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { driverLapsCount, isSessionEmpty } from '../../../shared/domain/sessions/sessionLaps.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import { GuestMark, PaceBadge } from '../common/PaceBadge.js';
import { ReplayIndicator } from '../common/replay/ReplayIndicator.js';
import { CarIdentity } from '../vehicle/CarIdentity.js';
import type { SessionCard } from '../../../shared/types/sessionSummaries.js';
import type { DetailedSession } from '../../../shared/types/session.js';
import { sessionReplayUrl } from './sessionReplayUrl.js';
import { SessionTypeChip, FinishPosition, EmptyChip } from './SessionRowParts.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { linkClickHandler } from '../../utils/linkClick.js';
import type { PaceBadgeValue } from '../common/PaceBadge.js';

export interface SessionTableRowProps {
  session: SessionCard | DetailedSession;
  onSelectSession: (sessionId: string) => void;
  onOpenReplay?: (sessionId: string) => void;
  showTrackColumn?: boolean;
  paceBadge?: PaceBadgeValue | null;
}

export const SessionTableRow: React.FC<SessionTableRowProps> = ({
  session: s,
  onSelectSession,
  onOpenReplay,
  showTrackColumn = true,
  paceBadge: pace,
}) => {
  const p = s.playerDriver;
  const empty = isSessionEmpty(s);
  const displayTrack = s.trackVenue ? getDisplayTrackName(s.trackVenue, s.trackCourse) : '';
  const shortTrack = s.trackVenue ? getCircuitSpecification(s.trackVenue, s.trackCourse, null, null, null, s.trackLengthMeters).shortName : '';

  const label = [s.sessionType, shortTrack, s.timeString].filter(Boolean).join(', ');
  const sessionUrl = `/session/${encodeURIComponent(s.id)}`;
  const replayUrl = sessionReplayUrl(s);

  return (
    <tr
      onClick={() => onSelectSession(s.id)}
      tabIndex={0}
      aria-label={`Open session: ${label}`}
      onKeyDown={(e) => {
        // Only the row itself: Enter or Space on an inner button must not also open the session.
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectSession(s.id);
        }
      }}
      className={`hover:bg-lmu-cardHover transition-colors cursor-pointer group ${FOCUS_RING}`}
    >
      {/* Track */}
      {showTrackColumn && (
        <td className="px-3.5 py-3 font-semibold text-white">
          <Link
            to={sessionUrl}
            onClick={linkClickHandler(() => onSelectSession(s.id), { stop: true })}
            className="hover:text-lmu-accent-text transition-colors"
            title={displayTrack || undefined}
          >
            {shortTrack || 'Circuit'}
          </Link>
        </td>
      )}

      {/* Session Type & Name */}
      <td className="px-3.5 py-3">
        <div className="flex items-center gap-2">
          <SessionTypeChip session={s} />
          <FinishPosition session={s} />
          {empty && <EmptyChip />}
        </div>
      </td>

      {/* Date & Time */}
      <td className="px-3.5 py-3 font-mono text-[11px] text-lmu-muted whitespace-nowrap">
        {s.timeString}
      </td>

      {/* Car & Class */}
      <td className="px-3.5 py-3">
        <CarIdentity carType={p?.carType} carClass={p?.carClass} nameClassName="text-white font-medium max-w-[180px]" emptyLabel="N/A" linked />
      </td>

      {/* Laps */}
      <td className="px-3.5 py-3 text-center font-mono text-lmu-text-soft tabular-nums">
        {p ? driverLapsCount(p) : 0}
      </td>

      {/* Best Lap */}
      <td className="px-3.5 py-3 text-right font-mono font-bold text-sm text-white tabular-nums">
        {formatTime(p?.bestLapTime)}
      </td>

      {/* Benchmark Pace */}
      <td className="px-3.5 py-3 text-center">
        {pace ? (
          <PaceBadge
            category={pace.category}
            percentage={pace.percentage}
            wet={pace.wet}
            guest={s.guest}
            showPercentage={true}
            size="xs"
          />
        ) : (
          <span className="text-lmu-muted text-xs">-{s.guest && <GuestMark className="ml-1.5" />}</span>
        )}
      </td>

      {/* Actions (Replay + Analyze) */}
      <td className="px-3.5 py-3 text-right whitespace-nowrap">
        <div className="inline-flex items-center justify-end gap-2.5">
          {s.matchingReplayFile && (
            <ReplayIndicator
              sessionId={s.id}
              hasReplay={Boolean(s.matchingReplayFile)}
              hasDuckDbTelemetry={Boolean(s.duckdbFilename)}
              hideIfEmpty
              to={replayUrl}
              onClick={onOpenReplay ? () => onOpenReplay(s.id) : undefined}
            />
          )}
          <Link
            to={sessionUrl}
            onClick={linkClickHandler(() => onSelectSession(s.id), { stop: true })}
            className={`p-1.5 rounded-lg ${FOCUS_RING} text-lmu-muted group-hover:text-white hover:bg-lmu-raised transition-colors cursor-pointer shrink-0 flex items-center justify-center group/btn`}
            title={`Analyze ${shortTrack || 'Session'} Details`}
            aria-label={`Analyze ${shortTrack || 'Session'}`}
          >
            <ChevronRight className="w-4 h-4 transform group-hover/btn:translate-x-0.5 transition-transform" />
          </Link>
        </div>
      </td>
    </tr>
  );
};
