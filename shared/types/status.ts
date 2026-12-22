import type { DataPluginStatus } from './dataPlugin.js';
import type { ReferenceBenchmarkDiff } from './reference.js';

export interface AppStatus {
  /** Unique for one server process; changes when the local server restarts. */
  serverInstanceId?: string;
  dataPlugin?: { revision: string; state?: DataPluginStatus['state'] };
  /** The game's `UserData` the results are read from; null when it was not found or results come from another folder. */
  gameFolder?: string | null;
  resultsDir: string;
  resultsExist: boolean;
  replaysDir: string;
  replaysExist: boolean;
  telemetryDir?: string;
  telemetryExist?: boolean;
  /** The game's Settings folder with the car setups; optional, never required. */
  settingsDir?: string;
  settingsExist?: boolean;
  playerName?: string;
  sessionsCount: number;
  referenceLaptimes?: {
    lastUpdated: string | null;
    entriesCount: number;
    lastUpdateDiff?: ReferenceBenchmarkDiff | null;
  };
  sqliteCache?: {
    sessionsCount: number;
    lastSyncedAt: string | null;
    dbSizeBytes: number;
    telemetryFilesCount?: number;
    /** Available supplemental live DuckDB recordings, including unlinked sessions. */
    liveTelemetryFilesCount?: number;
  };
}

export interface ReplayScanStatus {
  running: boolean;
  processed: number;
  total: number;
  currentFile: string | null;
  currentStage?: string | null;
  filePercent?: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  result: { added: number; updated: number; skipped: number; total: number; lastSyncedAt: string; interrupted: boolean } | null;
  error: string | null;
}

export interface SessionScanStatus {
  running: boolean;
  processed?: number;
  total?: number;
  currentFile?: string | null;
  currentStage?: string | null;
  filePercent?: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  result: { added: number; updated: number; total: number; lastSyncedAt: string } | null;
  error: string | null;
}

export interface TelemetryScanStatus {
  running: boolean;
  processed: number;
  total: number;
  currentFile: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  result: { added: number; updated: number; cached: number; total: number } | null;
  error: string | null;
}

export interface ReferenceLaptimeRefreshStatus {
  started: boolean;
  running: boolean;
  checked: boolean;
  completedAt: string | null;
  refreshed: boolean;
  diff: ReferenceBenchmarkDiff | null;
  error: string | null;
}

export interface ReplayIngestJob {
  name: string;
  status: 'queued' | 'processing' | 'ready' | 'failed';
  error?: string;
  /** A valid primary/default trajectory is cached for the current file and parser version. */
  playable?: boolean;
}

/** Session-facing recording status; filenames remain in the ingestion diagnostics only. */
export interface SessionReplayJob extends Omit<ReplayIngestJob, 'name'> {
  sessionId: string;
  stage?: string | null;
  filePercent?: number | null;
}

export interface ScanStatus extends ReplayScanStatus {
  sessionReplayJobs?: SessionReplayJob[];
  replayJobs?: ReplayIngestJob[];
  refreshQueued?: boolean;
  /** A game session is loaded (live dashboard): scans wait until it ends. */
  heldForLiveSession?: boolean;
  /** Changes when session data, replay metadata or telemetry links change, including on restart. */
  dataRevision?: string;
  sessionScan: SessionScanStatus;
  sessionProjectionBackfill?: { running: boolean; processed: number; failed: number; total: number; currentSessionId: string | null; startedAt: string | null; finishedAt: string | null; error: string | null };
  telemetryScan?: TelemetryScanStatus;
  referenceLaptimes: ReferenceLaptimeRefreshStatus;
  allComplete?: boolean;
  allCached?: boolean;
}
/** Desktop-local preference used by the native Windows tray. */
export interface DesktopBrowserSettings {
  supported: boolean;
  monitor: string;
  monitors: { id: string; width: number; height: number; primary: boolean }[];
}
