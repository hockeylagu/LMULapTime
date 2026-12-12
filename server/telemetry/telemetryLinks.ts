import { recordingState } from './telemetrySource.js';
import type { DetailedSession, ReplayMetadata } from '../../shared/types/index.js';
import type { TelemetryLink, TelemetryMetadataRecord } from '../core/dbTelemetryStore.js';
import type { ReplayFileEntry } from '../sessions/sessionXmlTypes.js';
import { CIRCUIT_SPECIFICATIONS } from '../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification, isVenueOnlyTrackName } from '../../shared/domain/circuitSpecs.js';
import {
  DuckDbFileInfo,
  findDuckDbForReplay,
  findDuckDbForSession,
  sessionEpochMs,
  type TelemetrySessionCandidate,
} from './telemetryMatcher.js';

// Which session or replay a DuckDB file records is decided once and stored in telemetry_metadata.
// Every view (session list, replay list, replay metadata, trajectory) reads the stored matches
// through TelemetryLinks, so they can't disagree, and none of them matches files on its own.
//
// LMU can write several files for one session: short 0-lap files seconds before the real one, and
// a new file when the car goes out again mid-session (lap numbers carry on across the files). A
// session therefore owns every file recorded while it ran; each file belongs to one session.

/**
 * The matching rule the stored matches were decided under. Changing it clears rebuildable matches
 * once so they are decided again (SessionDatabase.resetTelemetryLinksForRule).
 */
export const TELEMETRY_LINK_RULE = 'session-span-exact-identity-player-v6';

/** Clock slack between the file name's timestamp and the session or replay times. */
const SLACK_MS = 120_000;
/** Session length assumed when its end is unknown. */
const DEFAULT_SESSION_MS = 3600_000;
/** Any time distance: the span check below decides the timing, the matcher only track, type and driver. */
const ANY_DELTA_SEC = Number.MAX_SAFE_INTEGER;

/** The longest session a file may sit in: a 24-hour race with its formation and the XML save. */
const LONGEST_SESSION_MS = 26 * 3600_000;
/** Files decided together share one candidate window; a wider spread starts a new chunk. */
const CHUNK_SPREAD_MS = 6 * 3600_000;
const CHUNK_FILES = 10;

/**
 * Where the owner of a file recorded between fromMs and toMs can be (ownerAt's spans): sessions
 * that started up to the longest session before it, replays whose recording overlaps it.
 */
export function telemetryCandidateWindow(fromMs: number, toMs: number) {
  return {
    sessionsFromMs: fromMs - LONGEST_SESSION_MS - SLACK_MS, sessionsToMs: toMs + SLACK_MS,
    replaysFromMs: fromMs - SLACK_MS, replaysToMs: toMs + SLACK_MS,
  };
}

/** Time-ordered files in chunks small and close enough that their candidate windows stay bounded. */
export function *telemetryFileChunks(files: DuckDbFileInfo[]): Generator<DuckDbFileInfo[]> {
  let chunk: DuckDbFileInfo[] = [];
  for (const file of files) {
    if (chunk.length === CHUNK_FILES || (chunk.length > 0 && file.timestampEpochMs - chunk[0].timestampEpochMs > CHUNK_SPREAD_MS)) {
      yield chunk;
      chunk = [];
    }
    chunk.push(file);
  }
  if (chunk.length > 0) yield chunk;
}

export interface TelemetryLinkInput {
  /** Every catalogued file, including files no longer on disk. */
  files: DuckDbFileInfo[];
  stored: TelemetryMetadataRecord[];
  sessions: TelemetrySessionCandidate[];
  replays: ReplayFileEntry[];
  loadReplayMetadata: (replayName: string) => ReplayMetadata | null;
  /** When the session ended (its results XML was written), if known. */
  sessionEndMs?: (session: TelemetrySessionCandidate) => number | undefined;
  /** Replay name -> its linked session id, for replays whose session is not among the sessions given. */
  replayOwnerByName?: ReadonlyMap<string, string>;
}

interface Span<T> {
  owner: T;
  startMs: number;
  endMs: number;
}

/**
 * The owner running when the file started: among owners whose span holds the file's timestamp,
 * the one that started last. The 0-lap sessions LMU saves after a session start after its files.
 * Restarted races can retain the same XML start: prefer the first of those sessions that has
 * not ended when recording begins, before considering the end-time slack. This gives files
 * before the restart to the original attempt and files after it to the restarted race.
 * A file with no timestamp goes to its only candidate, if it has exactly one.
 */
