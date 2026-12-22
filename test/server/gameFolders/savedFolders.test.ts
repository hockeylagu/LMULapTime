import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionDatabase } from '../../../server/core/db.js';
import { ServerContext } from '../../../server/core/serverContext.js';
import { foldersOf, type GameFolders } from '../../../server/gameFolders/gameInstall.js';
import { savedPlayerName, startupFolders } from '../../../server/gameFolders/savedFolders.js';
import type { ReplayRecordingService } from '../../../server/replay/replayRecordingService.js';
import { createSystemRouter } from '../../../server/routes/systemRoutes.js';
import { LmuParser } from '../../../server/sessions/parser.js';
import { TelemetryCatalog } from '../../../server/telemetry/telemetryCatalog.js';

describe('folders and driver name across restarts', () => {
  let root: string;
  let detected: GameFolders;
  let sessionDb: SessionDatabase;
  let context: ServerContext;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-saved-folders-'));
    detected = foldersOf(path.join(root, 'detected', 'UserData'));
    sessionDb = new SessionDatabase(':memory:');
    context = new ServerContext({
      ...startupFolders(sessionDb, detected), detectedFolders: detected, parser: new LmuParser(root, root, { indexReplays: false, readReplayMetadata: false, detectPlayer: false }),
      sessionDb, telemetryCatalog: new TelemetryCatalog(sessionDb), replayRecordings: {} as ReplayRecordingService,
    });
  });
  afterEach(() => { sessionDb.close(); fs.rmSync(root, { recursive: true, force: true }); });

  it('starts with the detected folders until one is chosen, and keeps the choice', () => {
    expect(startupFolders(sessionDb, detected)).toEqual(detected);
    context.configureDirectories({ resultsDir: root, playerName: 'Chosen Name' });
    expect(startupFolders(sessionDb, detected)).toEqual({ ...detected, resultsDir: root });
    expect(savedPlayerName(sessionDb)).toBe('Chosen Name');
  });

  it('keeps the choice when the parsed sessions are cleared', () => {
    context.configureDirectories({ resultsDir: root, playerName: 'Chosen Name' });
    sessionDb.clearSessions();
    expect(startupFolders(sessionDb, detected).resultsDir).toBe(root);
    expect(savedPlayerName(sessionDb)).toBe('Chosen Name');
  });

  it('keeps following the detected folder once it is chosen again', () => {
    fs.mkdirSync(detected.resultsDir, { recursive: true });
    context.configureDirectories({ resultsDir: root });
    context.configureDirectories({ resultsDir: detected.resultsDir });
    const moved = foldersOf(path.join(root, 'moved', 'UserData'));
    expect(startupFolders(sessionDb, moved)).toEqual(moved);
  });

  it('keeps a chosen name when only folders change, and drops it when the field is emptied', () => {
    context.configureDirectories({ playerName: 'Chosen Name' });
    context.configureDirectories({ resultsDir: root });
    expect(context.currentParser.configuredPlayerName).toBe('Chosen Name');
    context.configureDirectories({ playerName: '' });
    expect(savedPlayerName(sessionDb)).toBeNull();
  });

  describe('POST /api/settings/game-folder', () => {
    let app: express.Express;
    const refresh = vi.fn();
    beforeEach(() => {
      refresh.mockClear();
      vi.spyOn(context, 'requestSessionRefresh').mockImplementation(refresh);
      app = express();
      app.use(express.json());
      app.use('/api', createSystemRouter(context));
    });
    const post = (folder?: unknown) => request(app).post('/api/settings/game-folder').send({ folder });

    it("sets the four folders from the game's folder, also those the game has not made yet, and scans", async () => {
      const game = path.join(root, 'Le Mans Ultimate');
      const userData = path.join(game, 'UserData');
      fs.mkdirSync(path.join(userData, 'player'), { recursive: true });
      const saved = await post(`"${game}\\"`);
      expect(saved.status).toBe(200);
      expect(startupFolders(sessionDb, detected)).toEqual(foldersOf(userData));
      expect(refresh).toHaveBeenCalledTimes(1);
      expect((await request(app).get('/api/status')).body).toMatchObject({ gameFolder: userData, resultsExist: false });
    });

    it('says why a folder is refused and changes nothing', async () => {
      expect((await post()).status).toBe(400);
      expect((await post('le*mans')).status).toBe(400);
      const other = await post(root);
      expect(other.status).toBe(400);
      expect((other.body as { error: string }).error).toContain('No Le Mans Ultimate data in this folder');
      vi.spyOn(context, 'hasActiveFileScan').mockReturnValue(true);
      fs.mkdirSync(path.join(root, 'UserData', 'player'), { recursive: true });
      expect((await post(root)).status).toBe(409);
      expect(startupFolders(sessionDb, detected)).toEqual(detected);
    });
  });
});
