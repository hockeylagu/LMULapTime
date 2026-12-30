import { CacheSyncLog } from './core/cacheSyncLog.js';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'node:fs';
import { LmuParser } from './sessions/parser.js';
import { fetchAndCacheReferenceLaptimes, isReferenceLaptimesCacheFresh, loadReferenceLaptimesFromCache } from './benchmarks/referenceLaptimes.js';
import { getSessionDatabase } from './core/db.js';
import { TelemetryCatalog } from './telemetry/telemetryCatalog.js';
import { ReplayRecordingService } from './replay/replayRecordingService.js';
import { ServerContext } from './core/serverContext.js';
import { createCornerRouter } from './routes/cornerRoutes.js';
import { createLeaderboardRouter } from './routes/leaderboardRoutes.js';
import { createLiveRouter } from './routes/liveRoutes.js';
import { errorHandler } from './errorHandler.js';
import { createReferenceRouter } from './routes/referenceRoutes.js';
import { createReplayRouter } from './routes/replayRoutes.js';
import { createSessionRouter } from './routes/sessionRoutes.js';
import { createSystemRouter } from './routes/systemRoutes.js';
import { createWebAppRouter } from './routes/webAppRoutes.js';

import { createDataPluginRouter } from './routes/dataPluginRoutes.js';
import { dataPlugin, formatPluginStatusLog } from './plugins/dataPlugin.js';
import { LiveService } from './live/liveService.js';
import { loadLiveSettings } from './live/liveSettings.js';
import { queryLivePersonalBest } from './core/sessionSummaries/contextQueries.js';
import { readPitLaneLoss, recordPitLaneLoss } from './core/live/dbPitLaneStore.js';
import { readHoldingMap, recordDeploymentLap } from './core/live/dbDeploymentStore.js';
import { logRadioCall, settleRadioCall } from './core/live/dbRadioLogStore.js';
import { saveRacePlan } from './core/live/dbRacePlanStore.js';
import { readStrategyHistory } from './sessions/sessionStrategy.js';
import { readTyreWearProfile } from './sessions/sessionTyreWear.js';
import { LiveCaptureController } from './live/capture/controller.js';
import { LiveDiagnostics } from './live/capture/diagnostics.js';
import { getAvailableLiveCaptureCount, getLiveCaptureIndexRows, indexLiveCaptureCatalog, listLiveCaptureManifests, upsertLiveCapture } from './core/live/dbLiveCaptureStore.js';
import { reconcileLiveCaptures } from './live/capture/reconcile.js';
import { LiveEvidenceReader } from './live/capture/evidenceReader.js';
import { readUnlessRecording } from './live/capture/evidenceService.js';
import { refreshLiveLearning } from './live/learning/service.js';
import { startSystemTray } from './desktop/systemTray.js';
import { PeripheralHost } from './peripherals/peripheralHost.js';
import { createPeripheralRouter } from './routes/peripherals/peripheralRoutes.js';
import { detectGameFolders, type GameFolders } from './gameFolders/gameInstall.js';
import { savedPlayerName, startupFolders } from './gameFolders/savedFolders.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const allowedOrigin = process.env.LMU_UI_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin: (origin, callback) => callback(null, !origin || origin === allowedOrigin) }));
app.use(express.json());

// Basic layout illustrations are bundled independently of optional metric data.
const outlineDir = fs.existsSync(path.resolve('dist/track-outlines')) ? path.resolve('dist/track-outlines') : path.resolve('public/track-outlines');
app.use('/track-outlines', express.static(outlineDir));
app.use('/api/data-plugin', createDataPluginRouter());

const testFixtures = (folder: string) => path.join(process.cwd(), 'test', 'fixtures', folder);
const detectedFolders: GameFolders = process.env.NODE_ENV === 'test'
  ? { resultsDir: testFixtures('results'), replaysDir: testFixtures('replays'), telemetryDir: testFixtures('telemetry'), settingsDir: testFixtures('settings') }
  : detectGameFolders();

const sessionDb = getSessionDatabase();
const telemetryCatalog = new TelemetryCatalog(sessionDb);
const replayRecordings = new ReplayRecordingService(sessionDb);
const folders = startupFolders(sessionDb, detectedFolders);
const parser = new LmuParser(folders.replaysDir, folders.resultsDir, { indexReplays: false, readReplayMetadata: false });
parser.configuredPlayerName = savedPlayerName(sessionDb) ?? parser.configuredPlayerName;
const serverContext = new ServerContext({
  ...folders,
  detectedFolders,
  parser,
  sessionDb,
  telemetryCatalog,
  replayRecordings,
});