function ownerAt<T>(file: DuckDbFileInfo, spans: Span<T>[], accepts: (owner: T) => boolean): T | undefined {
  if (file.timestampEpochMs <= 0) {
    const candidates = spans.filter(span => accepts(span.owner));
    return candidates.length === 1 ? candidates[0].owner : undefined;
  }
  let best: Span<T> | undefined;
  let tied = false;
  for (const span of spans) {
    if (span.startMs <= 0) continue;
    if (file.timestampEpochMs < span.startMs - SLACK_MS || file.timestampEpochMs > span.endMs + SLACK_MS) continue;
    if (best && span.startMs < best.startMs) continue;
    if (!accepts(span.owner)) continue;
    if (best && span.startMs === best.startMs) {
      if (span.endMs === best.endMs) {
        tied = true;
        continue;
      }
      const ended = span.endMs < file.timestampEpochMs;
      const bestEnded = best.endMs < file.timestampEpochMs;
      if (ended !== bestEnded) {
        if (ended) continue;
      } else if (ended ? span.endMs <= best.endMs : span.endMs >= best.endMs) {
        continue;
      }
    }
    best = span;
    tied = false;
  }
  return tied ? undefined : best?.owner;
}

const layoutIdentity = (venue: string, course: string, sceneDesc?: string) => {
  const spec = getCircuitSpecification(venue, course, sceneDesc);
  return Object.prototype.hasOwnProperty.call(CIRCUIT_SPECIFICATIONS, spec.layoutKey)
    ? spec.layoutKey : JSON.stringify([venue, course]);
};

/**
 * Decides the files with no stored match: each goes to the session it was recorded in, else to the
 * replay it was recorded in when that replay has no session with files. A stored match is never
 * revisited.
 */
export function decideTelemetryLinks(input: TelemetryLinkInput): TelemetryLink[] {
  const claimed = new Set(input.stored.filter(row => row.matchedSessionId || row.matchedReplayFilename).map(row => row.filename));
  const sessionsWithFiles = new Set(input.stored.map(row => row.matchedSessionId).filter((id): id is string => Boolean(id)));
  const links: TelemetryLink[] = [];

  const sessionSpans: Span<TelemetrySessionCandidate>[] = input.sessions.map(session => {
    const startMs = sessionEpochMs(session);
    const endMs = input.sessionEndMs?.(session) ?? startMs + DEFAULT_SESSION_MS;
    return { owner: session, startMs, endMs: Math.max(endMs, startMs) };
  });
  const replaySpans: Span<ReplayFileEntry>[] = input.replays.map(replay => ({
    owner: replay,
    startMs: replay.durationSec && replay.durationSec > 0 ? replay.mtimeMs - Math.round(replay.durationSec * 1000) : replay.mtimeMs,
    endMs: replay.mtimeMs,
  }));
  const ownerOfReplay = new Map<string, string>(input.replayOwnerByName ?? []);
  for (const session of input.sessions) {
    if (session.matchingReplayFile) ownerOfReplay.set(session.matchingReplayFile.name, session.id);
  }
  const metadataCache = new Map<string, ReplayMetadata | null>();
  const metadataOf = (name: string) => {
    if (!metadataCache.has(name)) metadataCache.set(name, input.loadReplayMetadata(name));
    return metadataCache.get(name) ?? null;
  };

  const spanEligible = <T>(file: DuckDbFileInfo, span: Span<T>) => file.timestampEpochMs <= 0
    ? true
    : span.startMs > 0 && file.timestampEpochMs >= span.startMs - SLACK_MS && file.timestampEpochMs <= span.endMs + SLACK_MS;

  for (const file of input.files) {
    if (file.enrichmentError || claimed.has(file.filename)) continue;
    let sessionCandidates = sessionSpans;
    let replayCandidates = replaySpans;
    if (!file.trackCourse && isVenueOnlyTrackName(file.trackName)) {
      const eligibleSessions = sessionSpans.filter(span => spanEligible(file, span)
        && findDuckDbForSession([file], span.owner, ANY_DELTA_SEC) !== null);
      const eligibleReplays = replaySpans.filter(span => {
        if (!spanEligible(file, span)) return false;
        const owner = span.owner;
        const owningSession = ownerOfReplay.get(owner.name);
        if (owningSession && sessionsWithFiles.has(owningSession)) return false;
        const metadata = metadataOf(owner.name);
        return metadata !== null && findDuckDbForReplay([file], metadata, owner.mtimeMs, ANY_DELTA_SEC) !== null;
      });
      const replayLayouts = new Set(eligibleReplays.map(span => {
        const metadata = metadataOf(span.owner.name);
        return metadata ? layoutIdentity(metadata.trackVenue || metadata.trackName || '', metadata.trackCourse ?? '', metadata.sceneDesc) : '';
      }));
      const sessionLayouts = new Set(eligibleSessions.map(span => layoutIdentity(span.owner.trackVenue, span.owner.trackCourse)));
      if (replayLayouts.size === 1) {
        const trustedReplayLayout = [...replayLayouts][0];
        sessionCandidates = eligibleSessions.filter(span => layoutIdentity(span.owner.trackVenue, span.owner.trackCourse) === trustedReplayLayout);
        replayCandidates = eligibleReplays.filter(span => {
          const metadata = metadataOf(span.owner.name);
          return metadata && layoutIdentity(metadata.trackVenue || metadata.trackName || '', metadata.trackCourse ?? '', metadata.sceneDesc) === trustedReplayLayout;
        });
      } else if (sessionLayouts.size > 1 || replayLayouts.size > 1 || (sessionLayouts.size && replayLayouts.size && [...sessionLayouts].some(layout => !replayLayouts.has(layout)))) {
        continue;
      }
    }
    const session = ownerAt(file, sessionCandidates, owner => findDuckDbForSession([file], owner, ANY_DELTA_SEC) !== null);
    if (session) {
      links.push({ filename: file.filename, sessionId: session.id, replayName: session.matchingReplayFile?.name ?? null });
      sessionsWithFiles.add(session.id);
      continue;
    }
    const replay = ownerAt(file, replayCandidates, owner => {
      const owningSession = ownerOfReplay.get(owner.name);
      if (owningSession && sessionsWithFiles.has(owningSession)) return false;
      const metadata = metadataOf(owner.name);
      return metadata !== null && findDuckDbForReplay([file], metadata, owner.mtimeMs, ANY_DELTA_SEC) !== null;
    });
    if (replay) {
      const owningSession = ownerOfReplay.get(replay.name);
      links.push({ filename: file.filename, sessionId: owningSession ?? null, replayName: replay.name });
      if (owningSession) sessionsWithFiles.add(owningSession);
    }
  }
  return links;
}

