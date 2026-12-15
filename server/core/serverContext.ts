import { formatCacheSyncLog } from './cacheSyncLog.js';
import fs from 'fs';
import { randomUUID } from 'node:crypto';
import { FileIngestWorker } from './ingest/fileIngestWorkerClient.js';
import type { ReplayIngestJob } from '../../shared/types/index.js';
import path from 'path';
import { LmuParser } from '../sessions/parser.js';
import type { ReplayFileEntry } from '../sessions/sessionXmlTypes.js';

import { SessionReplayLinks } from '../sessions/sessionReplayLinks.js';
import { DetailedSession, ReferenceBenchmarkDiff, ReferenceLaptimeRefreshStatus, ReplayScanStatus, ScanStatus, SessionScanStatus } from '../../shared/types/index.js';

import { SessionDatabase } from './db.js';
import {
  decideTelemetryLinks, TELEMETRY_LINK_RULE, TelemetryLinks, telemetryCandidateWindow, telemetryFileChunks, type TelemetryLinkInput,
} from '../telemetry/telemetryLinks.js';
import type { TelemetrySessionCandidate } from '../telemetry/telemetryMatcher.js';
import type { TelemetryLink } from './dbTelemetryStore.js';
import { TelemetryCatalog } from '../telemetry/telemetryCatalog.js';
import { ReplayRecordingService } from '../replay/replayRecordingService.js';
import { pumpScanInBackground, startedScanStatus } from './backgroundScan.js';
import { TypedEmitter } from './typedEmitter.js';
import { replaceCachedLastUpdateDiff } from '../benchmarks/referenceLaptimes.js';
import { BENCHMARK_IMPACT_RULE, enrichBenchmarkDiffWithCompactImpact } from '../benchmarks/benchmarkImpact.js';
import { setImmediate as yieldToEventLoop } from 'node:timers/promises';
import { startYieldSlice } from './yieldSlice.js';
import { refreshReplayCorners } from '../corners/sequenceMapService.js';
import { refreshReplayRoadWater } from '../replay/roadWaterBuild.js';

/** When the replay links were last reconciled (cache_metadata): later changes are the next candidates. */
const REPLAY_LINKS_RECONCILED_AT = 'replay_links_reconciled_at';
const REPLAY_LINKS_RULE_VERSION = 'replay_links_rule_version';
const REPLAY_LINKS_RULE = 'exact-layout-type-time-v2';

export interface ServerContextOptions {
  resultsDir: string;
  replaysDir: string;
  telemetryDir: string;
  /** The game's setup files folder (`UserData/player/Settings`): optional, changed in Settings, read when asked; a missing folder lists nothing. */
  settingsDir: string;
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
  private sessionReplayReconciliationRunning = false;
  private telemetryOwnershipReconciliationRunning = false;
  private sessionReplayReconciliation: Promise<void> | null = null;
  private telemetryOwnershipReconciliation: Promise<void> | null = null;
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

  private readonly replayLinks: SessionReplayLinks;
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
    this.replayLinks = new SessionReplayLinks(options.sessionDb);
    options.sessionDb.reconcileReplayPlayerOwnership(this.parser.configuredPlayerName);
    this.configureReplayLookup();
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

  public configureDirectories(values: { resultsDir?: unknown; replaysDir?: unknown; telemetryDir?: unknown; settingsDir?: unknown; playerName?: unknown }): boolean {
    if (this.hasActiveFileScan()) return false;

    if (typeof values.resultsDir === 'string' && fs.existsSync(values.resultsDir)) this.currentResultsDir = values.resultsDir;
    if (typeof values.replaysDir === 'string' && fs.existsSync(values.replaysDir)) this.currentReplaysDir = values.replaysDir;
    if (typeof values.telemetryDir === 'string' && fs.existsSync(values.telemetryDir)) {
      const telemetryDirectoryChanged = path.normalize(values.telemetryDir).toLowerCase() !== path.normalize(this.currentTelemetryDir).toLowerCase();
      if (telemetryDirectoryChanged) {
        this.sessionDb.clearTelemetryCache();
        this.telemetryCatalog.clear();
      }
      this.currentTelemetryDir = values.telemetryDir;
      this.sessionDb.setMetadata('telemetry_dir', this.currentTelemetryDir);
    }

    // Setup files are read when a page asks, so this folder needs no scan.
    if (typeof values.settingsDir === 'string' && fs.existsSync(values.settingsDir)) this.currentSettingsDir = values.settingsDir;

    this.parser = new LmuParser(this.currentReplaysDir, this.currentResultsDir, { indexReplays: false, readReplayMetadata: false });
    if (typeof values.playerName === 'string' && values.playerName.trim()) {
      this.parser.configuredPlayerName = values.playerName.trim();
    }
    this.sessionDb.reconcileReplayPlayerOwnership(this.parser.configuredPlayerName);
    this.configureReplayLookup();
    return true;
  }

  public hasActiveFileScan(): boolean {
    return this.sessionScanStatus.running || this.replayScanStatus.running || this.telemetryCatalog.getScanStatus().running ||
      this.sessionReplayReconciliationRunning || this.telemetryOwnershipReconciliationRunning;
  }

