import React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, ChevronRight, Sliders } from 'lucide-react';
import { DetailedSession, DriverData, ReferenceLaptimeEntry } from '../../../../shared/types/index.js';
import { getDisplayTrackName } from '../../../../shared/domain/sessions/trackDisplayName.js';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';
import { SessionRulesModal } from '../standings/SessionRulesModal.js';
import { getSessionTypeStyle } from '../../common/sessionTypeStyles.js';
import { ReplayLaunchButton } from '../../common/replay/ReplayLaunchButton.js';
import { SessionReplayButton } from '../../common/replay/SessionReplayButton.js';
import { BenchmarkLadder } from '../../common/BenchmarkLadder.js';
import { WeekendSessionLink, WeekendSessionType } from '../../../../shared/domain/sessions/weekendSessions.js';
import { sessionLapComparePath, sessionRaceReplayPath, sessionTelemetryPath } from '../sessionDetailHelpers.js';
import { TrackCircuitLayout } from '../../track-detail/TrackCircuitLayout.js';
import { SessionConditions, hasSessionConditions } from './SessionConditions.js';
import { GuestSessionToggle } from './GuestSessionToggle.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { Select } from '../../common/dropdown/Select.js';
import { linkClickHandler } from '../../../utils/linkClick.js';
import { EMPTY_ARRAY } from '../../../utils/emptyDefaults.js';

/** The neutral jump buttons of the header: the icon carries the only color. */
const JUMP_BUTTON =
  'inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-lmu-border bg-lmu-card text-xs font-semibold text-lmu-text-soft hover:text-white hover:border-lmu-rule transition-colors cursor-pointer';

/** Style key, button word and fallback session name of each weekend jump button. */
const WEEKEND_BUTTONS: Record<WeekendSessionType, { style: string; word: string; fallbackName: string }> = {
  practice: { style: 'Practice', word: 'practice', fallbackName: 'P1' },
  qualifying: { style: 'Qualifying', word: 'qualifying', fallbackName: 'Q1' },
  race: { style: 'Race', word: 'race', fallbackName: 'R1' },
};

export interface SessionDetailHeaderProps {
  session: DetailedSession;
  selectedDriver?: DriverData;
  selectedDriverOrdinal: number | null;
  setSelectedDriverOrdinal: (ordinal: number | null) => void;
  onBack: () => void;
  /** The other sessions of the weekend: a jump button each. */
  relatedSessions?: WeekendSessionLink[];
  handleNavigateToSession: (id: string) => void;
  /** Benchmark targets of the layout and class: the circuit's ladder under its name. */
  refEntry?: ReferenceLaptimeEntry | null;
}

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