export interface TelemetryLinkSource {
  getTelemetryMetadata(sessionId?: string): TelemetryMetadataRecord[];
  getTelemetryLapCacheFilenames(sessionId?: string): Set<string>;
}

export type SessionRecordingSource = Pick<TelemetryLinkSource, 'getTelemetryMetadata'>;

function byFilename(a: TelemetryMetadataRecord, b: TelemetryMetadataRecord): number {
  return a.filename < b.filename ? -1 : a.filename > b.filename ? 1 : 0;
}

/** Strategy and setup require the original files. Check each just before it opens, after any earlier reads. */
export function* sessionRecordingsOnDisk(source: SessionRecordingSource, sessionId: string) {
  for (const file of source.getTelemetryMetadata(sessionId).toSorted(byFilename)) {
    if (recordingState(file) === 'current') yield file;
  }
}

function add(map: Map<string, TelemetryMetadataRecord[]>, key: string, file: TelemetryMetadataRecord) {
  const files = map.get(key);
  if (files) files.push(file);
  else map.set(key, [file]);
}

/**
 * The stored matches, as every view reads them. A matched file counts only while it can serve
 * telemetry: it is still on disk, or some of its laps are cached.
 */
export class TelemetryLinks {
  private readonly availability = new Map<string, boolean>();

  private constructor(
    private readonly bySession: Map<string, TelemetryMetadataRecord[]>,
    private readonly byReplay: Map<string, TelemetryMetadataRecord[]>,
    private readonly cachedFilenames: Set<string>
  ) {}

  public static load(source: TelemetryLinkSource, sessionId?: string): TelemetryLinks {
    const bySession = new Map<string, TelemetryMetadataRecord[]>();
    const byReplay = new Map<string, TelemetryMetadataRecord[]>();
    for (const row of source.getTelemetryMetadata(sessionId)) {
      if (row.matchedSessionId) add(bySession, row.matchedSessionId, row);
      if (row.matchedReplayFilename) add(byReplay, row.matchedReplayFilename, row);
    }
    // Keep filename order independent of locale. Earlier files own duplicate strategy laps.
    for (const files of [...bySession.values(), ...byReplay.values()]) {
      files.sort(byFilename);
    }
    return new TelemetryLinks(bySession, byReplay, source.getTelemetryLapCacheFilenames(sessionId));
  }

  /** The files explicitly attached to this session, in recording order. */
  public filesForSession(sessionId: string): TelemetryMetadataRecord[] {
    return this.availableOf(this.bySession.get(sessionId));
  }

  /** The files of the session the replay belongs to, else the replay's own files, in recording order. */
  public filesForReplay(replayName: string, owner?: Pick<DetailedSession, 'id'>): TelemetryMetadataRecord[] {
    const own = owner ? this.filesForSession(owner.id) : [];
    return own.length > 0 ? own : this.availableOf(this.byReplay.get(replayName));
  }

  /** The session's main file (the one with the most laps), shown as its telemetry source. */
  public forSession(session: Pick<DetailedSession, 'id'>): string | undefined {
    return this.main(this.filesForSession(session.id));
  }

  /** The replay's main file (the one with the most laps), shown as its telemetry source. */
  public forReplay(replayName: string, owner?: Pick<DetailedSession, 'id'>): string | undefined {
    return this.main(this.filesForReplay(replayName, owner));
  }

  private main(files: TelemetryMetadataRecord[]): string | undefined {
    let best: TelemetryMetadataRecord | undefined;
    for (const file of files) {
      if (!best || file.lapsCount > best.lapsCount) best = file;
    }
    return best?.filename;
  }

  private availableOf(files: TelemetryMetadataRecord[] | undefined): TelemetryMetadataRecord[] {
    return (files ?? []).filter(file => {
      const { filename } = file;
      let available = this.availability.get(filename);
      if (available === undefined) {
        const state = recordingState(file);
        available = state === 'current' || (state === 'missing' && this.cachedFilenames.has(filename));
        this.availability.set(filename, available);
      }
      return available;
    });
  }
}