  private configureReplayLookup(): void {
    this.parser.setReplayLookup(target => this.sessionDb.getReplayMatchingEntries(target));
  }

  public get serverInstanceId(): string { return this.instanceId; }

  private replayByName() {
    return { get: (name: string) => this.sessionDb.getReplayMatchingEntry(name) };
  }

  /**
   * Links the replays and decides the DuckDB owners of `sessions`, then stores each one's main
   * file on its row (applySessionTelemetry), so reads never consult the telemetry catalog.
   */
  public enrichSessionsWithTelemetry(sessions: DetailedSession[]): void {
    try {
      this.configureReplayLookup();
      this.replayLinks.linkSessions(sessions, this.parser, this.replayByName());
      this.resetTelemetryLinksIfRuleChanged();
      const catalog = { files: this.sessionDb.getTelemetryFiles(), stored: this.sessionDb.getTelemetryMetadata() };
      this.storeNewTelemetryLinks(sessions, this.sessionDb.getReplayMatchingEntries(), catalog);
      for (const session of sessions) this.applySessionTelemetry(session);
    } catch (error) {
      console.warn('[Telemetry Matcher] Error enriching sessions with DuckDB telemetry:', error);
    }
  }

  /** Sets the session's main DuckDB file from the stored ownership, and stores it when it changed. */
  private applySessionTelemetry(session: DetailedSession): void {
    const filename = TelemetryLinks.load(this.sessionDb, session.id).forSession(session);
    if (filename) session.duckdbFilename = filename;
    else delete session.duckdbFilename;
    this.sessionDb.updateSessionTelemetryFile(session.id, filename);
  }

  /** Persist the main file for an owner without hydrating its laps, events, or driver history. */
  private applySessionTelemetryById(sessionId: string): void {
    const filename = TelemetryLinks.load(this.sessionDb, sessionId).forSession({ id: sessionId });
    this.sessionDb.updateSessionTelemetryFile(sessionId, filename);
  }

  private resetTelemetryLinksIfRuleChanged(): void {
    if (this.sessionDb.resetTelemetryLinksForRule(TELEMETRY_LINK_RULE)) {
      console.log('[Telemetry Matcher] Stored telemetry matches cleared to be decided again: each file goes to the session it was recorded in');
    }
  }

