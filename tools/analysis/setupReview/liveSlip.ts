/**
 * Lockups and wheelspin per lap from the session's live recording (the app's own capture: the native DuckDB has no
 * patch slip), with the app's detection (`detectWheelSlipEvents`) over the lap windows the tyre wear reader verifies
 * against the XML (`readTyreWearLaps`). Read-only review helper for tools/analysis/reviewSetupDrive.ts.
 */
import path from 'node:path';
import type { Database } from 'better-sqlite3';
import { getLiveCaptureIndexRows } from '../../../server/core/live/dbLiveCaptureStore.js';
import { getTelemetryLapCacheFilenames, getTelemetryMetadata } from '../../../server/core/dbTelemetryStore.js';
import { readSession } from '../../../server/core/sessionRows/reader.js';
import { liveCaptureChannels, type LiveCaptureChannel } from '../../../server/live/capture/channels.js';
import { openVerifiedLiveRecording } from '../../../server/live/capture/recordingValidation.js';
import type { SessionStrategySource } from '../../../server/sessions/sessionStrategy.js';
import { readTyreWearLaps } from '../../../server/sessions/sessionTyreWear.js';
import { detectWheelSlipEvents, wheelSlipChannelIndexes, wheelSlipRatios, WHEEL_POSITIONS } from '../../../shared/domain/live/wheelSlip.js';

export interface LapSlip { lapNumber: number; lockups: number[]; wheelspin: number[]; seconds: number[] }

/** Per XML lap number: lockup and wheelspin counts and event seconds per wheel (FL, FR, RL, RR); null without a usable recording. */
export async function readLapSlip(db: Database, sessionId: string): Promise<Map<number, LapSlip> | null> {
  const source: SessionStrategySource = {
    getDb: () => db, getSessionById: id => readSession(db, id),
    getTelemetryMetadata: id => getTelemetryMetadata(db, id), getTelemetryLapCacheFilenames: id => getTelemetryLapCacheFilenames(db, id),
  };
  const laps = await readTyreWearLaps(source, sessionId);
  const driver = readSession(db, sessionId)?.playerDriver?.name;
  const entry = getLiveCaptureIndexRows(db).find(item => item.available && item.manifest.sessionId === sessionId && item.manifest.driverName === driver);
  if (!laps || !entry) return null;
  const reader = await openVerifiedLiveRecording(path.resolve(process.env.LMU_LIVE_CAPTURE_DIR || path.join('server', 'live-captures')), entry.manifest);
  try {
    const channels = liveCaptureChannels(entry.manifest.normalizationVersion)
      .filter((channel): channel is LiveCaptureChannel & { frame: 'iso8855-wheel' } => channel.frame === 'iso8855-wheel');
    const indexes = wheelSlipChannelIndexes(channels);
    if (!indexes) return null;
    const result = new Map<number, LapSlip>();
    for (const lap of laps) {
      if (lap.startSeconds === undefined || lap.endSeconds === undefined) continue;
      const rows = await reader.queryAll<Record<string, number | null> & { elapsed_seconds: number }>(`SELECT elapsed_seconds,
        ${channels.map(channel => `"${channel.name}"`).join(', ')} FROM capture_samples
        WHERE elapsed_seconds >= ? AND elapsed_seconds < ? ORDER BY sample_index`, [lap.startSeconds, lap.endSeconds]);
      const start = lap.startSeconds;
      const slip: LapSlip = { lapNumber: lap.lapNumber, lockups: [0, 0, 0, 0], wheelspin: [0, 0, 0, 0], seconds: [0, 0, 0, 0] };
      const events = detectWheelSlipEvents(rows.map(row => ({ lapSeconds: row.elapsed_seconds - start,
        ratios: wheelSlipRatios(channels.map(channel => row[channel.name]), indexes) })));
      for (const event of events) {
        const wheel = WHEEL_POSITIONS.indexOf(event.wheel);
        (event.kind === 'lockup' ? slip.lockups : slip.wheelspin)[wheel]++;
        slip.seconds[wheel] += event.endLapSeconds - event.startLapSeconds;
      }
      result.set(lap.lapNumber, slip);
    }
    return result;
  } finally { await reader.close(); }
}