const startReferenceLaptimeRefresh = (): void => {
  serverContext.runReferenceLaptimeRefreshInBackground(async () => {
    const currentCache = loadReferenceLaptimesFromCache();
    const hasUsablePreviousEntries = !!currentCache && currentCache.entriesCount > 0;

    if (isReferenceLaptimesCacheFresh(currentCache)) {
      return { refreshed: false, diff: null };
    }

    console.log(currentCache ? 'Refreshing stale reference laptimes from Google Sheets...' : 'Initializing reference laptimes cache from Google Sheets...');
    const refreshedCache = await fetchAndCacheReferenceLaptimes();
    return {
      refreshed: true,
      diff: hasUsablePreviousEntries ? refreshedCache.lastUpdateDiff || null : null,
    };
  });
};

const captureDirectory = path.resolve(process.env.LMU_LIVE_CAPTURE_DIR || path.join('server', 'live-captures'));
const liveCaptureLog = new CacheSyncLog('live telemetry DuckDB files', captureDirectory);
const liveCapture = new LiveCaptureController({
  directory: captureDirectory,
  diagnostics: new LiveDiagnostics(captureDirectory, loadLiveSettings(sessionDb).diagnostics),
  existing: () => listLiveCaptureManifests(sessionDb.getDb()),
  onPersist: (manifest, bytes) => {
    if (upsertLiveCapture(sessionDb.getDb(), manifest, bytes)) {
      const message = liveCaptureLog.format({
        total: getAvailableLiveCaptureCount(sessionDb.getDb()), added: 1, updated: 0,
      });
      if (message) console.log(message);
    }
    if (manifest.status !== 'recording') void refreshLiveCaptureLinks();
  },
  onCatalog: (recordings, errors) => {
    const result = indexLiveCaptureCatalog(sessionDb.getDb(), recordings);
    const message = liveCaptureLog.format(result);
    if (message) console.log(message);
    for (const entry of errors) console.warn(`[Live capture] Cannot read ${entry.filename}: ${entry.error}`);
  },
});
let captureRefresh: Promise<void> | null = null;
async function refreshLiveCaptureLinks(discover = false): Promise<void> {
  if (liveService.isSessionLoaded()) return;
  if (captureRefresh) return captureRefresh;
  captureRefresh = (async () => {
    if (discover) {
      const known = getLiveCaptureIndexRows(sessionDb.getDb())
        .filter(entry => entry.available)
        .map(entry => ({ manifest: entry.manifest, bytes: entry.bytes }));
      await liveCapture.discover(known);
    }
    if (liveService.isSessionLoaded()) return;
    const result = await reconcileLiveCaptures(sessionDb.getDb(), captureDirectory);
    if (result.changed) sessionDb.markSessionDataChanged();
    if (!liveCapture.hasOpenRecordingHandle) {
      await refreshLiveLearning(sessionDb.getDb(), captureDirectory, () => liveService.isSessionLoaded());
    }
    if (liveService.isSessionLoaded()) return;
    liveCapture.synchronizeLinks(getLiveCaptureIndexRows(sessionDb.getDb())
      .filter(entry => entry.available).map(entry => entry.manifest));
  })().catch((error: unknown) => {
    console.error('[Live capture] Refresh failed:', error);
  }).finally(() => { captureRefresh = null; });
  return captureRefresh;
}

const liveService = new LiveService({
  capture: liveCapture,
  reserveSeconds: loadLiveSettings(sessionDb).reserveSeconds,
  radio: {
    enabled: loadLiveSettings(sessionDb).voice,
    log: entry => logRadioCall(sessionDb.getDb(), entry),
    settle: (id, outcome, sentGameTime) => settleRadioCall(sessionDb.getDb(), id, outcome, undefined, sentGameTime),
  },
  personalBest: (layoutKey, carClass) =>
    queryLivePersonalBest(sessionDb.getDb(), serverContext.currentParser.configuredPlayerName, layoutKey, carClass),
  pitLane: {
    read: (layoutKey, carClass) => readPitLaneLoss(sessionDb.getDb(), layoutKey, carClass),
    record: row => recordPitLaneLoss(sessionDb.getDb(), row),
  },
  racePlan: (recordingId, plan) => saveRacePlan(sessionDb.getDb(), recordingId, plan, Date.now()),
  raceHistory: (layoutKey, carClass, carId) => readStrategyHistory(sessionDb, layoutKey, carClass, carId),
  tyreWearProfile: (layoutKey, carModel, compound, driverName, signal) => readTyreWearProfile(sessionDb, layoutKey, carModel, compound, driverName, signal),
  deployment: {
    read: (layoutKey, carModel) => readHoldingMap(sessionDb.getDb(), layoutKey, carModel),
    record: row => recordDeploymentLap(sessionDb.getDb(), row),
  },
  deploymentKw: (carModel, carClass) => dataPlugin.deploymentKw({ carType: carModel, carClass }),
  tyreWearRevision: () => `${sessionDb.getSessionRevision()}:${sessionDb.getTelemetryMetadataRevision()}`,
});
liveService.events.on('session-loaded', loaded => serverContext.setLiveSessionLoaded(loaded));
const peripheralHost = new PeripheralHost(sessionDb, liveService);
app.use('/api/peripherals', createPeripheralRouter(peripheralHost));

