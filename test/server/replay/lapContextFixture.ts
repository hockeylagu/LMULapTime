import type { SessionDatabase } from '../../../server/core/db.js';
import { composeReplayMetadata } from '../../../server/replay/replayMetadataService.js';
import type { ReplaySessionContext } from '../../../server/replay/replayServiceTypes.js';
import { lapContextOf, type LapContext, type SessionLapLocator } from '../../../server/replay/replayTrajectoryService.js';
import { TelemetryLinks } from '../../../server/telemetry/telemetryLinks.js';
import { matchReplayDrivers } from '../../../shared/domain/sessions/replayDrivers.js';
import type { DetailedSession, ReplayMetadata } from '../../../shared/types/index.js';

/** A session lap's context as loadSessionReplay builds it, from an in-memory session and replay metadata. */
export function lapContextFor(db: SessionDatabase, detailed: DetailedSession, metadata: ReplayMetadata,
  locator: Partial<SessionLapLocator> = {}): LapContext {
  const session = detailed as unknown as ReplaySessionContext;
  const replayName = session.matchingReplayFile?.name ?? '';
  const composed = composeReplayMetadata({ metadata, replayName, matchedSession: session });
  return lapContextOf(
    { session, replayName, metadata, composed, drivers: matchReplayDrivers(session.drivers, composed.drivers), links: TelemetryLinks.load(db, session.id) },
    { sessionId: session.id, driverOrdinal: 0, lapOrdinal: 0, ...locator },
  );
}
