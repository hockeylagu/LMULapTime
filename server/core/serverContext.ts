import { formatCacheSyncLog } from './cacheSyncLog.js';
import fs from 'fs';
import { randomUUID } from 'node:crypto';
import { FileIngestWorker } from './ingest/fileIngestWorkerClient.js';
import { SessionReconciler } from './ingest/sessionReconciler.js';
import type { ReplayIngestJob } from '../../shared/types/index.js';
import path from 'path';
import { LmuParser } from '../sessions/parser.js';
import { DetailedSession, ReferenceBenchmarkDiff, ReferenceLaptimeRefreshStatus, ReplayScanStatus, ScanStatus, SessionScanStatus } from '../../shared/types/index.js';

import type { GameFolders } from '../gameFolders/gameInstall.js';
import { saveFolders, savedPlayerName, savePlayerName } from '../gameFolders/savedFolders.js';
import { SessionDatabase } from './db.js';
import { TelemetryCatalog } from '../telemetry/telemetryCatalog.js';
import { ReplayRecordingService } from '../replay/replayRecordingService.js';
import { pumpScanInBackground, startedScanStatus } from './backgroundScan.js';
import { TypedEmitter } from './typedEmitter.js';
import { refreshReplayCorners } from '../corners/sequenceMapService.js';
import { refreshReplayRoadWater } from '../replay/roadWaterBuild.js';

export interface ServerContextOptions {
  resultsDir: string;
  replaysDir: string;
  telemetryDir: string;
  /** The game's setup files folder (`UserData/player/Settings`): optional, changed in Settings, read when asked; a missing folder lists nothing. */
  settingsDir: string;
  /** Where the game was found: folders chosen elsewhere are remembered. The start folders when not given. */
  detectedFolders?: GameFolders;
  parser: LmuParser;
  sessionDb: SessionDatabase;
  telemetryCatalog: TelemetryCatalog;
  replayRecordings: ReplayRecordingService;
}

export class ServerContext {
  private currentResultsDir: string;
  private currentReplaysDir: string;
  private currentTelemetryDir: string;
  private currentSettingsDir: string;
  private parser: LmuParser;
  private readonly replayJobs = new Map<string, ReplayIngestJob>();
  private pendingSessionRefresh = false;
  private pendingForcedSessionReparse = false;
  private pendingPostSessionDiscovery = false;
  // A replay sync asked for while the replay links were being reconciled.
  private pendingReplaySync = false;
  private projectionBackfillStarted = false;
  private sessionProjectionBackfill = { running: false, processed: 0, total: 0, failed: 0, currentSessionId: null as string | null, startedAt: null as string | null, finishedAt: null as string | null, error: null as string | null };
  // A manual refresh asked the next replay sync to try again the replays that failed MAX_DECODE_ATTEMPTS times.
  private retryFailedReplays = false;
  private readonly instanceId = randomUUID();
  // A game session is loaded (live dashboard): LMU may be writing its files, so no scan starts until it ends.
  private liveSessionLoaded = false;
  // Replay and telemetry scans asked for while a game session is loaded (a held session refresh is pendingSessionRefresh).
  private heldReplaySync = false;
  private heldTelemetryScan = false;
  private scanBusy = false;
  private scanStatusTimer: NodeJS.Timeout | null = null;
  private lastScanStatusPublishedAt = 0;
  /** `scan-started` / `scan-finished` for scan lifecycle, `scan-status` for live snapshots (`GET /api/events`). */
  public readonly events = new TypedEmitter<{ 'scan-started': []; 'scan-finished': []; 'scan-status': [ScanStatus] }>();