if (process.env.NODE_ENV === 'test') {
  serverContext.runInitialSessionSyncInBackground();
} else {
  // The first scan waits for the live reader's first answer: a server started mid-session must not read
  // the files LMU is still writing. A reader that never answers delays it 5 s at most.
  liveService.start();
  void peripheralHost.start();
  // Discover live files once the XML/replay/native telemetry discovery pass is complete.
  // The first reader answer only releases that pass; it must not start a second live catalog scan.
  serverContext.events.on('scan-finished', () => { void refreshLiveCaptureLinks(true); });
  process.once('exit', () => { void liveService.stop(); });
  const readerTimeout = new Promise<void>(resolve => { setTimeout(resolve, 5000).unref(); });
  void Promise.race([liveService.firstReading, readerTimeout]).then(() => serverContext.runInitialSessionSyncInBackground());
  const captureRefreshTimer = setInterval(() => { void refreshLiveCaptureLinks(); }, 30_000);
  captureRefreshTimer.unref();
}

app.use('/api', createSystemRouter(serverContext));
app.use('/api', createReferenceRouter(serverContext));
app.use('/api', createCornerRouter(serverContext));
app.use('/api', createSessionRouter(serverContext));
app.use('/api', createLeaderboardRouter(serverContext));
const evidenceReader = new LiveEvidenceReader();
app.use('/api', createReplayRouter(serverContext, { directory: captureDirectory,
  read: readUnlessRecording(request => evidenceReader.read(request), () => liveCapture.hasOpenRecordingHandle) }));
app.use('/api', createLiveRouter(serverContext, liveService, liveCapture));
// launch-release.bat: this server also serves the built UI, on the address Vite uses in dev.
const servesUi = process.env.LMU_SERVE_UI === '1';
if (servesUi) app.use(createWebAppRouter(path.resolve('dist')));
// Last, after every router: one JSON error answer for the whole API.
app.use(errorHandler);

// Express hands a failed listen to the callback. Without this exit, a server whose port is taken (the app is already
// open, release or dev) would keep running unseen, writing the same database and live recordings.
const exitIfPortTaken = (error?: Error): void => {
  if (!error) return;
  console.error(`The app cannot start, it may already be running: ${error.message}`);
  process.exit(1);
};

if (process.env.NODE_ENV !== 'test') {
  let stopSystemTray: (() => void) | undefined;
  const server = app.listen(PORT, '127.0.0.1', error => {
    exitIfPortTaken(error);
    stopSystemTray = startSystemTray(() => shutdown(true));
    console.log(`LMU Lap Time Analyzer Server running on http://localhost:${PORT}`);
    console.log(formatPluginStatusLog(dataPlugin.status));
    startReferenceLaptimeRefresh();
  });
  const uiServer = servesUi ? app.listen(Number(process.env.LMU_UI_PORT) || 5173, 'localhost', exitIfPortTaken) : undefined;
  let shuttingDown = false;
  const shutdown = (exitDevelopment = false): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    peripheralHost.stop();
    void evidenceReader.close();
    stopSystemTray?.();
    server.close();
    uiServer?.close();
    const finish = (code: number): void => {
      const exitFile = process.env.LMU_DEV_EXIT_FILE;
      if (exitDevelopment && exitFile) {
        try { fs.writeFileSync(exitFile, 'exit'); }
        catch (error) { console.error('Unable to stop the development watcher:', error); }
      }
      process.exit(code);
    };
    void liveService.stop().then(() => finish(0), error => {
      console.error('Unable to finish live capture during shutdown:', error);
      finish(1);
    });
  };
  server.once('close', () => stopSystemTray?.());
  process.once('SIGINT', () => shutdown());
  process.once('SIGTERM', () => shutdown());
}

export { app, sessionDb };
