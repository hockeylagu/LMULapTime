import React from 'react';
import { Link } from 'react-router';
import { ArrowLeftRight } from 'lucide-react';
import { ReplayGlyph, REPLAY_ACTION } from '../../common/replay/ReplayGlyph.js';
import { DetailedSession, DriverData } from '../../../../shared/types/index.js';
import { linkClickHandler } from '../../../utils/linkClick.js';
import { sessionLapComparePath } from '../sessionDetailHelpers.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';

export interface SessionLapTableActionsProps {
  session: DetailedSession;
  lapNumber: number;
  selectedDriver?: DriverData;
  telemetryUrl?: string;
  onOpenTelemetry: () => void;
}

export const SessionLapTableActions: React.FC<SessionLapTableActionsProps> = ({
  session,
  lapNumber,
  selectedDriver,
  telemetryUrl,
  onOpenTelemetry,
}) => {
  const compareUrl = sessionLapComparePath(session, selectedDriver, lapNumber);

  // With a replay, the lap opens in it with the same glyph as the session's replay button. Without one there is
  // nothing to open: the compare button leads to the lap's comparison.
  const hasReplay = Boolean(session.matchingReplayFile);
  const hasTelemetry = Boolean(session.duckdbFilename);
  const replayClassName = `${REPLAY_ACTION} p-1.5`;
  const replayTitle = `${hasTelemetry ? 'Replay + telemetry' : 'Replay'} for Lap ${lapNumber}`;
  const replayIcon = <ReplayGlyph telemetry={hasTelemetry} size={14} />;

  return (
    <div className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
      {hasReplay && (telemetryUrl ? (
        <Link
          to={telemetryUrl}
          onClick={linkClickHandler(() => onOpenTelemetry())}
          aria-label={`Telemetry for lap ${lapNumber}`}
          className={replayClassName}
          title={replayTitle}
        >
          {replayIcon}
        </Link>
      ) : (
        <button
          type="button"
          onClick={onOpenTelemetry}
          aria-label={`Telemetry for lap ${lapNumber}`}
          className={replayClassName}
          title={replayTitle}
        >
          {replayIcon}
        </button>
      ))}

      <Link
        to={compareUrl}
        aria-label={`Compare lap ${lapNumber}`}
        className={`p-1.5 rounded-lg bg-lmu-bg hover:bg-lmu-raised hover:text-lmu-text text-lmu-muted border border-lmu-border hover:border-lmu-rule transition-all flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
        title={`Compare Lap ${lapNumber}`}
      >
        <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
};