  private readonly reconciler: SessionReconciler;
  private replayScanStatus: ReplayScanStatus = {
    running: false,
    processed: 0,
    total: 0,
    currentFile: null,
    currentStage: null,
    filePercent: null,
    startedAt: null,
    finishedAt: null,
    result: null,
    error: null,
  };
  private sessionScanStatus: SessionScanStatus = {
    running: false,
    currentStage: null,
    filePercent: null,
    startedAt: null,
    finishedAt: null,
    result: null,
    error: null,
  };
  private referenceLaptimeRefreshStatus: ReferenceLaptimeRefreshStatus = {
    started: false,
    running: false,
    checked: false,
    completedAt: null,
    refreshed: false,
    diff: null,
    error: null,
  };

  public constructor(private readonly options: ServerContextOptions) {
    this.currentResultsDir = options.resultsDir;
    this.currentReplaysDir = options.replaysDir;
    this.currentTelemetryDir = options.telemetryDir;
    this.currentSettingsDir = options.settingsDir;
    this.parser = options.parser;
    this.reconciler = new SessionReconciler(options.sessionDb);
    options.sessionDb.reconcileReplayPlayerOwnership(this.parser.configuredPlayerName);
    this.reconciler.configureReplayLookup(this.parser);
  }

  public get sessionDb(): SessionDatabase { return this.options.sessionDb; }
  public get telemetryCatalog(): TelemetryCatalog { return this.options.telemetryCatalog; }
  public get replayRecordings(): ReplayRecordingService { return this.options.replayRecordings; }
  public get resultsDir(): string { return this.currentResultsDir; }
  public get replaysDir(): string { return this.currentReplaysDir; }
  public get telemetryDir(): string { return this.currentTelemetryDir; }
  public get settingsDir(): string { return this.currentSettingsDir; }
  public get currentParser(): LmuParser { return this.parser; }

  /**
   * While a game session is loaded no scan starts: what was asked
   * for is queued by kind (`holdForLiveSession`) and runs when the session has ended (`runHeldScans`).
   * Held work is not published as scan activity, so pages do not poll for it during the session.
   */
  public setLiveSessionLoaded(loaded: boolean): void {
    if (this.liveSessionLoaded === loaded) return;
    this.liveSessionLoaded = loaded;
    if (!loaded) this.runHeldScans();
    this.publishScanActivity();
  }

  private isScanBusy(): boolean {
    // Work held for a game session is not activity: nothing runs until the session ends.
    const queued = !this.liveSessionLoaded && this.pendingSessionRefresh;
    return this.hasActiveFileScan() || queued;
  }

  /** Emits `scan-started` / `scan-finished` when the app goes from idle to busy and back. Called wherever that can change. */
  private publishScanActivity(): void {
    const busy = this.isScanBusy();
    this.publishScanStatus(true);
    if (busy === this.scanBusy) return;
    this.scanBusy = busy;
    if (busy) this.events.emit('scan-started');
    else this.events.emit('scan-finished');
  }

  /** Pushes a `ScanStatus` snapshot to connected SSE clients; immediate for state changes, throttled for progress ticks. */
  private publishScanStatus(immediate = false): void {
    if (!this.events.hasListeners('scan-status')) return;
    const now = Date.now();
    const minIntervalMs = 150;
    if (immediate || now - this.lastScanStatusPublishedAt >= minIntervalMs) {
      if (this.scanStatusTimer) {
        clearTimeout(this.scanStatusTimer);
        this.scanStatusTimer = null;
      }
      this.lastScanStatusPublishedAt = now;
      this.events.emit('scan-status', this.getScanStatus());
      return;
    }
    if (!this.scanStatusTimer) {
      this.scanStatusTimer = setTimeout(() => {
        this.scanStatusTimer = null;
        if (!this.events.hasListeners('scan-status')) return;
        this.lastScanStatusPublishedAt = Date.now();
        this.events.emit('scan-status', this.getScanStatus());
      }, minIntervalMs - (now - this.lastScanStatusPublishedAt));
      this.scanStatusTimer.unref();
    }
  }

