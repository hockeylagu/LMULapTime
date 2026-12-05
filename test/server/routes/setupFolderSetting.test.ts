import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../server/benchmarks/referenceLaptimes.js', async importOriginal => ({
  ...await importOriginal<typeof import('../../../server/benchmarks/referenceLaptimes.js')>(),
  loadReferenceLaptimesFromCache: () => null,
}));

import { ServerContext } from '../../../server/core/serverContext.js';
import { SessionDatabase } from '../../../server/core/db.js';
import { LmuParser } from '../../../server/sessions/parser.js';
import { TelemetryCatalog } from '../../../server/telemetry/telemetryCatalog.js';
import type { ReplayRecordingService } from '../../../server/replay/replayRecordingService.js';
import { createSessionRouter } from '../../../server/routes/sessionRoutes.js';
import { createSystemRouter } from '../../../server/routes/systemRoutes.js';
import type { CarSetups } from '../../../shared/types/cars/carSetup.js';
import { svmText } from '../setups/svmFixture.js';

describe('the setups folder setting', () => {
  let root: string;
  let defaultDir: string;
  let otherDir: string;
  let sessionDb: SessionDatabase;
  let context: ServerContext;
  let app: express.Express;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-setups-setting-'));
    defaultDir = path.join(root, 'default');
    otherDir = path.join(root, 'other');
    for (const dir of [defaultDir, otherDir]) fs.mkdirSync(path.join(dir, 'Spa'), { recursive: true });
    fs.writeFileSync(path.join(otherDir, 'Spa', 'Race.svm'), svmText({ veh: null, vehicleClass: 'Ferrari_499P Hyper WEC2026' }));
    sessionDb = new SessionDatabase(':memory:');
    context = new ServerContext({
      resultsDir: root, replaysDir: root, telemetryDir: root, settingsDir: defaultDir, parser: new LmuParser(), sessionDb,
      telemetryCatalog: new TelemetryCatalog(sessionDb), replayRecordings: {} as ReplayRecordingService,
    });
    app = express();
    app.use(express.json());
    app.use('/api', createSystemRouter(context));
    app.use('/api', createSessionRouter(context));
  });
  afterEach(() => { sessionDb.close(); fs.rmSync(root, { recursive: true, force: true }); });

  const carFiles = async () => ((await request(app).get('/api/cars/hyper-ferrari-499p/setups')).body as CarSetups).files;

  it('starts at the given default and reports it with whether it exists', async () => {
    expect(context.settingsDir).toBe(defaultDir);
    const status = await request(app).get('/api/status');
    expect(status.body).toMatchObject({ settingsDir: defaultDir, settingsExist: true });
  });

  it('reports a missing folder as not existing without any error', async () => {
    const missing = path.join(root, 'missing');
    expect((await request(app).post('/api/settings/folders').send({ settingsDir: missing })).status).toBe(200);
    // Like the other folders, a path that does not exist is not taken over.
    expect(context.settingsDir).toBe(defaultDir);
    context.configureDirectories({ settingsDir: otherDir });
    fs.rmSync(otherDir, { recursive: true, force: true });
    const status = await request(app).get('/api/status');
    expect(status.body).toMatchObject({ settingsDir: otherDir, settingsExist: false });
    expect(await carFiles()).toEqual([]);
  });

  it('saves a pasted path and the setup routes read the new folder on the next request', async () => {
    expect(await carFiles()).toEqual([]);

    const saved = await request(app).post('/api/settings/folders').send({ settingsDir: `"${otherDir}\\"` });
    expect(saved.status).toBe(200);

    expect(context.settingsDir).toBe(otherDir);
    expect((await request(app).get('/api/status')).body).toMatchObject({ settingsDir: otherDir, settingsExist: true });
    expect(await carFiles()).toEqual([expect.objectContaining({ folder: 'Spa', name: 'Race' })]);
  });

  it('answers 400 with the field for a path that cannot be a folder', async () => {
    const res = await request(app).post('/api/settings/folders').send({ settingsDir: 'C:\\le*mans' });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ field: 'settingsDir' });
    expect(context.settingsDir).toBe(defaultDir);
  });

  it('keeps the folder when other folders are saved without it', async () => {
    context.configureDirectories({ settingsDir: otherDir });
    context.configureDirectories({ resultsDir: root });
    expect(context.settingsDir).toBe(otherDir);
  });
});
