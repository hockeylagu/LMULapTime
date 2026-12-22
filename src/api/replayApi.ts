import type { RaceReplayOverview, RaceReplayProgress, ReplayTrajectoryData, SessionReplay } from '../../shared/types/index.js';
import { raceCars } from '../../shared/domain/raceReplay/raceCars.js';
import type { SessionCornerPasses } from '../../shared/types/corners/cornerPasses.js';
import { ApiError, fetchBinary, fetchJson } from './apiClient.js';
import { isDemoMode, anonymizePayload, deanonymizeUrl } from './anonymizeData.js';
import { decodeRacePoseWindow, type RacePoseWindow } from '../../shared/domain/raceReplay/poseWindow.js';
import { decodeTelemetryWire } from '../../shared/domain/telemetry/telemetryWireCodec.js';

export type TelemetrySource = 'duckdb' | 'vcr';

export interface SessionTelemetryRequest {
  driverOrdinal: number;
  lapOrdinal: number;
  resolutionQuery?: string;
  source?: TelemetrySource;
}

/** A session driver's lap telemetry: `/sessions/:id/drivers/:driverOrdinal/laps/:lapOrdinal/telemetry`, its resolution and source asked by query. */
export function sessionTelemetryPath(sessionId: string, request: SessionTelemetryRequest): string {
  const params = new URLSearchParams(request.resolutionQuery);
  if (request.source) params.set('source', request.source);
  const query = params.toString();
  return `/api/sessions/${encodeURIComponent(sessionId)}/drivers/${request.driverOrdinal}/laps/${request.lapOrdinal}/telemetry${query ? `?${query}` : ''}`;
}

/** Every car's distance along the track once a second (race sessions with a track centreline), for live gaps; null while there are none. */
export function fetchRaceDistances(sessionId: string, init?: RequestInit): Promise<RaceReplayProgress | null> {
  return fetchJson<RaceReplayProgress | null>(`/api/sessions/${encodeURIComponent(sessionId)}/replay/distances`, init);
}

/** A session replay's shared request. `users`: the callers still waiting on it; the request stops once none is. */
interface ReplayRequest { request: Promise<SessionReplay>; value: SessionReplay | null; controller: AbortController; users: number }
/** The last sessions' replays (the lap's, a comparison lap's): switching between the lap and race modes fetches nothing. */
const replays = new Map<string, ReplayRequest>();
const KEPT_REPLAYS = 3;

/**
 * The session replay both modes show: header, drivers, weather and the race on the replay clock. Callers share the request and
 * its answer, and a failed one is asked again; `fresh` asks again over an answer already in (opening the lap view: the replay may
 * have been read again since). `signal` stops this caller's wait; the request itself stops when every caller stopped before it arrived.
 */
export function fetchSessionReplay(sessionId: string, signal: AbortSignal, fresh = false): Promise<SessionReplay> {
  if (signal.aborted) return Promise.reject(signal.reason as Error);
  if (fresh && replays.get(sessionId)?.value) replays.delete(sessionId);
  let shared = replays.get(sessionId);
  if (!shared) {
    const controller = new AbortController();
    const made: ReplayRequest = { controller, users: 0, value: null,
      request: fetchJson<SessionReplay>(`/api/sessions/${encodeURIComponent(sessionId)}/replay`, {signal: controller.signal}) };
    made.request.then(value => { made.value = value; }, () => { if (replays.get(sessionId) === made) replays.delete(sessionId); });
    replays.set(sessionId, made);
    for (const key of replays.keys()) if (replays.size > KEPT_REPLAYS && key !== sessionId) replays.delete(key);
    shared = made;
  }
  const entry = shared;
  entry.users++;
  return new Promise((resolve, reject) => {
    /** Whether this caller still counts among the users: it stops once, by its signal or by the answer. */
    let waiting = true;
    const stop = () => {
      if (!waiting) return;
      waiting = false; entry.users--;
      reject(signal.reason as Error);
      // Checked a task later: a caller taking over in the same render (a remount, the switch to the other mode) is counted by then.
      setTimeout(() => {
        if (entry.users > 0 || entry.value !== null) return;
        entry.controller.abort();
        if (replays.get(sessionId) === entry) replays.delete(sessionId);
      }, 0);
    };
    signal.addEventListener('abort', stop, {once: true});
    const settled = () => {
      signal.removeEventListener('abort', stop);
      if (waiting) { waiting = false; entry.users--; }
    };
    entry.request.finally(settled).then(resolve, reject);
  });
}