  /**
   * Changes the given folders and driver name and remembers them for the next start. A folder that does not exist is left
   * out, unless `allowMissing`: the game makes some of its folders only when it first writes to them.
   */
  public configureDirectories(values: { resultsDir?: unknown; replaysDir?: unknown; telemetryDir?: unknown; settingsDir?: unknown; playerName?: unknown },
    { allowMissing = false } = {}): boolean {
    if (this.hasActiveFileScan()) return false;

    const usable = (folder: unknown): folder is string => typeof folder === 'string' && (allowMissing || fs.existsSync(folder));
    if (usable(values.resultsDir)) this.currentResultsDir = values.resultsDir;
    if (usable(values.replaysDir)) this.currentReplaysDir = values.replaysDir;
    if (usable(values.telemetryDir)) {
      const telemetryDirectoryChanged = path.normalize(values.telemetryDir).toLowerCase() !== path.normalize(this.currentTelemetryDir).toLowerCase();
      if (telemetryDirectoryChanged) {
        this.sessionDb.clearTelemetryCache();
        this.telemetryCatalog.clear();
      }
      this.currentTelemetryDir = values.telemetryDir;
    }

    // Setup files are read when a page asks, so this folder needs no scan.
    if (usable(values.settingsDir)) this.currentSettingsDir = values.settingsDir;
    saveFolders(this.sessionDb, { resultsDir: this.currentResultsDir, replaysDir: this.currentReplaysDir,
      telemetryDir: this.currentTelemetryDir, settingsDir: this.currentSettingsDir }, this.options.detectedFolders ?? this.options);

    this.parser = new LmuParser(this.currentReplaysDir, this.currentResultsDir, { indexReplays: false, readReplayMetadata: false });
    const detectedName = this.parser.configuredPlayerName;
    const typedName = typeof values.playerName === 'string' ? values.playerName.trim() : null;
    if (typedName !== null) savePlayerName(this.sessionDb, typedName, detectedName);
    this.parser.configuredPlayerName = (typedName ?? savedPlayerName(this.sessionDb)) || detectedName;
    this.sessionDb.reconcileReplayPlayerOwnership(this.parser.configuredPlayerName);
    this.reconciler.configureReplayLookup(this.parser);
    return true;
  }

  public hasActiveFileScan(): boolean {
    return this.sessionScanStatus.running || this.replayScanStatus.running || this.telemetryCatalog.getScanStatus().running ||
      this.reconciler.isReconciling;
  }

  public get serverInstanceId(): string { return this.instanceId; }

  public enrichSessionsWithTelemetry(sessions: DetailedSession[]): void {
    this.reconciler.enrichSessionsWithTelemetry(sessions, this.parser);
  }

  public requestSessionRefresh(forceReparse = false): void {
    const started = this.runSessionSyncInBackground(forceReparse);
    if (!started) {
      this.pendingSessionRefresh = true;
      this.pendingForcedSessionReparse ||= forceReparse;
      this.publishScanActivity();
    }
  }

  private startSessionProjectionBackfill(): void {
    if (this.projectionBackfillStarted) return;
    this.projectionBackfillStarted = true;
    const status = this.sessionProjectionBackfill;
    status.running = true;
    status.startedAt = new Date().toISOString();
    status.total = this.sessionDb.getSessionsCount();
    const finish = (error?: unknown) => {
      status.running = false;
      status.currentSessionId = null;
      status.finishedAt = new Date().toISOString();
      if (error !== undefined) status.error = error instanceof Error ? error.message : typeof error === 'string' ? error : 'Unknown error';
      if (this.pendingPostSessionDiscovery) {
        this.pendingPostSessionDiscovery = false;
        this.runReplaySyncInBackground();
        this.runTelemetryScanInBackground();
      }
    };
    const runBatch = () => {
      try {
        const batch = this.sessionDb.backfillSessionSummaryBatch(10);
        status.processed += batch.processed;
        status.failed += batch.failed.length;
        // A session that cannot be summarized is left out of history views (projection_error), not retried here.
        for (const failure of batch.failed) console.warn(`[Session Summaries] ${failure.id} left out of history views:`, failure.error);
        if (batch.processed === 10) {
          setImmediate(runBatch);
          return;
        }
        finish();
      } catch (error: unknown) {
        finish(error);
      }
    };
    setImmediate(runBatch);
  }

