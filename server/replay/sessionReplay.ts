import path from 'path';
import type { SessionDatabase } from '../core/db.js';
import { readReplaySessionContext } from '../core/sessionRows/replayContext.js';
import { TelemetryLinks } from '../telemetry/telemetryLinks.js';
import { matchReplayDrivers } from '../../shared/domain/sessions/replayDrivers.js';
import type { ReplayDriverEntry, ReplayMetadata } from '../../shared/types/index.js';
import { composeReplayMetadata } from './replayMetadataService.js';
import type { ReplayRecordingService } from './replayRecordingService.js';
import type { ReplayContextDriver, ReplaySessionContext } from './replayServiceTypes.js';

/** What loading a session replay reads: never the whole server context. */
export interface SessionReplaySources {
  sessionDb: SessionDatabase;
  replaysDir: string;
  replayRecordings: Pick<ReplayRecordingService, 'getMetadata'>;
  currentParser: { configuredPlayerName: string };
}

/** A session with its linked replay, loaded once for a request. */
export interface LoadedSessionReplay {
  session: ReplaySessionContext;
  replayName: string;
  /** The replay's metadata as stored (decoded from the .Vcr). */
  metadata: ReplayMetadata;
  /** The metadata with the session's track, cars, player laps and layout, each driver carrying its session ordinal. */
  composed: ReplayMetadata;
  /** The session driver of each composed replay driver, by `matchReplayDrivers`. */
  drivers: Map<ReplayDriverEntry, ReplayContextDriver>;
  /** The session's DuckDB telemetry files. */
  links: TelemetryLinks;
}

/**
 * The session and its replay, or null when the session or its replay link is missing. `laps` scopes the session laps
 * read like `readReplaySessionContext`: every driver's, or one driver's (with the player's).
 */
export function loadSessionReplay(sources: SessionReplaySources, sessionId: string, laps: 'all' | number): LoadedSessionReplay | null {
  const session = readReplaySessionContext(sources.sessionDb.getDb(), sessionId, laps);
  const replayName = session?.matchingReplayFile?.name;
  if (!session || !replayName) return null;
  const links = TelemetryLinks.load(sources.sessionDb, session.id);
  const metadata = sources.replayRecordings.getMetadata(path.join(sources.replaysDir, replayName), replayName,
    sources.currentParser.configuredPlayerName);
  const composed = composeReplayMetadata({ metadata, replayName, matchedSession: session, duckdbFilename: links.forSession(session) });
  const drivers = matchReplayDrivers(session.drivers, composed.drivers);
  for (const [driver, sessionDriver] of drivers) {
    driver.sessionDriverOrdinal = sessionDriver.driverOrdinal ?? session.drivers.indexOf(sessionDriver);
    const sessionLapOrdinals: Record<string, number> = {};
    sessionDriver.laps.forEach((lap, lapOrdinal) => {
      sessionLapOrdinals[String(lap.lapNumber)] = lap.lapOrdinal ?? lapOrdinal;
    });
    driver.sessionLapOrdinals = sessionLapOrdinals;
  }
  return { session, replayName, metadata, composed, drivers, links };
}