  /**
   * Decides the DuckDB matches of `catalog.files` that have none yet and stores them. Matches are
   * decided once: a stored match is only read afterwards. `catalog.stored` is updated in place so
   * later decisions in the same run see the ownership just committed.
   */
  private storeNewTelemetryLinks(sessions: TelemetrySessionCandidate[], replays: ReplayFileEntry[],
    catalog: Pick<TelemetryLinkInput, 'files' | 'stored'>, replayOwnerByName?: ReadonlyMap<string, string>): TelemetryLink[] {
    const links = decideTelemetryLinks({
      sessionEndMs: session => this.replayLinks.xmlMtime(session),
      ...catalog,
      sessions,
      replays,
      replayOwnerByName,
      loadReplayMetadata: replayName => this.sessionDb.getStoredReplayMetadata(replayName),
    });
    this.sessionDb.linkTelemetryFiles(links, catalog.files);
    const storedByName = new Map(catalog.stored.map(row => [row.filename, row] as const));
    for (const link of links) {
      const row = storedByName.get(link.filename);
      if (row) { row.matchedSessionId = link.sessionId; row.matchedReplayFilename = link.replayName; }
    }
    return links;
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

  /**
   * Links and re-checks the replay links of the sessions a scan could have changed: rows written
   * and replays stored since the last reconciliation (dbReconciliationStore), ten at a time. The
   * first run after an upgrade or a cache clear has no stamp and checks every session once.
   */
  public reconcileSessionReplayLinks(): Promise<void> {
    if (this.sessionReplayReconciliation) return this.sessionReplayReconciliation;
    this.sessionReplayReconciliationRunning = true;
    const task = (async () => {
      const startedAt = Date.now();
      const priorRule = this.sessionDb.getMetadata(REPLAY_LINKS_RULE_VERSION);
      const since = priorRule === REPLAY_LINKS_RULE
        ? Number(this.sessionDb.getMetadata(REPLAY_LINKS_RECONCILED_AT) ?? 0) : 0;
      this.configureReplayLookup();
      const replaysByName = this.replayByName();
      const ids = this.sessionDb.getReplayReconciliationCandidateIds(since);
      const sliceUsed = startYieldSlice();
      for (let i = 0; i < ids.length; i += 10) {
        this.replayLinks.linkSessions(this.sessionDb.getSessionsByIds(ids.slice(i, i + 10)), this.parser, replaysByName);
        // oxlint-disable-next-line eslint/no-await-in-loop -- Gives HTTP and SSE a turn once a slice of session links is used up.
        if (sliceUsed()) await yieldToEventLoop();
      }
      // Rows written during this run carry a later stamp and are checked again next time.
      this.sessionDb.setMetadata(REPLAY_LINKS_RECONCILED_AT, String(startedAt));
      this.sessionDb.setMetadata(REPLAY_LINKS_RULE_VERSION, REPLAY_LINKS_RULE);
    })().finally(() => {
      this.sessionReplayReconciliationRunning = false;
      this.sessionReplayReconciliation = null;
      if (this.pendingReplaySync) {
        this.pendingReplaySync = false;
        this.runReplaySyncInBackground();
      }
    });
    this.sessionReplayReconciliation = task;
    return task;
  }

  public runReplaySyncInBackground(): boolean {
    if (this.liveSessionLoaded) return this.holdForLiveSession('replay');
    if (this.replayScanStatus.running) return false;
    if (this.sessionReplayReconciliationRunning) {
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
      await this.reconcileTelemetryOwnership();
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

  /**
   * Decides the owners of DuckDB files that have none, from the sessions and replays recorded
   * around each file (indexed time windows), never from the whole history. Files are taken in
   * time order, in small chunks loaded with every candidate their files could belong to; then the
   * sessions that gained files store their main file. A file without a recording time has no
   * window and stays unattached.
   */
  private reconcileTelemetryOwnership(): Promise<void> {
    if (this.telemetryOwnershipReconciliation) return this.telemetryOwnershipReconciliation;
    this.telemetryOwnershipReconciliationRunning = true;
    const task = (async () => {
      this.resetTelemetryLinksIfRuleChanged();
      const catalog = { files: this.sessionDb.getTelemetryFiles(), stored: this.sessionDb.getTelemetryMetadata() };
      const claimed = new Set(catalog.stored.filter(row => row.matchedSessionId || row.matchedReplayFilename).map(row => row.filename));
      const pending = catalog.files.filter(file => !claimed.has(file.filename) && file.timestampEpochMs > 0)
        .sort((a, b) => a.timestampEpochMs - b.timestampEpochMs);
      const owners = new Set<string>();
      const sliceUsed = startYieldSlice();
      for (const chunk of telemetryFileChunks(pending)) {
        const window = telemetryCandidateWindow(chunk[0].timestampEpochMs, chunk[chunk.length - 1].timestampEpochMs);
        const sessions = this.sessionDb.getTelemetrySessionCandidatesStartingBetween(window.sessionsFromMs, window.sessionsToMs);
        const replays = this.sessionDb.getReplayMatchingEntriesOverlapping(window.replaysFromMs, window.replaysToMs);
        const links = this.storeNewTelemetryLinks(sessions, replays, { files: chunk, stored: catalog.stored },
          this.sessionDb.getRecordingOwners(replays.map(replay => replay.name)));
        for (const link of links) if (link.sessionId) owners.add(link.sessionId);
        // oxlint-disable-next-line eslint/no-await-in-loop -- Gives HTTP and SSE a turn once a slice of telemetry links is used up.
        if (sliceUsed()) await yieldToEventLoop();
      }
      // Rows stored before the attachment was persisted on them.
      for (const id of this.sessionDb.getTelemetryOwnersWithoutFile()) owners.add(id);
      for (const id of owners) {
        this.applySessionTelemetryById(id);
        // oxlint-disable-next-line eslint/no-await-in-loop -- Gives HTTP and SSE a turn once a slice of session updates is used up.
        if (sliceUsed()) await yieldToEventLoop();
      }
    })().finally(() => {
      this.telemetryOwnershipReconciliationRunning = false;
      this.telemetryOwnershipReconciliation = null;
    });
    this.telemetryOwnershipReconciliation = task;
    return task;
  }

  /**
   * Recomputes the effect on your laps of stored benchmark updates counted with an older rule
   * (BENCHMARK_IMPACT_RULE), in the history row, its metadata copy and the in-memory latest update.
   */
  public refreshBenchmarkDiffImpacts(): void {
    try {
      const ids = this.sessionDb.getBenchmarkDiffIdsWithImpactRuleOtherThan(BENCHMARK_IMPACT_RULE);
      if (ids.length === 0) return;
      for (const id of ids) {
        const diff = this.sessionDb.getBenchmarkDiffById(id);
        if (!diff) continue;
        const enriched = { ...enrichBenchmarkDiffWithCompactImpact(diff, this.sessionDb.getDb()), id };
        this.sessionDb.updateBenchmarkDiffImpact(id, enriched);
        replaceCachedLastUpdateDiff(enriched);
      }
    } catch (error: unknown) {
      console.warn('[Benchmark Impact] Unable to recompute stored update impacts:', error);
    }
  }

  public getReplayScanStatus(): ReplayScanStatus { return this.replayScanStatus; }

  public getScanStatus(): ScanStatus {
    const telemetryScan = this.telemetryCatalog.getScanStatus();
    const allComplete = !this.pendingSessionRefresh && !this.replayScanStatus.running && !this.sessionScanStatus.running &&
      !telemetryScan.running && !this.sessionProjectionBackfill.running && !this.sessionReplayReconciliationRunning &&
      !this.telemetryOwnershipReconciliationRunning;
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