  public reconcileSessionReplayLinks(): Promise<void> {
    return this.reconciler.reconcileSessionReplayLinks(this.parser, () => {
      if (this.pendingReplaySync) {
        this.pendingReplaySync = false;
        this.runReplaySyncInBackground();
      }
    });
  }

  public runReplaySyncInBackground(): boolean {
    if (this.liveSessionLoaded) return this.holdForLiveSession('replay');
    if (this.replayScanStatus.running) return false;
    if (this.reconciler.isReplayReconciling) {
      // Runs when the reconciliation ends: a session scan finishing meanwhile must not lose it.
      this.pendingReplaySync = true;
      return false;
    }
    const retryFailed = this.retryFailedReplays;
    this.retryFailedReplays = false;
    this.replayScanStatus = startedScanStatus();
    const replaysDir = this.currentReplaysDir;
    this.replayJobs.clear();
    const iterator = this.sessionDb.syncReplaysAsyncIterator(replaysDir, {
      playerName: this.parser.configuredPlayerName,
      retryFailed,
      onMetadataReady: async () => {
        await this.reconcileSessionReplayLinks();
        return this.sessionDb.getStoredRecordingNames();
      },
      onReplayState: job => { this.replayJobs.set(job.name, job); this.publishScanStatus(true); },
      onReplayStored: async (filename, metadata, filePath) => {
        try {
          const outcome = await refreshReplayCorners(this.sessionDb, filename, metadata);
          if (outcome.status === 'skipped') console.log(`Corner passes not built for ${filename}: ${outcome.reason}`);
        } catch (error) {
          console.error(`Corner passes failed for ${filename}:`, error);
        }
        try {
          const outcome = await refreshReplayRoadWater(this.sessionDb.getDb(), filename, filePath, metadata);
          if (outcome.status === 'skipped') console.log(`Road water not built for ${filename}: ${outcome.reason}`);
        } catch (error) {
          console.error(`Road water failed for ${filename}:`, error);
        }
      },
    });
    pumpScanInBackground(iterator, this.replayScanStatus, outcome => {
      void (async () => {
        if ('result' in outcome) {
          console.log(formatCacheSyncLog('replays', replaysDir, outcome.result));
          try {
            await this.reconcileSessionReplayLinks();
          } catch (err) {
            console.warn('[ServerContext] Error enriching sessions after replay sync:', err);
          }
        } else {
          console.warn('[SQLite Cache] Replay sync warning:', outcome.error);
        }
        this.runPendingSessionRefresh();
        this.publishScanActivity();
      })();
    }, () => this.publishScanStatus());
    this.publishScanActivity();
    return true;
  }

  /**
   * Queues a scan asked for while a game session is loaded, by kind: a held replay or telemetry scan runs alone
   * when the session ends, not as a full session refresh. Always false: nothing started.
   */
  private holdForLiveSession(kind: 'session' | 'replay' | 'telemetry', forceReparse = false): false {
    if (kind === 'session') {
      this.pendingSessionRefresh = true;
      this.pendingForcedSessionReparse ||= forceReparse;
    } else if (kind === 'replay') {
      this.heldReplaySync = true;
    } else {
      this.heldTelemetryScan = true;
    }
    return false;
  }

  /** The session ended: a held session refresh covers the replay and telemetry scans after it; otherwise those run alone. */
  private runHeldScans(): void {
    const replay = this.heldReplaySync;
    const telemetry = this.heldTelemetryScan;
    this.heldReplaySync = false;
    this.heldTelemetryScan = false;
    if (this.runPendingSessionRefresh()) return;
    if (this.pendingSessionRefresh) {
      // A scan still running finishes first; the refresh it then runs brings the replays and telemetry along.
      return;
    }
    if (replay) this.runReplaySyncInBackground();
    if (telemetry) this.runTelemetryScanInBackground();
  }