/** The session's replay if it has arrived (`fetchSessionReplay`), else null. */
export function lastSessionReplay(sessionId: string): SessionReplay | null {
  return replays.get(sessionId)?.value ?? null;
}

const overviews = new WeakMap<SessionReplay, RaceReplayOverview>();
/** The session replay as the race mode reads it: its competitors and the weather beside the race timeline (one per replay). */
export function raceOverview(replay: SessionReplay): RaceReplayOverview {
  let overview = overviews.get(replay);
  if (!overview) {
    overview = { ...replay.race, replayName: replay.filename, sessionType: replay.sessionType, trackVenue: replay.trackVenue,
      trackCourse: replay.trackCourse, sceneDesc: replay.sceneDesc, cars: raceCars(replay.drivers),
      daylight: { sessionStartMinute: replay.sessionStartMinute ?? null, cloudCover: replay.cloudCover ?? null,
        cloudField: replay.cloudField ?? null, cloudVariants: replay.cloudVariants ?? null } };
    overviews.set(replay, overview);
  }
  return overview;
}
/**
 * The replay's stored road surface water around session time `timeSec`: the two snapshots either side, packed as the server stores
 * them (decode with `decodeRoadWaterWire`). Null when the replay has none stored (404).
 */
export async function fetchRoadWater(sessionId: string, timeSec: number, signal: AbortSignal): Promise<ArrayBuffer | null> {
  try {
    return await fetchBinary(`/api/sessions/${encodeURIComponent(sessionId)}/replay/road-water?t=${timeSec.toFixed(1)}`, {signal});
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** Pose window `index` (from index × windowSec seconds) of every car of the session replay. */
export async function fetchRacePoseWindow(sessionId: string, index: number, init?: RequestInit): Promise<RacePoseWindow> {
  return decodeRacePoseWindow(await fetchBinary(`/api/sessions/${encodeURIComponent(sessionId)}/replay/poses?window=${index}`, init));
}

/** One lap of a session driver: its live capture fused in when it has one, wheel slip from the replay's wheel speeds otherwise. */
export async function fetchSessionTelemetry(sessionId: string, request: SessionTelemetryRequest, init?: RequestInit): Promise<ReplayTrajectoryData> {
  const path = sessionTelemetryPath(sessionId, request);
  const resolved = isDemoMode() ? deanonymizeUrl(path) : path;
  const data = decodeTelemetryWire(await fetchBinary(resolved, init));
  return isDemoMode() ? anonymizePayload(data) : data;
}
/** A session's corner passes (server/corners/), the driver's only when `driverOrdinal` is given. */
export function fetchSessionCornerPasses(sessionId: string, driverOrdinal?: number, init?: RequestInit): Promise<SessionCornerPasses> {
  const query = driverOrdinal === undefined ? '' : `?driverOrdinal=${driverOrdinal}`;
  return fetchJson<SessionCornerPasses>(`/api/sessions/${encodeURIComponent(sessionId)}/replay/corner-passes${query}`, init);
}

/** Every car's passes through its class's turn sequences (the corner card's corners), or the driver's only. */
export function fetchSessionSequencePasses(sessionId: string, driverOrdinal?: number, init?: RequestInit): Promise<SessionCornerPasses> {
  const driver = driverOrdinal === undefined ? '' : `&driverOrdinal=${driverOrdinal}`;
  return fetchJson<SessionCornerPasses>(`/api/sessions/${encodeURIComponent(sessionId)}/replay/corner-passes?segments=sequences${driver}`, init);
}
