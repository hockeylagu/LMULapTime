import { querySessionPage, type SessionQuery } from '../../../server/core/sessionSummaries/pageQueries.js';
import express from 'express';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const referenceCache = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../../../server/benchmarks/referenceLaptimes.js', async importOriginal => ({
  ...await importOriginal<typeof import('../../../server/benchmarks/referenceLaptimes.js')>(),
  loadReferenceLaptimesFromCache: referenceCache.load,
}));

import { createSessionRouter } from '../../../server/routes/sessionRoutes.js';
import { DetailedSession, ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import type { CarDetail } from '../../../shared/types/cars/carDetail.js';
import { ServerContext } from '../../../server/core/serverContext.js';
import { SessionDatabase } from '../../../server/core/db.js';
import { storeTelemetryFileSetup } from '../../../server/core/setups/store.js';
import { decodeCarSetup } from '../../../server/telemetry/carSetup.js';
import type { CarSetups, CarSetupView, SavedSetup, SessionSetups, SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { carSetupJson } from '../../helpers/carSetupFixture.js';
import { svmText } from '../setups/svmFixture.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function createSessionDb(sessions: DetailedSession[] = []): SessionDatabase {
  const db = new SessionDatabase(':memory:');
  for (const session of sessions) {
    const stored = structuredClone(session);
    const playerOrdinal = stored.drivers.findIndex(driver => driver.isPlayer);
    if (playerOrdinal >= 0) stored.playerDriver = stored.drivers[playerOrdinal];
    db.upsertSession(stored, session.filePath ?? `${session.id}.xml`, session.timestamp, 1);
  }
  return db;
}

function filterSessions(sessions: DetailedSession[], options: SessionQuery) {
  const db = createSessionDb(sessions);
  try { return querySessionPage(db.getDb(), { ...options, pageSize: 100 }).sessions; }
  finally { db.close(); }
}
const benchmark = (trackName: string, carClass: string): ReferenceLaptimeEntry => ({
  key: `${trackName}_${carClass}`, trackName, carClass, patch: '1.4+',
  targets: { alienSec: 100, competitiveSec: 101, goodSec: 102, goodMidpackSec: 103, midpackSec: 104, midpackTailSec: 105, tailEnderSec: 106, offlineSec: 107 },
});

describe('sessionRoutes and filterSessions', () => {
  const mockSessions: DetailedSession[] = [
    {
      id: 'sess_1',
      filename: 'sess_1.xml',
      filePath: '/path/1',
      trackVenue: 'Spa',
      trackCourse: 'GP',
      trackEvent: '',
      trackLengthMeters: 7004,
      timeString: '2026/05/28 14:00',
      timestamp: 1000,
      sessionType: 'Practice',
      sessionName: 'P1',
      driversCount: 1,
      drivers: [
        {
          name: 'Driver Alpha',
          isPlayer: true,
          carType: 'Ferrari 499P',
          carClass: 'Hyper',
          carNumber: '50',
          teamName: 'AF',
          position: 1,
          classPosition: 1,
          bestLapTime: 120.0,
          bestS1: 30,
          bestS2: 45,
          bestS3: 45,
          theoreticalBest: 120.0,
          declaredLapsCount: 2,
          laps: [
            { lapNumber: 1, position: 1, lapTime: 120.0, s1: 30, s2: 45, s3: 45, topSpeed: 300, fCompound: 'Hard', rCompound: 'Hard', isValid: true, isPitStop: false },
          ],
        },
      ],
      playerDriver: {
        name: 'Driver Alpha',
        isPlayer: true,
        carType: 'Ferrari 499P',
        carClass: 'Hyper',
        carNumber: '50',
        teamName: 'AF',
        position: 1,
        classPosition: 1,
        bestLapTime: 120.0,
        bestS1: 30,
        bestS2: 45,
        bestS3: 45,
        theoreticalBest: 120.0,
        declaredLapsCount: 2,
        laps: [],
      },
    },
    {
      id: 'sess_2',
      filename: 'sess_2.xml',
      filePath: '/path/2',
      trackVenue: 'Monza',
      trackCourse: 'GP',
      trackEvent: '',
      trackLengthMeters: 5793,
      timeString: '2026/05/29 14:00',
      timestamp: 2000,
      sessionType: 'Qualifying',
      sessionName: 'Q1',
      driversCount: 1,
      drivers: [
        {
          name: 'Driver Beta',
          isPlayer: false,
          carType: 'Porsche 963',
          carClass: 'Hyper',
          carNumber: '5',
          teamName: 'Penske',
          position: 1,
          classPosition: 1,
          bestLapTime: 96.0,
          bestS1: 27,
          bestS2: 38,
          bestS3: 31,
          theoreticalBest: 96.0,
          declaredLapsCount: 3,
          laps: [
            { lapNumber: 1, position: 1, lapTime: 96.0, s1: 27, s2: 38, s3: 31, topSpeed: 330, fCompound: 'Medium', rCompound: 'Medium', isValid: true, isPitStop: false },
          ],
        },
      ],
      playerDriver: undefined,
    },
    {
      id: 'sess_empty',
      filename: 'sess_empty.xml',
      filePath: '/path/empty',
      trackVenue: 'Bahrain',
      trackCourse: 'Grand Prix',
      trackEvent: '',
      trackLengthMeters: 5412,
      timeString: '2026/05/30 14:00',
      timestamp: 3000,
      sessionType: 'Practice',
      sessionName: 'P2',
      driversCount: 0,
      drivers: [],
      playerDriver: undefined,
    },
  ];

  describe('filterSessions', () => {
    it('filters out empty sessions when hideEmpty is true', () => {
      const result = filterSessions(mockSessions, { hideEmpty: true });
      expect(result).toHaveLength(2);
      expect(result.some(s => s.id === 'sess_empty')).toBe(false);
    });

    it('filters sessions by track matching', () => {
      const result = filterSessions(mockSessions, { track: 'Spa' });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('sess_1');
    });

    it('filters sessions by sessionType matching', () => {
      const result = filterSessions(mockSessions, { sessionType: 'Qualifying' });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('sess_2');
    });

    it('filters sessions by car model substring', () => {
      const result = filterSessions(mockSessions, { car: 'Ferrari' });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('sess_1');
    });

    it('ignores "All" sentinel values across all filter fields', () => {
      const result = filterSessions(mockSessions, {
        track: 'All',
        car: 'All',
        carClass: 'All',
        sessionType: 'All',
      });
      expect(result).toHaveLength(3);
    });
  });

  describe('createSessionRouter integration', () => {
    let app: express.Express;
    let sessionDb: SessionDatabase;

    beforeEach(() => {
      referenceCache.load.mockReturnValue(null);
      sessionDb = createSessionDb(mockSessions);
      const context = {
        sessionDb,
        getScanStatus: () => ({ dataRevision: 'test:1' }),
      } as unknown as ServerContext;

      app = express();
      app.use('/api', createSessionRouter(context));
    });
    afterEach(() => sessionDb.close());

    it('has removed the combined snapshot endpoint', async () => {
      const res = await request(app).get('/api/session-snapshot');
      expect(res.status).toBe(404);
    });

    it('GET /api/dashboard returns a compact filtered page and total count', async () => {
      const res = await request(app).get('/api/dashboard?track=Spa&type=Practice&hideEmpty=true&page=1&pageSize=1');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('total', 1);
      expect(res.body).toHaveProperty('sessions', expect.objectContaining({ length: 1 }));
      expect(res.body).toHaveProperty('sessions.0.id', 'sess_1');
      expect(res.body).not.toHaveProperty('sessions.0.drivers');
      expect(res.body).not.toHaveProperty('sessions.0.playerDriver.laps');
      expect(res.body).toHaveProperty('sessions.0.playerDriver.lapsCount');
      expect(res.body).toHaveProperty('page', 1);
      expect(res.body).toHaveProperty('pageSize', 1);
    });

    it('a session page leaves out lap stewards and traffic records without touching the cached session', () => {
      const session = structuredClone(mockSessions[0]);
      const player = session.playerDriver!;
      const lapRecords = { traffic: { passed: [], passedBy: [] }, incidents: [{ elapsedTime: 1 }], trackLimits: [{ elapsedTime: 2 }] };
      player.laps = [{ ...session.drivers[0].laps[0], ...lapRecords } as unknown as typeof player.laps[number]];
      player.incidents = lapRecords.incidents as unknown as typeof player.incidents;
      player.trackLimits = lapRecords.trackLimits as unknown as typeof player.trackLimits;

      const entry = filterSessions([session], {})[0];

      expect(entry).not.toHaveProperty('drivers');
      expect(entry.playerDriver).not.toHaveProperty('incidents');
      expect(entry.playerDriver).not.toHaveProperty('trackLimits');
      expect(entry.playerDriver).not.toHaveProperty('laps');
      expect(entry.playerDriver?.bestLapTime).toBe(120);
      expect(player.laps[0].traffic).toBeDefined();
      expect(player.incidents).toHaveLength(1);
      expect(session.drivers).toHaveLength(1);
    });

    it('GET /api/dashboard treats a repeated filter as absent', async () => {
      const res = await request(app).get('/api/dashboard?track=Spa&track=Monza&carClass=Hyper&carClass=GT3');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('sessions', expect.objectContaining({ length: 3 }));
      expect(res.body).toHaveProperty('total', 3);
    });

    it('GET /api/track/:trackName reads a name containing % as sent', async () => {
      const res = await request(app).get(`/api/track/${encodeURIComponent('Spa 100%')}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('trackName', 'Spa 100%');
    });

  });

  describe('GET /api/session/:id', () => {
    let sessionDb:SessionDatabase;
    let app:express.Express;
    beforeEach(()=>{
      sessionDb=createSessionDb(mockSessions);
      app=express();
      app.use('/api',createSessionRouter({sessionDb,getScanStatus:()=>({dataRevision:'test:1'})} as unknown as ServerContext));
    });
    afterEach(()=>sessionDb.close());
    it('reads one retained detail without discovering files or rematching recordings',async()=>{
      const response=await request(app).get('/api/session/sess_1');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id', 'sess_1');
      expect(response.body).toHaveProperty('drivers', expect.objectContaining({ length: 1 }));
      expect(response.body).toHaveProperty('playerDriver.driverOrdinal', 0);
      expect(response.body).toHaveProperty('drivers.0.driverOrdinal', 0);
      expect(response.body).toHaveProperty('drivers.0.laps.0.lapOrdinal', 0);
      expect(response.body).toHaveProperty('historyContext.personalBests', [{driverOrdinal:0,bestLapTime:120}]);
      expect(response.headers['cache-control']).toBe('no-store');
    });
    it('returns 404 for a source not yet ingested',async()=>{
      expect((await request(app).get('/api/session/sess_new')).status).toBe(404);
    });
    it('reads the strategy on demand: none without a linked telemetry recording, 404 for a missing session', async () => {
      const response = await request(app).get('/api/session/sess_1/strategy');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ strategy: null, plan: null });
      expect(response.headers['cache-control']).toBe('no-store');
      expect((await request(app).get('/api/session/missing/strategy')).status).toBe(404);
    });
    it("reads the radio calls of the session's live recordings, 404 for a missing session", async () => {
      const response = await request(app).get('/api/session/sess_1/radio');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ calls: [] });
      expect(response.headers['cache-control']).toBe('no-store');
      expect((await request(app).get('/api/session/missing/radio')).status).toBe(404);
    });
    it('loads a driver PB on demand and validates its session and ordinal', async () => {
      const response = await request(app).get('/api/session/sess_1/personal-best/0');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ driverOrdinal: 0, bestLapTime: 120, ready: true });
      expect(response.headers['cache-control']).toBe('no-store');
      const hydrateSession = vi.spyOn(sessionDb, 'getSessionById');
      const aliasResponse = await request(app).get('/api/session/sess_1.xml/personal-best/0');
      expect(aliasResponse.status).toBe(404);
      expect(hydrateSession).not.toHaveBeenCalled();
      for (const ordinal of ['-1', '1', '1.5', 'abc']) {
        expect((await request(app).get(`/api/session/sess_1/personal-best/${ordinal}`)).status).toBe(400);
      }
      expect((await request(app).get('/api/session/missing/personal-best/0')).status).toBe(404);
      expect((await request(app).get('/api/session/missing/personal-best/abc')).status).toBe(404);
      sessionDb.getDb().prepare('UPDATE sessions SET projection_version=0').run();
      expect((await request(app).get('/api/session/sess_1/personal-best/0')).body).toHaveProperty('ready', false);
    });
    it('does not report incomplete summaries as complete totals',async()=>{
      sessionDb.getDb().prepare('UPDATE sessions SET projection_version=0 WHERE id=?').run('sess_1');
      expect((await request(app).get('/api/dashboard')).status).toBe(503);
      expect((await request(app).get('/api/session/sess_1')).status).toBe(200);
    });
    it('holds only its history reads while summaries rebuild, not routers mounted after it',async()=>{
      // Routers share the /api prefix: session telemetry and replay routes come after this one.
      app.get('/api/session/:id/telemetry',(_req,res)=>{ res.json({ok:true}); });
      app.get('/api/tracksheet',(_req,res)=>{ res.json({ok:true}); });
      sessionDb.getDb().prepare('UPDATE sessions SET projection_version=0 WHERE id=?').run('sess_1');
      expect((await request(app).get('/api/track/Monza')).status).toBe(503);
      expect((await request(app).get('/api/car/hyper-ferrari-499p')).status).toBe(503);
      expect((await request(app).get('/api/session/sess_1/telemetry')).status).toBe(200);
      expect((await request(app).get('/api/tracksheet')).status).toBe(200);
    });
  });
  describe('track and comparison routes', () => {
    let app: express.Express;
    let sessionDb:SessionDatabase;
    afterEach(()=>sessionDb.close());

    beforeEach(() => {
      referenceCache.load.mockReturnValue({
        lastUpdated: '2026-09-20T00:00:00.000Z',
        entriesCount: 3,
        entries: [benchmark('Monza', 'Hyper'), benchmark('Monza (curvagrande)', 'Hyper'), benchmark('Spa', 'Hyper')],
      });
      app = express();
      sessionDb=createSessionDb(mockSessions);
      app.use('/api', createSessionRouter({ sessionDb,getScanStatus:()=>({dataRevision:'test:1'}) } as unknown as ServerContext));
    });

    it('GET /api/car/:id answers one car of the list and 404 for an id that names none', async () => {
      const res = await request(app).get('/api/car/hyper-ferrari-499p');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: 'hyper-ferrari-499p', revision: 'test:1', car: { model: 'Ferrari 499P', carClass: 'Hyper' } });
      const body = res.body as CarDetail;
      expect(body.circuits).toHaveLength(body.car.layouts);
      const missing = await request(app).get('/api/car/hyper-no-such-car');
      expect(missing.status).toBe(404);
      expect(missing.body).toEqual({ error: 'Car not found' });
    });

    it('serves the setups of a session, of a car and one setup by id', async () => {
      sessionDb.upsertTelemetryMetadata({ filename: 'spa.duckdb', filePath: 'C:/t/spa.duckdb', mtimeMs: 1, fileSizeBytes: 1, trackName: 'Spa',
        sessionType: 'P', timestampStr: '', timestampEpochMs: 5000, lapsCount: 3 }, 'sess_1');
      storeTelemetryFileSetup(sessionDb.getDb(), 'spa.duckdb', decodeCarSetup(carSetupJson()));
      const session = await request(app).get('/api/session/sess_1/setups');
      expect(session.status).toBe(200);
      expect(session.headers['cache-control']).toBe('no-store');
      const runs = (session.body as SessionSetups).runs;
      expect(runs).toEqual([expect.objectContaining({ run: 1, startTimestamp: 5000, laps: 3, main: true, changes: null })]);
      expect(session.body as SessionSetups).toMatchObject({ setup: { id: runs[0].setupId, carSetupKey: runs[0].carSetupKey }, fixedSetup: false });
      expect((await request(app).get('/api/session/sess_2/setups')).body).toEqual({ sessionId: 'sess_2', runs: [], setup: null, fixedSetup: false });
      expect((await request(app).get('/api/session/missing/setups')).status).toBe(404);
      const car = await request(app).get('/api/car/hyper-ferrari-499p/setups');
      expect(car.status).toBe(200);
      expect((car.body as CarSetups).setups).toEqual([expect.objectContaining({ setupId: runs[0].setupId, sessions: 1, runs: 1, latestSessionId: 'sess_1', fixedSetup: false })]);
      expect((await request(app).get('/api/car/hyper-no-such-car/setups')).status).toBe(404);
      const view = await request(app).get(`/api/setups/${runs[0].setupId}`);
      expect(view.status).toBe(200);
      expect((view.body as CarSetupView).carSetupKey).toBe(runs[0].carSetupKey);
      expect((view.body as CarSetupView).groups[0].id).toBe('tyres');
      for (const id of ['999', 'abc']) expect((await request(app).get(`/api/setups/${id}`)).status).toBe(404);
    });

    it("names the game's setup files of the car on the session's runs and the car's setups", async () => {
      sessionDb.upsertTelemetryMetadata({ filename: 'spa.duckdb', filePath: 'C:/t/spa.duckdb', mtimeMs: 1, fileSizeBytes: 1, trackName: 'Spa',
        sessionType: 'P', timestampStr: '', timestampEpochMs: 5000, lapsCount: 3 }, 'sess_1');
      storeTelemetryFileSetup(sessionDb.getDb(), 'spa.duckdb', decodeCarSetup(carSetupJson()));
      const settingsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-settings-'));
      try {
        fs.mkdirSync(path.join(settingsDir, 'Spa'));
        fs.writeFileSync(path.join(settingsDir, 'Spa', 'Race.svm'), svmText({ veh: null, vehicleClass: 'Ferrari_499P Hyper WEC2026' }));
        fs.writeFileSync(path.join(settingsDir, 'Spa', 'Bmw.svm'), svmText());
        const withFiles = express();
        withFiles.use('/api', createSessionRouter({ sessionDb, settingsDir, getScanStatus: () => ({ dataRevision: 'test:1' }) } as unknown as ServerContext));
        const session = (await request(withFiles).get('/api/session/sess_1/setups')).body as SessionSetups;
        expect(session.runs.map(run => run.fileNames)).toEqual([['Race']]);
        const car = (await request(withFiles).get('/api/car/hyper-ferrari-499p/setups')).body as CarSetups;
        expect(car.setups.map(use => use.fileNames)).toEqual([['Race']]);
        expect(car.files).toEqual([expect.objectContaining({ folder: 'Spa', name: 'Race', notes: '', carSetupKeys: [session.runs[0].carSetupKey] })]);
        // Without the folder: no files, nothing named.
        expect(((await request(app).get('/api/car/hyper-ferrari-499p/setups')).body as CarSetups).files).toEqual([]);
      } finally { fs.rmSync(settingsDir, { recursive: true, force: true }); }
    });

    it("opens a car's setup file by folder and name, and nothing else", async () => {
      sessionDb.upsertTelemetryMetadata({ filename: 'spa.duckdb', filePath: 'C:/t/spa.duckdb', mtimeMs: 1, fileSizeBytes: 1, trackName: 'Spa',
        sessionType: 'P', timestampStr: '', timestampEpochMs: 5000, lapsCount: 3 }, 'sess_1');
      storeTelemetryFileSetup(sessionDb.getDb(), 'spa.duckdb', decodeCarSetup(carSetupJson()));
      const settingsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-settings-'));
      try {
        fs.mkdirSync(path.join(settingsDir, 'Spa'));
        fs.writeFileSync(path.join(settingsDir, 'Spa', 'Race.svm'), svmText({ veh: null, vehicleClass: 'Ferrari_499P Hyper WEC2026' }));
        fs.writeFileSync(path.join(settingsDir, 'Spa', 'Bmw.svm'), svmText());
        // A setup file beside the settings folder: no address may reach it.
        fs.writeFileSync(path.join(settingsDir, 'Outside.svm'), svmText({ veh: null, vehicleClass: 'Ferrari_499P Hyper WEC2026' }));
        const withFiles = express();
        withFiles.use('/api', createSessionRouter({ sessionDb, settingsDir, getScanStatus: () => ({ dataRevision: 'test:1' }) } as unknown as ServerContext));
        const file = await request(withFiles).get('/api/car/hyper-ferrari-499p/setup-files/Spa/Race');
        expect(file.status).toBe(200);
        const view = file.body as SetupViewContent;
        expect(view).toMatchObject({ symmetric: true, gears: [] });
        expect(view).not.toHaveProperty('id');
        const wing = view.groups.flatMap(group => group.rows).find(row => row.id === 'VM_REAR_WING');
        expect(wing?.value).toEqual({ key: 'VM_REAR_WING', label: '8.8 deg', position: 23, firstPosition: 0, lastPosition: 29 });
        for (const url of [
          '/api/car/hyper-no-such-car/setup-files/Spa/Race',
          '/api/car/hyper-ferrari-499p/setup-files/Spa/Bmw',
          '/api/car/hyper-ferrari-499p/setup-files/Spa/Missing',
          '/api/car/hyper-ferrari-499p/setup-files/Spa/..%2FOutside',
          '/api/car/hyper-ferrari-499p/setup-files/..%2FSpa/Race',
          '/api/car/hyper-ferrari-499p/setup-files/Spa/Race.svm',
        ]) {
          const missing = await request(withFiles).get(url);
          expect([url, missing.status, missing.body]).toEqual([url, 404, { error: 'Setup file not found' }]);
        }
      } finally { fs.rmSync(settingsDir, { recursive: true, force: true }); }
    });

    it("saves, reads, edits and deletes a setup of the car's library, and keeps it when the sessions are cleared", async () => {
      sessionDb.upsertTelemetryMetadata({ filename: 'spa.duckdb', filePath: 'C:/t/spa.duckdb', mtimeMs: 1, fileSizeBytes: 1, trackName: 'Spa',
        sessionType: 'P', timestampStr: '', timestampEpochMs: 5000, lapsCount: 3 }, 'sess_1');
      storeTelemetryFileSetup(sessionDb.getDb(), 'spa.duckdb', decodeCarSetup(carSetupJson()));
      const settingsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-settings-'));
      try {
        fs.mkdirSync(path.join(settingsDir, 'Spa'));
        fs.writeFileSync(path.join(settingsDir, 'Spa', 'Race.svm'), svmText({ veh: null, vehicleClass: 'Ferrari_499P Hyper WEC2026' }));
        fs.writeFileSync(path.join(settingsDir, 'Spa', 'Bmw.svm'), svmText());
        fs.writeFileSync(path.join(settingsDir, 'Outside.svm'), svmText({ veh: null, vehicleClass: 'Ferrari_499P Hyper WEC2026' }));
        const api = express();
        api.use(express.json());
        api.use('/api', createSessionRouter({ sessionDb, settingsDir, getScanStatus: () => ({ dataRevision: 'test:1' }) } as unknown as ServerContext));
        const base = '/api/car/hyper-ferrari-499p';
        const [use] = ((await request(api).get(`${base}/setups`)).body as CarSetups).setups;
        expect(use).toMatchObject({ savedNames: [], latestSession: 'race', latestConditions: 'dry' });
        const circuit = { layoutKey: use.layoutKey, trackVenue: use.trackVenue, trackCourse: use.trackCourse };
        const body = { source: { setupId: use.setupId }, name: '  Quali  ', note: ' Low fuel ', circuit, session: 'qualifying', conditions: 'dry' };
        const created = await request(api).post(`${base}/saved-setups`).send(body);
        expect(created.status).toBe(201);
        const saved = created.body as SavedSetup;
        expect(saved).toMatchObject({ name: 'Quali', note: 'Low fuel', ...circuit, track: use.track, session: 'qualifying', conditions: 'dry',
          sourceKind: 'driven', sourceLabel: null, carSetupKeys: [use.carSetupKey] });
        const fromFile = await request(api).post(`${base}/saved-setups`).send({ ...body, source: { folder: 'Spa', name: 'Race' }, name: 'From file' });
        expect([fromFile.status, fromFile.body]).toEqual([201, expect.objectContaining({ sourceKind: 'file', sourceLabel: 'Spa/Race', carSetupKeys: [use.carSetupKey] })]);
        // The name is taken on this circuit whatever its case.
        expect(await request(api).post(`${base}/saved-setups`).send({ ...body, name: 'QUALI' }))
          .toMatchObject({ status: 409, body: { error: `A saved setup named "Quali" already exists for this car on ${use.track}.` } });
        // Malformed bodies: 400 with a plain message.
        for (const bad of [{ ...body, name: '   ' }, { ...body, name: 'x'.repeat(81) }, { ...body, note: 'x'.repeat(2001) }, { ...body, note: 3 },
          { ...body, session: 'practice' }, { ...body, conditions: 'damp' }, { ...body, circuit: { ...circuit, layoutKey: 'nowhere' } },
          { ...body, circuit: undefined }, { ...body, source: { setupId: String(use.setupId) } }, { ...body, source: { setupId: use.setupId, folder: 'Spa', name: 'Race' } }, [body]]) {
          const response = await request(api).post(`${base}/saved-setups`).send(bad);
          expect([response.status, typeof (response.body as { error?: unknown }).error]).toEqual([400, 'string']);
        }
        // Sources the car does not have; a folder or name never makes a path.
        for (const [source, error] of [[{ setupId: 999 }, 'Setup not found'], [{ folder: 'Spa', name: 'Bmw' }, 'Setup file not found'],
          [{ folder: 'Spa', name: '../Outside' }, 'Setup file not found'], [{ folder: '..', name: 'Outside' }, 'Setup file not found'],
          [{ folder: settingsDir, name: 'Outside' }, 'Setup file not found'], [{ folder: 'Spa', name: 'Race.svm' }, 'Setup file not found']] as const) {
          expect(await request(api).post(`${base}/saved-setups`).send({ ...body, name: 'Other', source })).toMatchObject({ status: 404, body: { error } });
        }
        expect(await request(api).post('/api/car/hyper-no-such-car/saved-setups').send(body)).toMatchObject({ status: 404, body: { error: 'Car not found' } });
        // Listed on the car, named on its setup and on the session's run.
        const car = (await request(api).get(`${base}/setups`)).body as CarSetups;
        expect(car.saved.map(item => item.name)).toEqual(['From file', 'Quali']);
        expect(car.setups[0].savedNames).toEqual(['From file', 'Quali']);
        expect(((await request(api).get('/api/session/sess_1/setups')).body as SessionSetups).runs[0].savedNames).toEqual(['From file', 'Quali']);
        // Read as a setup file reads: the car's ranges, no gears.
        const view = await request(api).get(`${base}/saved-setups/${saved.id}`);
        expect(view.status).toBe(200);
        expect((view.body as SetupViewContent).gears).toEqual([]);
        expect((view.body as SetupViewContent).groups.flatMap(group => group.rows).find(row => row.id === 'VM_REAR_WING')?.value)
          .toEqual({ key: 'VM_REAR_WING', label: '8.8 deg', position: 23, firstPosition: 0, lastPosition: 29 });
        for (const url of [`${base}/saved-setups/abc`, `${base}/saved-setups/999`, `/api/car/gt3-bmw-m4-lmgt3/saved-setups/${saved.id}`, `/api/car/hyper-no-such-car/saved-setups/${saved.id}`]) {
          expect(await request(api).get(url)).toMatchObject({ status: 404, body: { error: 'Saved setup not found' } });
        }
        // Edited: any of the fields, never the values.
        const patched = await request(api).patch(`${base}/saved-setups/${saved.id}`).send({ note: '  Softer  ', conditions: 'wet' });
        expect([patched.status, patched.body]).toEqual([200, expect.objectContaining({ id: saved.id, name: 'Quali', note: 'Softer', conditions: 'wet' })]);
        for (const bad of [{}, { values: [] }, { name: '' }, { session: 'warmup' }]) {
          expect((await request(api).patch(`${base}/saved-setups/${saved.id}`).send(bad)).status).toBe(400);
        }
        expect((await request(api).patch(`${base}/saved-setups/${saved.id}`).send({ name: 'from FILE' })).status).toBe(409);
        expect(await request(api).patch(`/api/car/gt3-bmw-m4-lmgt3/saved-setups/${saved.id}`).send({ note: 'x' }))
          .toMatchObject({ status: 404, body: { error: 'Saved setup not found' } });
        expect((await request(api).patch(`${base}/saved-setups/abc`).send({ note: 'x' })).status).toBe(404);
        // Clearing the sessions leaves the library.
        sessionDb.clearSessions();
        expect(((await request(api).get(`${base}/setups`)).body as CarSetups).saved.map(item => item.name)).toEqual(['From file', 'Quali']);
        expect((await request(api).get(`${base}/saved-setups/${saved.id}`)).status).toBe(200);
        // Deleted once, by its own car.
        expect((await request(api).delete(`/api/car/gt3-bmw-m4-lmgt3/saved-setups/${saved.id}`)).status).toBe(404);
        expect((await request(api).delete(`/api/car/hyper-no-such-car/saved-setups/${saved.id}`)).body).toEqual({ error: 'Car not found' });
        expect((await request(api).delete(`${base}/saved-setups/${saved.id}`)).status).toBe(204);
        expect(await request(api).delete(`${base}/saved-setups/${saved.id}`)).toMatchObject({ status: 404, body: { error: 'Saved setup not found' } });
        expect(((await request(api).get(`${base}/setups`)).body as CarSetups).saved.map(item => item.name)).toEqual(['From file']);
      } finally { fs.rmSync(settingsDir, { recursive: true, force: true }); }
    });

    it("GET /api/track/:trackName lists that layout's sessions without drivers and only its own benchmarks", async () => {
      const res = await request(app).get('/api/track/Monza');

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('total', 1);
      expect(res.body).toHaveProperty('sessions', [expect.objectContaining({ id: 'sess_2' })]);
      expect(res.body).not.toHaveProperty('sessions.0.drivers');
      expect(res.body).toHaveProperty('benchmarks', [expect.objectContaining({ trackName: 'Monza' })]);
    });

    it('GET /api/track/:trackName returns every progression point, not one page of them', async () => {
      const template = mockSessions.find(session => session.trackVenue === 'Spa');
      if (!template) throw new Error('Spa fixture missing');
      const many = Array.from({ length: 230 }, (_, index) => ({
        ...structuredClone(template), id: `spa_many_${index}`, filename: `spa_many_${index}.xml`, filePath: `spa_many_${index}.xml`, timestamp: 5000 + index,
      }));
      const bigDb = createSessionDb(many);
      const bigApp = express();
      bigApp.use('/api', createSessionRouter({ sessionDb: bigDb, getScanStatus: () => ({ dataRevision: 'test:2' }) } as unknown as ServerContext));
      try {
        const res = await request(bigApp).get('/api/track/Spa');
        expect(res.body).toHaveProperty('sessions', expect.objectContaining({ length: 25 }));
        expect(res.body).toHaveProperty('progression', expect.objectContaining({ length: 230 }));
        expect(res.body).toHaveProperty('progression.0.sessionId', 'spa_many_0');
        expect(res.body).toHaveProperty('progression.229.sessionId', 'spa_many_229');
      } finally { bigDb.close(); }
    });

    it('GET /api/track/:trackName has no benchmarks before the table is first downloaded', async () => {
      referenceCache.load.mockReturnValue(null);
      const res = await request(app).get('/api/track/Spa');
      expect(res.body).toHaveProperty('total', 1);
      expect(res.body).toHaveProperty('benchmarks', []);
    });

    it("GET /api/compare/laps keeps only the player's laps unless playerOnly=false", async () => {
      const playerOnly = await request(app).get('/api/compare/laps?track=Monza');
      const everyone = await request(app).get('/api/compare/laps?track=Monza&playerOnly=false');

      expect(playerOnly.status).toBe(200);
      expect(playerOnly.body).toHaveProperty('laps', []);
      expect(everyone.body).toHaveProperty('laps', [expect.objectContaining({ driverName: 'Driver Beta' })]);
      expect(everyone.body).toHaveProperty('benchmarks', [expect.objectContaining({ trackName: 'Monza' })]);
    });

    it.each(['-1', '1.5', 'NaN', ''])('GET /api/compare/laps rejects invalid driver ordinals (%s)', async ordinal => {
      const response = await request(app).get(`/api/compare/laps?driverOrdinal=${encodeURIComponent(ordinal)}`);
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', expect.stringMatching(/driverOrdinal/));
    });

    it('GET /api/compare/laps telemetry picker returns only its page without loading sessions or benchmarks', async () => {
      referenceCache.load.mockClear();
      const readSession = vi.spyOn(sessionDb, 'getSessionById');
      const response = await request(app).get('/api/compare/laps?track=Spa&telemetryOnly=true');
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ laps: [], total: 0, page: 1, pageSize: 50 });
      expect(response.body).not.toHaveProperty('playerBestLap');
      expect(response.body).not.toHaveProperty('benchmarks');
      expect(referenceCache.load).not.toHaveBeenCalled();
      expect(readSession).not.toHaveBeenCalled();
    });

    it.each(['sort=best', 'sessionType=Race', 'condition=Foggy'])('GET /api/compare/laps rejects unknown picker params (%s)', async param => {
      const response = await request(app).get(`/api/compare/laps?track=Spa&telemetryOnly=true&${param}`);
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', expect.stringMatching(param.split('=')[0]));
    });

    it('GET /api/compare/laps accepts the telemetry picker sort and filters and lists car types', async () => {
      const response = await request(app).get('/api/compare/laps?track=Spa&telemetryOnly=true&sort=recent&sessionType=quali&condition=Dynamic%20Weather&carType=BMW');
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ laps: [], total: 0, carTypes: [] });
    });

    it('GET /api/compare/laps accepts the exact-driver and excluded-lap options of the reference suggestion', async () => {
      const response = await request(app).get('/api/compare/laps?track=Spa&telemetryOnly=true&driver=Driver%20Alpha&driverExact=true&excludeSessionId=sess_1&excludeLapOrdinal=0&pageSize=1&page=2');
      expect(response.status).toBe(200);
      expect(response.body).not.toHaveProperty('carTypes');
      expect((await request(app).get('/api/compare/laps?track=Spa&telemetryOnly=true&excludeLapOrdinal=-1')).status).toBe(400);
    });

    it('GET /api/compare/laps without a track has no benchmarks', async () => {
      const res = await request(app).get('/api/compare/laps?playerOnly=false');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('benchmarks', []);
    });
  });
});