  private runPendingSessionRefresh(): boolean {
    if (!this.pendingSessionRefresh || this.liveSessionLoaded) return false;
    const forceReparse = this.pendingForcedSessionReparse;
    this.pendingSessionRefresh = false;
    this.pendingForcedSessionReparse = false;
    if (this.hasActiveFileScan()) {
      this.pendingSessionRefresh = true;
      this.pendingForcedSessionReparse = forceReparse;
      return false;
    }
    if (this.runSessionSyncInBackground(forceReparse)) return true;
    this.pendingSessionRefresh = true;
    this.pendingForcedSessionReparse = forceReparse;
    return false;
  }

  /**
   * `retryFailedReplays` (a manual refresh) makes the replay sync that follows decode again the replays
   * that failed MAX_DECODE_ATTEMPTS times; a server start leaves them alone. The request is kept when a
   * scan is already running, for the replay sync that follows it.
   */
  public runSessionSyncInBackground(forceReparse = false, retryFailedReplays = false): boolean {
    if (retryFailedReplays) this.retryFailedReplays = true;
    if (this.liveSessionLoaded) return this.holdForLiveSession('session', forceReparse);
    if (this.hasActiveFileScan()) return false;
    const status: SessionScanStatus = startedScanStatus();
    this.sessionScanStatus = status;
    const resultsDir = this.currentResultsDir;
    const parser = this.parser;
    const worker = new FileIngestWorker();
    const iterator = this.sessionDb.syncSessionsAsyncIterator(resultsDir, {
      setReplayLookup: lookup => parser.setReplayLookup(lookup),
      parseSessionXml: filePath => parser.parseSessionXml(filePath),
      parseSessionXmlAsync: filePath => worker.parseXml(filePath, parser.configuredPlayerName, []),
    }, forceReparse);
    pumpScanInBackground(iterator, status, outcome => {
      void worker.close();
      if ('result' in outcome) {
        console.log(formatCacheSyncLog('XML sessions', resultsDir, outcome.result));
      } else {
        console.warn('[SQLite Cache] Initial sync warning:', outcome.error);
      }
      // Replays are matched against the sessions: their sync always follows.
      if (!this.runPendingSessionRefresh()) {
        if (this.sessionProjectionBackfill.running) this.pendingPostSessionDiscovery = true;
        else { this.runReplaySyncInBackground(); this.runTelemetryScanInBackground(); }
      }
      this.publishScanActivity();
    }, () => this.publishScanStatus());
    this.publishScanActivity();
    return true;
  }

  /**
   * Scans the DuckDB folder for new and changed files (at start, on Refresh, after a folder change),
   * then matches them to the sessions. A scan already running on the folder is joined.
   */
  public runTelemetryScanInBackground(): void {
    if (typeof this.telemetryCatalog?.refresh !== 'function') return;
    if (this.liveSessionLoaded) {
      this.holdForLiveSession('telemetry');
      return;
    }
    const telemetryDir = this.currentTelemetryDir;
    void this.telemetryCatalog.refresh(telemetryDir).then(async (count) => {
      const result = this.telemetryCatalog.getScanStatus().result;
      console.log(formatCacheSyncLog('telemetry DuckDB files', telemetryDir, {
        total: count, added: result?.added ?? 0, updated: result?.updated ?? 0,
      }));
      await this.reconciler.reconcileTelemetryOwnership();
    }).catch((error: unknown) => {
      // The catalog records the failure as an ingest error.
      console.warn('[SQLite Cache] Telemetry scan warning:', error);
    }).finally(() => {
      this.runPendingSessionRefresh();
      this.publishScanActivity();
    });
    this.publishScanActivity();
  }

  public runInitialSessionSyncInBackground(): void {
    this.startSessionProjectionBackfill();
    this.runSessionSyncInBackground();
  }

