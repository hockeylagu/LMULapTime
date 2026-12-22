import fs from 'fs';
import { Router } from 'express';
import { folderPathProblem, normalizeFolderPath } from '../../shared/domain/folderPath.js';
import { loadReferenceLaptimesFromCache } from '../benchmarks/referenceLaptimes.js';
import { ServerContext } from '../core/serverContext.js';
import { foldersOf, userDataFrom } from '../gameFolders/gameInstall.js';
import { dataPlugin } from '../plugins/dataPlugin.js';
import { readBrowserSettings, saveBrowserMonitor } from '../desktop/browserSettings.js';

const FOLDER_FIELDS = [
  { field: 'resultsDir', label: 'results folder' },
  { field: 'replaysDir', label: 'replays folder' },
  { field: 'telemetryDir', label: 'telemetry folder' },
  { field: 'settingsDir', label: 'setups folder' },
] as const;
const MAX_PLAYER_NAME_LENGTH = 64;
const CONTROL_CHARS = /\p{Cc}/gu;

export function createSystemRouter(context: ServerContext): Router {
  const router = Router();

  router.get('/desktop/browser', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try { res.json(await readBrowserSettings()); }
    catch { res.status(503).json({ error: 'Unable to read monitors. Rebuild the tray helper and try again.' }); }
  });

  router.post('/desktop/browser', async (req, res) => {
    const body: unknown = req.body;
    if (typeof body !== 'object' || body === null || !('monitor' in body) || typeof body.monitor !== 'string') {
      return res.status(400).json({ error: 'Send a monitor identifier or an empty string for browser default.' });
    }
    try {
      const settings = await readBrowserSettings();
      if (!settings.supported) return res.status(400).json({ error: 'Browser monitor settings require Windows.' });
      if (body.monitor !== '' && !settings.monitors.some(monitor => monitor.id === body.monitor)) {
        return res.status(400).json({ error: 'That monitor is no longer connected. Refresh Settings and choose another monitor.' });
      }
      await saveBrowserMonitor(body.monitor);
      return res.json({ ...settings, monitor: body.monitor });
    } catch { return res.status(503).json({ error: 'Unable to save the browser monitor. Rebuild the tray helper and try again.' }); }
  });

  router.get('/status', (_req, res) => {
    const resultsExist = fs.existsSync(context.resultsDir);
    const replaysExist = fs.existsSync(context.replaysDir);
    const telemetryExist = fs.existsSync(context.telemetryDir);
    const settingsExist = fs.existsSync(context.settingsDir);
    const catalog = context.sessionDb.getSessionCatalogStats();
    const refCache = loadReferenceLaptimesFromCache();
    const cacheStats = context.sessionDb.getCacheStats();

    res.json({
      serverInstanceId: context.serverInstanceId,
      dataPlugin: { revision: dataPlugin.status.revision, state: dataPlugin.status.state },
      gameFolder: userDataFrom(context.resultsDir),
      resultsDir: context.resultsDir,
      resultsExist,
      replaysDir: context.replaysDir,
      replaysExist,
      telemetryDir: context.telemetryDir,
      telemetryExist,
      settingsDir: context.settingsDir,
      settingsExist,
      playerName: context.currentParser.configuredPlayerName,
      sessionsCount: catalog.sessionsCount,
      replaysCount: cacheStats.replaysCount,
      referenceLaptimes: {
        lastUpdated: refCache?.lastUpdated || null,
        entriesCount: refCache?.entriesCount || 0,
        lastUpdateDiff: refCache?.lastUpdateDiff || null,
      },
      sqliteCache: {
        sessionsCount: cacheStats.sessionsCount,
        lastSyncedAt: cacheStats.lastSyncedAt,
        dbSizeBytes: cacheStats.dbSizeBytes,
        telemetryFilesCount: cacheStats.telemetryFilesCount,
        liveTelemetryFilesCount: cacheStats.liveTelemetryFilesCount,
      },
    });
  });

  router.post('/sessions/clear', (_req, res) => {
    if (context.hasActiveFileScan()) {
      return res.status(409).json({ error: 'A file scan is already running. Wait for it to finish before clearing the cache.' });
    }
    try {
      context.sessionDb.clearSessions();
      res.json({ success: true });
    } catch (error: unknown) {
      console.error('Failed to clear SQLite cache:', error);
      const message = error instanceof Error ? error.message : 'Failed to clear cache';
      res.status(500).json({ error: message });
    }
  });

  // Saves the folders and player name from Settings; the client then asks for a scan (POST /scan).
  router.post('/settings/folders', (req, res) => {
    const body = (req.body || {}) as { resultsDir?: unknown; replaysDir?: unknown; telemetryDir?: unknown; settingsDir?: unknown; playerName?: unknown };
    // Paths arrive as people paste them (quotes, forward slashes, a trailing backslash): normalize, then reject
    // what cannot be a folder, naming the field so the form can show the reason under it.
    for (const { field, label } of FOLDER_FIELDS) {
      const raw = body[field];
      if (raw === undefined || raw === null) continue;
      if (typeof raw !== 'string') return res.status(400).json({ error: `The ${label} must be text.`, field });
      const folder = normalizeFolderPath(raw);
      const problem = folderPathProblem(folder);
      if (problem) return res.status(400).json({ error: problem, field });
      body[field] = folder;
    }
    if (typeof body.playerName === 'string') {
      body.playerName = body.playerName.replace(CONTROL_CHARS, '').trim().slice(0, MAX_PLAYER_NAME_LENGTH);
    }
    if (!context.configureDirectories(body)) {
      return res.status(409).json({ error: 'A file scan is already running. Wait for it to finish before changing directories.' });
    }
    context.telemetryCatalog.clear();
    res.json({ success: true, playerName: context.currentParser.configuredPlayerName });
  });

  // The first-run page: the game's folder (or a folder in or around it) sets all four at once.
  router.post('/settings/game-folder', (req, res) => {
    const { folder: raw } = (req.body ?? {}) as { folder?: unknown };
    if (typeof raw !== 'string' || !raw.trim()) return res.status(400).json({ error: 'Enter the folder Le Mans Ultimate is installed in.' });
    const folder = normalizeFolderPath(raw);
    const problem = folderPathProblem(folder);
    if (problem) return res.status(400).json({ error: problem });
    const userData = userDataFrom(folder);
    if (!userData) {
      return res.status(400).json({ error: 'No Le Mans Ultimate data in this folder. Choose the game\'s own folder, and start the game once if it is new.' });
    }
    if (!context.configureDirectories(foldersOf(userData), { allowMissing: true })) {
      return res.status(409).json({ error: 'A file scan is running. Try again when it has finished.' });
    }
    context.telemetryCatalog.clear();
    context.requestSessionRefresh();
    res.json({ success: true, gameFolder: userData });
  });

  // A manual refresh: replays that failed every attempt are decoded once more. A scan already running takes the request when it ends.
  router.post('/scan', (_req, res) => {
    if (!context.runSessionSyncInBackground(false, true)) context.requestSessionRefresh();
    res.json({ success: true });
  });

  router.get('/scan/status', (_req, res) => {
    res.json(context.getScanStatus());
  });

  return router;
}