export const SessionDetailHeader: React.FC<SessionDetailHeaderProps> = ({
  session,
  selectedDriver,
  selectedDriverOrdinal,
  setSelectedDriverOrdinal,
  onBack,
  relatedSessions = EMPTY_ARRAY,
  handleNavigateToSession,
  refEntry,
}) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const handleOpenReplay = (targetLap?: number) => {
    void navigate(telemetryPath(targetLap));
  };
  const telemetryPath = (targetLap?: number): string => sessionTelemetryPath(
    searchParams, session, selectedDriver, targetLap || selectedDriver?.bestLapNumber || 1
  ) ?? sessionLapComparePath(session, selectedDriver, targetLap || selectedDriver?.bestLapNumber || 1);
  const raceReplayPath = sessionRaceReplayPath(searchParams, session, selectedDriver, selectedDriver?.bestLapNumber || 1);

  const [showRulesModal, setShowRulesModal] = React.useState(false);
  const settings = session.settings;
  const hasSettings = Boolean(
    settings && (
      settings.modeSetting || settings.serverName ||
      settings.damageMultiplier !== undefined || settings.fuelMultiplier !== undefined ||
      settings.tireMultiplier !== undefined || settings.tireWarmers !== undefined ||
      settings.fixedSetups !== undefined || (settings.durationMinutes && settings.durationMinutes > 0) ||
      (settings.raceLaps && settings.raceLaps > 0 && settings.raceLaps < 2147483640)
    )
  );
  const modeLabel = settings?.modeSetting || (settings?.serverName ? 'Multiplayer' : 'Race Weekend');
  const durationLabel = settings?.durationMinutes && settings.durationMinutes > 0
    ? `${settings.durationMinutes} min`
    : settings?.raceLaps && settings.raceLaps > 0 && settings.raceLaps < 2147483640 ? `${settings.raceLaps} Laps` : undefined;

  // The online event and its split, as the replay's event info names them; absent offline or without a replay.
  const replay = session.matchingReplayFile;
  const hasConditions = hasSessionConditions(session.matchingReplayFile);
  const hasDuckDb = Boolean(session.duckdbFilename);

  // The course and event lines often just repeat the circuit (its display name, or a label that starts with the
  // short name, "Bahrain Outer Circuit"); keep only what adds to it ("6 Hours of Fuji").
  const trackName = getDisplayTrackName(session.trackVenue, session.trackCourse);
  const { shortName } = getCircuitSpecification(session.trackVenue, session.trackCourse, null, null, null, session.trackLengthMeters);
  const trackParams = new URLSearchParams({ track: trackName });
  if (session.playerDriver?.carClass) trackParams.set('carClass', session.playerDriver.carClass);
  const subtitle = [...new Set([session.trackCourse, session.trackEvent].filter((t): t is string => Boolean(t)))]
    .filter((part) => !squash(trackName).includes(squash(part)) && !squash(part).startsWith(squash(shortName)))
    .join(' • ');

  return (
    <>
      {/* Top Action Bar */}
      <div className="flex items-center justify-between">
        <Link
          to="/dashboard"
          onClick={linkClickHandler(() => onBack())}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-lmu-card border border-lmu-border text-xs font-semibold text-lmu-muted hover:text-white hover:border-lmu-rule transition-colors ${FOCUS_RING}`}
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Sessions
        </Link>

        <div className="flex items-center gap-3">
          {session.matchingReplayFile && (
            <>
              <ReplayLaunchButton
                hasDuckDb={hasDuckDb}
                sessionId={session.id}
                to={telemetryPath()}
                onClick={() => handleOpenReplay()}
                title={hasDuckDb ? 'Open session replay and telemetry' : 'Open session replay'}
              />
              <SessionReplayButton sessionId={session.id} to={raceReplayPath} />
            </>
          )}

          {relatedSessions.map((rel) => {
            const targetId = rel.target.id || rel.target.sessionId;
            if (!targetId) return null;
            const button = WEEKEND_BUTTONS[rel.type];
            const name = rel.target.sessionName || button.fallbackName;
            return (
              <Link
                key={targetId}
                to={`/session/${encodeURIComponent(targetId)}`}
                onClick={linkClickHandler(() => handleNavigateToSession(targetId))}
                title={`View ${button.style} session: ${name} (${shortName})`}
                className={`${JUMP_BUTTON} ${FOCUS_RING}`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${getSessionTypeStyle(button.style)?.dot ?? ''}`}
                  aria-hidden="true"
                />
                <span>{`Go to ${button.word} (${name})`}</span>
                <ChevronRight className="w-3.5 h-3.5 text-lmu-muted" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </div>

      {/* Session Title Card */}
      <div className="bg-lmu-card border border-lmu-border p-6 rounded-2xl grid grid-cols-[160px_minmax(0,1fr)] items-stretch gap-6">
        <TrackCircuitLayout trackName={session.trackVenue} trackCourse={session.trackCourse} size="header" />
        <div className="min-w-0 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap text-xs text-lmu-muted">
                <span
                  className={`px-2 py-0.5 font-bold rounded border uppercase tracking-wider shrink-0 ${
                    getSessionTypeStyle(session.sessionType, session.sessionName)?.chip ?? 'bg-lmu-raised text-lmu-text-soft border-lmu-rule'
                  }`}
                >
                  {session.sessionName} ({session.sessionType})
                </span>
                <span className="font-mono shrink-0">{session.timeString}</span>
                {hasSettings && modeLabel && <><span aria-hidden="true">·</span><span className="text-lmu-text-soft shrink-0">{modeLabel}</span></>}
                {replay?.eventTitle && <><span aria-hidden="true">·</span><span className="text-lmu-text-soft shrink-0">{replay.eventTitle}</span></>}
                {typeof replay?.splitNo === 'number' && <><span aria-hidden="true">·</span><span className="text-lmu-text-soft shrink-0">Split {replay.splitNo}</span></>}
                {durationLabel && <><span aria-hidden="true">·</span><span className="font-mono text-lmu-text-soft shrink-0">{durationLabel}</span></>}
                {hasConditions && session.matchingReplayFile && (
                  <><span aria-hidden="true">·</span><SessionConditions replay={session.matchingReplayFile} /></>
                )}
              </div>
              <h2 className="mt-1.5 text-2xl font-extrabold text-white max-w-full min-w-0">
                <Link to={`/track/${encodeURIComponent(trackName)}?${trackParams}`}
                  className="inline-flex items-center gap-2 group max-w-full min-w-0 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lmu-accent"
                  title={`View ${trackName} Track Details`}>
                  <span className="truncate">{shortName}</span>
                  <ChevronRight className="w-5 h-5 text-lmu-muted group-hover:text-white transition-colors shrink-0" />
                </Link>
              </h2>
              {subtitle && <p className="text-xs text-lmu-muted mt-0.5 truncate">{subtitle}</p>}
            </div>

            {/* The rules of the session and whose laps the page shows, one row of 32px controls */}
            <div className="flex items-center gap-2 shrink-0">
              <GuestSessionToggle key={session.id} sessionId={session.id} guest={Boolean(session.guest)} />
              {(hasSettings || hasConditions) && (
                <button
                  type="button"
                  onClick={() => setShowRulesModal(true)}
                  className={`${JUMP_BUTTON} ${FOCUS_RING}`}
                  title="View Rules, Server Configuration & Conditions"
                >
                  <Sliders className="w-3.5 h-3.5 text-lmu-muted shrink-0" aria-hidden="true" />
                  Rules & Config
                </button>
              )}
              <Select
                aria-label="Driver"
                caption="Driver"
                value={selectedDriverOrdinal === null ? '' : String(selectedDriverOrdinal)}
                onChange={(value) => setSelectedDriverOrdinal(value === '' ? null : Number(value))}
                options={[
                  { value: '', label: 'Select a driver' },
                  ...(session.drivers || []).map((d) => ({
                    value: String(d.driverOrdinal),
                    label: `${d.name} (${d.carType})${d.isPlayer ? ' · You' : ''}`,
                  })),
                ]}
                className="max-w-[320px] shrink-0"
                align="end"
              />
            </div>
          </div>

          {/* The circuit's benchmark, under its name as on the track page; the best lap's band is marked */}
          <div className="pt-3 border-t border-lmu-border/50">
            {refEntry ? (
              <BenchmarkLadder benchmark={refEntry} current={selectedDriver?.bestLapPaceCategory} />
            ) : (
              <p className="text-xs text-lmu-muted">No benchmark to show for this layout and class. Review benchmarks in Settings.</p>
            )}
          </div>
        </div>
      </div>

      <SessionRulesModal
        isOpen={showRulesModal}
        onClose={() => setShowRulesModal(false)}
        settings={session.settings}
        conditions={session.matchingReplayFile}
      />
    </>
  );
};