  public runReferenceLaptimeRefreshInBackground(
    refresh: () => Promise<{ refreshed: boolean; diff: ReferenceBenchmarkDiff | null }>
  ): void {
    if (this.referenceLaptimeRefreshStatus.started) return;
    this.referenceLaptimeRefreshStatus = {
      started: true,
      running: true,
      checked: false,
      completedAt: null,
      refreshed: false,
      diff: null,
      error: null,
    };

    setImmediate(() => {
      void refresh()
        .then((result) => {
          this.referenceLaptimeRefreshStatus.refreshed = result.refreshed;
          this.referenceLaptimeRefreshStatus.diff = result.diff;
        })
        .catch((error: unknown) => {
          this.referenceLaptimeRefreshStatus.error = error instanceof Error ? error.message : String(error);
          console.warn('[Reference Laptimes] Startup refresh warning:', error);
        })
        .finally(() => {
          // Before completion is published, so the clients' refetch sees the new ratings.
          this.refreshBenchmarkDiffImpacts();
          this.referenceLaptimeRefreshStatus.running = false;
          this.referenceLaptimeRefreshStatus.checked = true;
          this.referenceLaptimeRefreshStatus.completedAt = new Date().toISOString();
          this.publishScanStatus(true);
        });
    });
  }

  public refreshBenchmarkDiffImpacts(): void {
    this.reconciler.refreshBenchmarkDiffImpacts();
  }

  public getReplayScanStatus(): ReplayScanStatus { return this.replayScanStatus; }

  public getScanStatus(): ScanStatus {
    const telemetryScan = this.telemetryCatalog.getScanStatus();
    const allComplete = !this.pendingSessionRefresh && !this.replayScanStatus.running && !this.sessionScanStatus.running &&
      !telemetryScan.running && !this.sessionProjectionBackfill.running && !this.reconciler.isReconciling;
    const allCached =
      allComplete && ![...this.replayJobs.values()].some(job => job.status === 'failed') && !this.replayScanStatus.error && !this.sessionScanStatus.error && !telemetryScan.error &&
      (this.replayScanStatus.result?.added === 0 && this.replayScanStatus.result?.updated === 0) &&
      (this.sessionScanStatus.result?.added === 0 && this.sessionScanStatus.result?.updated === 0);

    const jobs = new Map(this.replayJobs);
    const activeFile = this.replayScanStatus.running ? this.replayScanStatus.currentFile : null;
    if (activeFile) jobs.set(activeFile, { ...jobs.get(activeFile), name: activeFile, status: 'processing' });
    const owners = this.sessionDb.getRecordingOwners([...jobs.keys()]);
    const sessionReplayJobs = [...jobs.values()].flatMap(({ name, ...job }) => {
      const sessionId = owners.get(name);
      if (!sessionId) return [];
      return [{ ...job, sessionId, stage: this.replayScanStatus.currentFile === name ? this.replayScanStatus.currentStage : null,
        filePercent: this.replayScanStatus.currentFile === name ? this.replayScanStatus.filePercent : null }];
    });

    return {
      // Includes the process identity: a restarted server cannot reuse the previous revision.
      dataRevision: [this.instanceId, this.sessionDb.getSessionRevision(),
        this.sessionDb.getReplayMetadataRevision(),
        this.sessionDb.getTelemetryMetadataRevision()].join(':'),
      ...this.replayScanStatus,
      replayJobs: [...this.replayJobs.values()],
      sessionReplayJobs,
      refreshQueued: this.pendingSessionRefresh || this.heldReplaySync || this.heldTelemetryScan,
      heldForLiveSession: this.liveSessionLoaded,
      sessionScan: this.sessionScanStatus,
      sessionProjectionBackfill: this.sessionProjectionBackfill,
      telemetryScan,
      referenceLaptimes: this.referenceLaptimeRefreshStatus,
      allComplete,
      allCached,
    };
  }
}
