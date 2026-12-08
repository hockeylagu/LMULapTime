import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { DetailedSession, LapData } from '../../../../shared/types/index.js';
import type { CarSetupUse, SavedSetup, SavedSetupBody, SavedSetupCreate, SetupCircuit } from '../../../../shared/types/cars/carSetup.js';
import { setupViewValues } from '../../../../shared/domain/setups/setupView.js';
import { initDbSchema } from '../../../../server/core/dbSchema.js';
import { clearSessions, upsertSession } from '../../../../server/core/dbSessionStore.js';
import { clearTelemetryCache, upsertTelemetryMetadata } from '../../../../server/core/dbTelemetryStore.js';
import { queryCarSetupFile, queryCarSetups, querySavedSetupView, querySessionSetups, querySetupView, replaceSavedSetup, saveCarSetup,
  type SavedSetupWrite } from '../../../../server/core/setups/queries.js';
import { deleteSavedSetup } from '../../../../server/core/setups/savedStore.js';
import { readCarSetup, storeTelemetryFileSetup } from '../../../../server/core/setups/store.js';
import { decodeCarSetup } from '../../../../server/telemetry/carSetup.js';
import { carModelId } from '../../../../shared/domain/vehicleMapping.js';
import { carSetupJson, FIXED_WING } from '../../../helpers/carSetupFixture.js';
import { setupFile, svmText } from '../../setups/svmFixture.js';
import { markGuestSession } from '../../../../server/core/sessionSummaries/store.js';

interface Drive { id: string; day: string; car?: string; venue?: string; course?: string; type?: DetailedSession['sessionType']; wet?: boolean; }

function insertSession(db: Database.Database, { id, day, car = 'BMW M4 LMGT3', venue = 'Monza', course = 'GP', type = 'Practice', wet }: Drive): void {
  const lap: LapData = { lapNumber: 1, position: 1, lapTime: 105, s1: 30, s2: 30, s3: 45, topSpeed: 250, fCompound: 'Dry', rCompound: 'Dry', isPitStop: false, isValid: true };
  const driver = { name: 'Player', carType: car, carClass: 'GT3', carNumber: '1', teamName: '', isPlayer: true, position: 1, classPosition: 1,
    bestLapTime: 105, bestLapNumber: 1, bestS1: 30, bestS2: 30, bestS3: 45, theoreticalBest: 105, declaredLapsCount: 1, laps: [lap], bestLapWet: wet };
  const session: DetailedSession = { id, filename: `${id}.xml`, filePath: `${id}.xml`, trackVenue: venue, trackCourse: course, trackEvent: '',
    trackLengthMeters: 5793, timeString: `${day} 12:00:00`, timestamp: Date.parse(`${day}T12:00:00Z`), sessionType: type, sessionName: 'P1',
    driversCount: 1, playerDriver: driver, drivers: [driver] };
  upsertSession(db, session, session.filePath, 1, 1);
}

/** A run: a telemetry file owned by the session, read with the given setup (a fixture change or none). */
function insertRun(db: Database.Database, sessionId: string, filename: string, startIso: string, setup: string | null,
  { laps = 4, carName = 'Some Other Car' }: { laps?: number; carName?: string } = {}): void {
  upsertTelemetryMetadata(db, { filename, filePath: `C:/t/${filename}`, mtimeMs: 1, fileSizeBytes: 1, trackName: 'Monza', sessionType: 'P',
    timestampStr: startIso, timestampEpochMs: Date.parse(startIso), lapsCount: laps, carType: carName }, sessionId);
  storeTelemetryFileSetup(db, filename, setup === null ? null : decodeCarSetup(setup));
}

function withDb(run: (db: Database.Database) => void): void {
  const db = new Database(':memory:');
  try { initDbSchema(db); run(db); } finally { db.close(); }
}

const moreFuel = carSetupJson({ VM_FUEL_LEVEL: { value: 60, maxValue: 120, stringValue: '60.0L (24.1 laps)' } });
const moreWing = carSetupJson({ VM_REAR_WING: { value: 24, maxValue: 30, stringValue: '9.3 deg' } });
const BMW = carModelId('GT3', 'BMW M4 LMGT3');

const capacity = (litres: string) => ({ value: 0, maxValue: 1, stringValue: litres });
describe('setup queries', () => {
  it("lists a session's runs with laps and what differs from the main run's setup", () => withDb(db => {
    insertSession(db, { id: 's1', day: '2026-06-01' });
    insertRun(db, 's1', 'run4.duckdb', '2026-06-01T12:40:00Z', moreWing, { laps: 6 });
    insertRun(db, 's1', 'run1.duckdb', '2026-06-01T12:00:00Z', carSetupJson());
    // The game's zero-lap file before a run was never driven, whatever setup it holds.
    insertRun(db, 's1', 'garage.duckdb', '2026-06-01T12:10:00Z', moreWing, { laps: 0 });
    insertRun(db, 's1', 'run2.duckdb', '2026-06-01T12:20:00Z', moreFuel, { laps: 6 });
    insertRun(db, 's1', 'run3.duckdb', '2026-06-01T12:30:00Z', null, { laps: 2 });
    const result = querySessionSetups(db, 's1', [])!;
    expect(result.runs.map(run => [run.run, run.laps, run.main])).toEqual([[1, 4, false], [2, 6, false], [3, 2, false], [4, 6, true]]);
    expect(result.runs[0]).not.toHaveProperty('filename');
    const [first, second, none, main] = result.runs;
    expect(result.setup?.id).toBe(main.setupId);
    expect(result.setup?.carSetupKey).toBe(main.carSetupKey);
    expect(result.fixedSetup).toBe(false);
    expect(main).toMatchObject({ startTimestamp: Date.parse('2026-06-01T12:40:00Z'), changes: null });
    expect(none).toMatchObject({ setupId: null, carSetupKey: null, changes: null });
    expect(first.carSetupKey).toBe(second.carSetupKey);
    expect(first.carSetupKey).not.toBe(main.carSetupKey);
    // Before is the main run's label, after this run's.
    expect(first.changes).toEqual([expect.objectContaining({ key: 'VM_REAR_WING', before: '9.3 deg', after: '8.8 deg', perRun: false })]);
    expect(second.changes?.map(change => [change.key, change.before, change.after, change.perRun])).toEqual([
      ['VM_REAR_WING', '9.3 deg', '8.8 deg', false], ['VM_FUEL_LEVEL', '50.0L (20.1 laps)', '60.0L (24.1 laps)', true],
    ]);
  }));

  it('keeps every file when none has a lap, and gives an empty list without telemetry and null for an unknown session', () => withDb(db => {
    insertSession(db, { id: 's1', day: '2026-06-01' });
    expect(querySessionSetups(db, 's1', [])).toEqual({ sessionId: 's1', runs: [], setup: null, fixedSetup: false });
    insertRun(db, 's1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson(), { laps: 0 });
    insertRun(db, 's1', 'b.duckdb', '2026-06-01T12:10:00Z', moreWing, { laps: 0 });
    const result = querySessionSetups(db, 's1', [])!;
    expect(result.runs.map(run => [run.run, run.main])).toEqual([[1, false], [2, true]]);
    expect(result.setup?.id).toBe(result.runs[1].setupId);
    expect(querySessionSetups(db, 'missing', [])).toBeNull();
  }));

  it("states whether the main run's session fixed the setup", () => withDb(db => {
    insertSession(db, { id: 's1', day: '2026-06-01' });
    insertRun(db, 's1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson(), { laps: 2 });
    insertRun(db, 's1', 'b.duckdb', '2026-06-01T12:10:00Z', carSetupJson({ VM_REAR_WING: FIXED_WING }), { laps: 5 });
    const result = querySessionSetups(db, 's1', [])!;
    expect(result.fixedSetup).toBe(true);
    // One setup content, whatever the session's rule.
    expect(result.runs.map(run => [run.setupId, run.main, run.changes])).toEqual([[result.setup?.id, false, []], [result.setup?.id, true, null]]);
    expect(querySessionSetups(db, 'missing', [])).toBeNull();
  }));

  it('gives the settings fixed sessions left free: per run, and per car setup only when every run is fixed with them known', () => withDb(db => {
    const lockedCamber = carSetupJson({ VM_REAR_WING: FIXED_WING, 'WM_CAMBER-W_FL': { value: 12, maxValue: 16, stringValue: '-2.20 deg', isFreeSetting: false } });
    const wingOnly = decodeCarSetup(carSetupJson({ VM_REAR_WING: FIXED_WING }))!.freeKeys;
    insertSession(db, { id: 'f1', day: '2026-06-01' });
    insertRun(db, 'f1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson({ VM_REAR_WING: FIXED_WING }), { laps: 3 });
    insertRun(db, 'f1', 'b.duckdb', '2026-06-01T12:10:00Z', lockedCamber, { laps: 5 });
    insertRun(db, 'f1', 'c.duckdb', '2026-06-01T12:20:00Z', null, { laps: 1 });
    const session = querySessionSetups(db, 'f1', [])!;
    expect(session.runs.map(run => run.freeKeys)).toEqual([wingOnly, wingOnly.filter(key => key !== 'WM_CAMBER-W_FL'), null]);
    // One setup driven fixed twice: the union of what each session left free.
    const [use] = queryCarSetups(db, BMW, [])!.setups;
    expect(use).toMatchObject({ fixedSetup: true, freeKeys: wingOnly, runs: 2 });

    // A fixed run whose free settings are not known (read before they were kept, its recording gone): nothing to trim.
    db.prepare("DELETE FROM telemetry_file_free_settings WHERE filename='a.duckdb'").run();
    expect(querySessionSetups(db, 'f1', [])!.runs[0].freeKeys).toBeNull();
    expect(queryCarSetups(db, BMW, [])!.setups[0].freeKeys).toBeNull();
    insertRun(db, 'f1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson({ VM_REAR_WING: FIXED_WING }), { laps: 3 });
    expect(queryCarSetups(db, BMW, [])!.setups[0].freeKeys).toEqual(wingOnly);

    // A later open run of the same setup: open, so whole.
    insertSession(db, { id: 'o1', day: '2026-06-02' });
    insertRun(db, 'o1', 'o.duckdb', '2026-06-02T12:00:00Z', carSetupJson());
    expect(queryCarSetups(db, BMW, [])!.setups[0]).toMatchObject({ fixedSetup: false, freeKeys: null, runs: 3 });
    expect(querySessionSetups(db, 'o1', [])!.runs[0].freeKeys).toBeNull();
    // An open run first, then a fixed one: fixed by its latest run, still whole.
    insertSession(db, { id: 'f2', day: '2026-06-03' });
    insertRun(db, 'f2', 'd.duckdb', '2026-06-03T12:00:00Z', carSetupJson({ VM_REAR_WING: FIXED_WING }));
    expect(queryCarSetups(db, BMW, [])!.setups[0]).toMatchObject({ fixedSetup: true, freeKeys: null, runs: 4 });
  }));

  it('lists each car setup driven in the car per layout, latest first, by the session player car', () => withDb(db => {
    insertSession(db, { id: 'm1', day: '2026-06-01' });
    insertSession(db, { id: 'm2', day: '2026-06-03' });
    insertSession(db, { id: 'c1', day: '2026-06-02', course: 'Curva Grande Circuit' });
    insertSession(db, { id: 'l1', day: '2026-06-04', car: 'Lexus RCF LMGT3' });
    insertRun(db, 'm1', 'm1a.duckdb', '2026-06-01T12:00:00Z', carSetupJson());
    insertRun(db, 'm1', 'm1b.duckdb', '2026-06-01T12:20:00Z', moreFuel);
    insertRun(db, 'm2', 'm2a.duckdb', '2026-06-03T12:00:00Z', moreFuel);
    insertRun(db, 'm2', 'm2b.duckdb', '2026-06-03T12:20:00Z', moreWing);
    // A zero-lap garage file with a setup never driven is not a run.
    insertRun(db, 'm2', 'm2z.duckdb', '2026-06-03T12:30:00Z', carSetupJson({ 'WM_CAMBER-W_FL': { value: 3, maxValue: 16, stringValue: '-3.00 deg' } }), { laps: 0 });
    insertRun(db, 'c1', 'c1a.duckdb', '2026-06-02T12:00:00Z', carSetupJson());
    // The file names a BMW, but its session's player drove the Lexus.
    insertRun(db, 'l1', 'l1a.duckdb', '2026-06-04T12:00:00Z', carSetupJson(), { carName: 'BMW M4 LMGT3' });
    const result = queryCarSetups(db, BMW, [])!;
    expect(result.id).toBe(BMW);
    expect(result.setups.map(use => use.layoutKey)).toEqual(['monza_gp', 'monza_gp', 'monza_curvagrande']);
    // Both Monza setups were last driven in m2 (the session's time): that tie goes by key, so read them by their runs.
    const [wing, base] = result.setups.slice(0, 2).sort((a, b) => a.runs - b.runs);
    const curva = result.setups[2];
    expect([wing, base, curva].map(use => [use.layoutKey, use.sessions, use.runs, use.latestSessionId])).toEqual([
      ['monza_gp', 1, 1, 'm2'],
      ['monza_gp', 2, 3, 'm2'],
      ['monza_curvagrande', 1, 1, 'c1'],
    ]);
    expect(base.carSetupKey).toBe(curva.carSetupKey);
    expect(wing.carSetupKey).not.toBe(base.carSetupKey);
    expect(base).toMatchObject({ trackVenue: 'Monza', trackCourse: 'GP', fixedSetup: false });
    expect(querySetupView(db, wing.setupId)?.carSetupKey).toBe(wing.carSetupKey);
    expect(base.track).not.toBe(curva.track);
    expect(base.firstDrivenTimestamp).toBeLessThan(base.lastDrivenTimestamp);
    // The latest run's setup represents it: the m2 run with more fuel.
    expect(querySetupView(db, base.setupId)?.groups.find(group => group.id === 'fuel')?.rows[0].value?.label).toBe('60.0L (24.1 laps)');
    expect(queryCarSetups(db, 'gt3-no-such-car', [])).toBeNull();
    // The latest run's session rule: a later fixed-setup run of the same setup marks it fixed.
    insertSession(db, { id: 'm3', day: '2026-06-05' });
    insertRun(db, 'm3', 'm3a.duckdb', '2026-06-05T12:00:00Z', carSetupJson({ VM_REAR_WING: { ...FIXED_WING, value: 24, stringValue: '9.3 deg' } }));
    expect(queryCarSetups(db, BMW, [])!.setups[0]).toMatchObject({ carSetupKey: wing.carSetupKey, latestSessionId: 'm3', fixedSetup: true, sessions: 2 });
  }));

  it('leaves a one-position readout out of the run changes', () => withDb(db => {
    insertSession(db, { id: 's1', day: '2026-06-01' });
    insertRun(db, 's1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson({ VM_FUEL_CAPACITY: capacity('25.8L (12.1 laps)') }), { laps: 2 });
    insertRun(db, 's1', 'b.duckdb', '2026-06-01T12:10:00Z', carSetupJson({ VM_FUEL_CAPACITY: capacity('28.0L (11.2 laps)'), VM_REAR_WING: { value: 24, maxValue: 30, stringValue: '9.3 deg' } }), { laps: 5 });
    expect(querySessionSetups(db, 's1', [])!.runs[0].changes?.map(change => change.key)).toEqual(['VM_REAR_WING']);
  }));

  it('names the setup files of the car each setup reads the same as, and each file its setups', () => withDb(db => {
    insertSession(db, { id: 'm1', day: '2026-06-01' });
    insertSession(db, { id: 'l1', day: '2026-06-02', car: 'Lexus RCF LMGT3' });
    insertRun(db, 'm1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson(), { laps: 2 });
    insertRun(db, 'm1', 'b.duckdb', '2026-06-01T12:10:00Z', moreWing, { laps: 5 });
    insertRun(db, 'm1', 'c.duckdb', '2026-06-01T12:20:00Z', null, { laps: 1 });
    insertRun(db, 'm1', 'd.duckdb', '2026-06-01T12:30:00Z', moreFuel, { laps: 3 });
    insertRun(db, 'l1', 'l.duckdb', '2026-06-02T12:00:00Z', carSetupJson(), { laps: 3 });
    const files = [
      setupFile(svmText(), { folder: 'Monza', name: 'Race', savedTimestamp: 1 }),
      setupFile(svmText(), { folder: 'Spa', name: 'Race', savedTimestamp: 1 }),
      setupFile(svmText({ changes: { REARWING: { RWSetting: '24//9.3 deg' } } }), { folder: 'Monza', name: 'Wing', savedTimestamp: 3 }),
      setupFile(svmText({ changes: { REARWING: { RWSetting: '20//7.0 deg' }, GENERAL: { Notes: '"Try"' } } }), { folder: 'Monza', name: 'Unused', savedTimestamp: 2 }),
      setupFile(svmText({ veh: null, vehicleClass: 'Lexus_RCF_GT3 GT3' }), { folder: 'Monza', name: 'Lexus', savedTimestamp: 9 }),
    ];
    // A per-run difference (more fuel) still reads the same; a run without a setup names none.
    const session = querySessionSetups(db, 'm1', files)!;
    expect(session.runs.map(run => run.fileNames)).toEqual([['Race'], ['Wing'], [], ['Race']]);
    // The same labels in another car name only that car's files.
    expect(querySessionSetups(db, 'l1', files)!.runs.map(run => run.fileNames)).toEqual([['Lexus']]);
    // A guest's session still names its own car's files; the car's driven setups leave it out.
    markGuestSession(db, 'l1', true, 1);
    expect(querySessionSetups(db, 'l1', files)!.runs.map(run => run.fileNames)).toEqual([['Lexus']]);
    expect(queryCarSetups(db, carModelId('GT3', 'Lexus RCF LMGT3'), files)!.setups).toEqual([]);
    markGuestSession(db, 'l1', false, 2);
    const [base, wing] = session.runs.map(run => run.carSetupKey!);
    const car = queryCarSetups(db, BMW, files)!;
    expect(Object.fromEntries(car.setups.map(use => [use.carSetupKey, use.fileNames]))).toEqual({ [base]: ['Race'], [wing]: ['Wing'] });
    expect(car.files).toEqual([
      { folder: 'Monza', name: 'Wing', savedTimestamp: 3, notes: '', carSetupKeys: [wing] },
      { folder: 'Monza', name: 'Unused', savedTimestamp: 2, notes: 'Try', carSetupKeys: [] },
      { folder: 'Monza', name: 'Race', savedTimestamp: 1, notes: '', carSetupKeys: [base] },
      { folder: 'Spa', name: 'Race', savedTimestamp: 1, notes: '', carSetupKeys: [base] },
    ]);
    // A listed car with files and no driven setup answers its files; an unknown id stays null.
    const mercedes = carModelId('GT3', 'Mercedes-AMG LMGT3');
    const amg = setupFile(svmText({ veh: null, vehicleClass: 'Mercedes_AMG_GT3 GT3' }), { folder: 'Fuji', name: 'Base', savedTimestamp: 4 });
    expect(queryCarSetups(db, mercedes, [...files, amg])).toEqual({ id: mercedes, setups: [],
      files: [{ folder: 'Fuji', name: 'Base', savedTimestamp: 4, notes: '', carSetupKeys: [] }], saved: [],
      // Never driven: a new setup starts where the driver last drove.
      latestCircuit: expect.objectContaining({ layoutKey: expect.any(String) as unknown }) as unknown });
    expect(queryCarSetups(db, 'gt3-no-such-car', files)).toBeNull();
  }));

  it("reads a car's setup file with each range from the latest driven setup that has it", () => withDb(db => {
    insertSession(db, { id: 'm1', day: '2026-06-01' });
    insertSession(db, { id: 'm2', day: '2026-06-03' });
    // The older setup alone has brake ducts; the latest one has another wing range.
    insertRun(db, 'm1', 'm1a.duckdb', '2026-06-01T12:00:00Z', carSetupJson({ VM_BRAKE_DUCTS: { value: 1, maxValue: 5, stringValue: 'Open 1' } }));
    insertRun(db, 'm2', 'm2a.duckdb', '2026-06-03T12:00:00Z', carSetupJson({ VM_REAR_WING: { value: 10, minValue: 2, maxValue: 40, stringValue: '5.0 deg' } }));
    const files = [
      setupFile(svmText({ changes: { BODYAERO: { BrakeDuctSetting: '2//Open 2', WaterRadiatorSetting: '3//Open 3' } } }), { folder: 'Monza', name: 'Race' }),
      setupFile(svmText({ veh: null, vehicleClass: 'Lexus_RCF_GT3 GT3' }), { folder: 'Monza', name: 'Lexus' }),
    ];
    const view = queryCarSetupFile(db, BMW, 'Monza', 'Race', files)!;
    const values = new Map(view.groups.flatMap(group => group.rows.flatMap(row => (row.value ? [[row.id, row.value] as const] : []))));
    expect(values.get('VM_REAR_WING')).toMatchObject({ label: '8.8 deg', position: 23, firstPosition: 2, lastPosition: 39 });
    expect(values.get('VM_BRAKE_DUCTS')).toMatchObject({ label: 'Open 2', position: 2, firstPosition: 0, lastPosition: 4 });
    expect(values.get('VM_WATER_RADIATOR')).toMatchObject({ label: 'Open 3', firstPosition: null, lastPosition: null });
    expect(view.gears).toEqual([]);
    // Found by its exact folder and name among the car's files only.
    expect(queryCarSetupFile(db, BMW, 'Monza', 'Lexus', files)).toBeNull();
    expect(queryCarSetupFile(db, BMW, 'Spa', 'Race', files)).toBeNull();
    expect(queryCarSetupFile(db, BMW, 'Monza', 'race', files)).toBeNull();
    expect(queryCarSetupFile(db, 'gt3-no-such-car', 'Monza', 'Race', files)).toBeNull();
    // A car with files and no driven setup reads its file with every range unknown.
    expect(queryCarSetupFile(db, carModelId('GT3', 'Lexus RCF LMGT3'), 'Monza', 'Lexus', files)?.groups
      .flatMap(group => group.rows).every(row => !row.fixed)).toBe(true);
  }));

  it("opens a car setup on its latest run's record, whatever order the files were read in", () => withDb(db => {
    insertSession(db, { id: 'm1', day: '2026-06-01' });
    insertRun(db, 'm1', 'z-early.duckdb', '2026-06-01T12:00:00Z', carSetupJson());
    insertRun(db, 'm1', 'a-late.duckdb', '2026-06-01T12:30:00Z', moreFuel);
    const [use] = queryCarSetups(db, BMW, [])!.setups;
    expect(querySessionSetups(db, 'm1', [])!.runs.map(run => run.setupId)[1]).toBe(use.setupId);
    expect(querySetupView(db, use.setupId)?.groups.find(group => group.id === 'fuel')?.rows[0].value?.label).toBe('60.0L (24.1 laps)');
  }));

  it("gives each setup the tags of its latest run's session: qualifying or race, wet or dry by the best lap", () => withDb(db => {
    insertSession(db, { id: 'p1', day: '2026-06-01' });
    insertSession(db, { id: 'q1', day: '2026-06-02', type: 'Qualifying', wet: true });
    insertSession(db, { id: 'c1', day: '2026-06-03', course: 'Curva Grande Circuit', type: 'Race' });
    insertRun(db, 'p1', 'p1.duckdb', '2026-06-01T12:00:00Z', carSetupJson());
    insertRun(db, 'q1', 'q1.duckdb', '2026-06-02T12:00:00Z', carSetupJson());
    insertRun(db, 'c1', 'c1.duckdb', '2026-06-03T12:00:00Z', moreWing);
    expect(queryCarSetups(db, BMW, [])!.setups.map(use => [use.latestSessionId, use.latestSession, use.latestConditions])).toEqual([
      ['c1', 'race', 'dry'], ['q1', 'qualifying', 'wet'],
    ]);
  }));
});

const MONZA: SetupCircuit = { layoutKey: 'monza_gp', trackVenue: 'Monza', trackCourse: 'GP' };
const CURVA: SetupCircuit = { layoutKey: 'monza_curvagrande', trackVenue: 'Monza', trackCourse: 'Curva Grande Circuit' };
const LEXUS = carModelId('GT3', 'Lexus RCF LMGT3');
const BMW_CAR = { carClass: 'GT3', model: 'BMW M4 LMGT3' };

const create = (source: SavedSetupCreate['source'], extra: Partial<SavedSetupCreate> = {}): SavedSetupCreate =>
  ({ source, name: 'Race', note: '', circuit: MONZA, session: 'race', conditions: 'dry', ...extra });

function written(result: SavedSetupWrite): SavedSetup {
  if (!('saved' in result)) throw new Error(result.error);
  return result.saved;
}

const storedLines = (db: Database.Database, id: number) => db.prepare(`SELECT setting_key key,position,label FROM saved_setup_settings
  WHERE saved_setup_id=? ORDER BY setting_key`).all(id);

/** Two BMW runs of one setup (the second with more fuel), one with more wing, and a Lexus run of the same setup. */
function drive(db: Database.Database): { base: CarSetupUse; wing: CarSetupUse } {
  insertSession(db, { id: 'm1', day: '2026-06-01' });
  insertSession(db, { id: 'l1', day: '2026-06-02', car: 'Lexus RCF LMGT3' });
  insertRun(db, 'm1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson(), { laps: 2 });
  insertRun(db, 'm1', 'b.duckdb', '2026-06-01T12:10:00Z', moreFuel, { laps: 5 });
  insertRun(db, 'm1', 'c.duckdb', '2026-06-01T12:20:00Z', moreWing, { laps: 3 });
  insertRun(db, 'l1', 'l.duckdb', '2026-06-02T12:00:00Z', carSetupJson(), { laps: 3 });
  const setups = queryCarSetups(db, BMW, [])!.setups;
  const wingKey = querySessionSetups(db, 'm1', [])!.runs[2].carSetupKey;
  return { base: setups.find(use => use.carSetupKey !== wingKey)!, wing: setups.find(use => use.carSetupKey === wingKey)! };
}

describe('saved setups', () => {
  it('saves a copy of a driven setup with every setting, and names it on the setups and runs that read the same', () => withDb(db => {
    const { base, wing } = drive(db);
    const saved = written(saveCarSetup(db, BMW, create({ setupId: base.setupId }, { note: 'Long run' }), [], 1000));
    expect(saved).toEqual<SavedSetup>({ id: saved.id, name: 'Race', note: 'Long run', ...MONZA, track: base.track, session: 'race', conditions: 'dry',
      sourceKind: 'driven', sourceLabel: null, freeKeys: null, fixed: false, createdTimestamp: 1000, updatedTimestamp: 1000, carSetupKeys: [base.carSetupKey] });
    // Every setting of the stored setup, per-run ones included (Export needs them), as position and label only.
    const record = readCarSetup(db, base.setupId)!;
    expect(storedLines(db, saved.id)).toEqual(record.settings.map(setting => ({ key: setting.key, position: setting.position, label: setting.label })));
    expect(record.settings.some(setting => setting.key === 'VM_FUEL_LEVEL')).toBe(true);
    expect(db.prepare('SELECT symmetric,source_kind,source_label,car_class,car_model FROM saved_setups WHERE id=?').get(saved.id))
      .toEqual({ symmetric: 1, source_kind: 'driven', source_label: null, car_class: 'GT3', car_model: 'BMW M4 LMGT3' });
    const car = queryCarSetups(db, BMW, [])!;
    expect(Object.fromEntries(car.setups.map(use => [use.carSetupKey, use.savedNames]))).toEqual({ [base.carSetupKey]: ['Race'], [wing.carSetupKey]: [] });
    expect(car.setups.every(use => use.fileNames.length === 0)).toBe(true);
    // A per-run difference (more fuel) still reads the same; the Lexus run of the same values is another car's.
    expect(querySessionSetups(db, 'm1', [])!.runs.map(run => run.savedNames)).toEqual([['Race'], ['Race'], []]);
    expect(querySessionSetups(db, 'l1', [])!.runs.map(run => run.savedNames)).toEqual([[]]);
    expect(queryCarSetups(db, LEXUS, [])!.saved).toEqual([]);
    // Latest saved first.
    const later = written(saveCarSetup(db, BMW, create({ setupId: wing.setupId }, { name: 'Wing' }), [], 2000));
    expect(queryCarSetups(db, BMW, [])!.saved.map(item => [item.name, item.carSetupKeys])).toEqual([['Wing', [wing.carSetupKey]], ['Race', [base.carSetupKey]]]);
    expect(later.id).toBeGreaterThan(saved.id);
  }));

  it('saves a copy of a setup file with every line, "N/A" ones included, and reads it with the car\'s ranges', () => withDb(db => {
    insertSession(db, { id: 'm1', day: '2026-06-01' });
    insertRun(db, 'm1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson({ VM_REAR_WING: { value: 10, minValue: 2, maxValue: 40, stringValue: '8.8 deg' } }));
    const [use] = queryCarSetups(db, BMW, [])!.setups;
    const plain = setupFile(svmText(), { folder: 'Monza', name: 'Race' });
    const radiator = setupFile(svmText({ changes: { BODYAERO: { WaterRadiatorSetting: '3//Open 3' } } }), { folder: 'Monza', name: 'Radiator' });
    const files = [plain, radiator];
    const fromFile = written(saveCarSetup(db, BMW, create({ folder: 'Monza', name: 'Race' }, { name: 'Baseline', session: 'qualifying', conditions: 'wet' }), files, 1000));
    expect(fromFile).toMatchObject({ name: 'Baseline', session: 'qualifying', conditions: 'wet', sourceKind: 'file', sourceLabel: 'Monza/Race', carSetupKeys: [use.carSetupKey] });
    expect(storedLines(db, fromFile.id)).toEqual([...plain.settings].sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, line]) => ({ key, position: line.index, label: line.label })));
    expect(storedLines(db, fromFile.id)).toContainEqual({ key: 'VM_PITSTOP_2', position: 50, label: 'N/A' });
    const other = written(saveCarSetup(db, BMW, create({ folder: 'Monza', name: 'Radiator' }, { name: 'Radiator' }), files, 2000));
    // The radiator line is a setting the recording does not carry: it never stops the copy naming the driven setup.
    expect(other.carSetupKeys).toEqual([use.carSetupKey]);
    const view = querySavedSetupView(db, BMW, other.id)!;
    const values = setupViewValues(view);
    expect(values.get('VM_REAR_WING')?.value).toEqual({ key: 'VM_REAR_WING', label: '8.8 deg', position: 23, firstPosition: 2, lastPosition: 39 });
    expect(values.get('VM_WATER_RADIATOR')?.value).toMatchObject({ label: 'Open 3', firstPosition: null, lastPosition: null });
    expect(values.has('VM_PITSTOP_2')).toBe(false);
    expect(view).toMatchObject({ symmetric: true, gears: [] });
    expect(view).not.toHaveProperty('id');
    // A copy: the file gone from the folder, the saved setup stays and still names the driven setup.
    expect(queryCarSetups(db, BMW, [])!.saved.map(item => item.name)).toEqual(['Radiator', 'Baseline']);
    expect([...queryCarSetups(db, BMW, [])!.setups[0].savedNames].sort()).toEqual(['Baseline', 'Radiator']);
    // Another car's id, an unknown car or id: nothing.
    expect(querySavedSetupView(db, LEXUS, other.id)).toBeNull();
    expect(querySavedSetupView(db, 'gt3-no-such-car', other.id)).toBeNull();
    expect(querySavedSetupView(db, BMW, other.id + 100)).toBeNull();
  }));

  it('answers 404 for an unknown car or a source the car does not have, never reading a path', () => withDb(db => {
    const { base } = drive(db);
    // A setup only the Lexus drove, and a BMW zero-lap garage file's setup, never driven.
    insertSession(db, { id: 'l2', day: '2026-06-03', car: 'Lexus RCF LMGT3' });
    insertRun(db, 'l2', 'l2.duckdb', '2026-06-03T12:00:00Z', carSetupJson({ VM_REAR_WING: { value: 5, maxValue: 30, stringValue: '2.0 deg' } }));
    insertRun(db, 'm1', 'z.duckdb', '2026-06-01T13:00:00Z', carSetupJson({ VM_REAR_WING: { value: 3, maxValue: 30, stringValue: '1.0 deg' } }), { laps: 0 });
    const lexusOnly = querySessionSetups(db, 'l2', [])!.runs[0].setupId!;
    const garage = db.prepare("SELECT setup_id id FROM telemetry_file_setups WHERE filename='z.duckdb'").get() as { id: number };
    const files = [setupFile(svmText(), { folder: 'Monza', name: 'Race' }), setupFile(svmText({ veh: null, vehicleClass: 'Lexus_RCF_GT3 GT3' }), { folder: 'Monza', name: 'Lexus' })];
    expect(saveCarSetup(db, 'gt3-no-such-car', create({ setupId: base.setupId }), files, 1)).toEqual({ status: 404, error: 'Car not found' });
    for (const setupId of [9999, lexusOnly, garage.id]) {
      expect(saveCarSetup(db, BMW, create({ setupId }), files, 1)).toEqual({ status: 404, error: 'Setup not found' });
    }
    for (const [folder, name] of [['Monza', 'Lexus'], ['Monza', 'race'], ['Spa', 'Race'], ['..', 'Race'], ['Monza', '../Race'], ['Monza', 'Race.svm']]) {
      expect(saveCarSetup(db, BMW, create({ folder, name }), files, 1)).toEqual({ status: 404, error: 'Setup file not found' });
    }
    expect(db.prepare('SELECT count(*) n FROM saved_setups').get()).toEqual({ n: 0 });
  }));

  it('keeps a name unique per car and circuit whatever its case, and overwrites the identity, the values kept', () => withDb(db => {
    const { base, wing } = drive(db);
    const race = written(saveCarSetup(db, BMW, create({ setupId: base.setupId }), [], 1000));
    expect(saveCarSetup(db, BMW, create({ setupId: wing.setupId }, { name: 'RACE' }), [], 2000))
      .toEqual({ status: 409, error: `A saved setup named "Race" already exists for this car on ${race.track}.` });
    // Another layout of the same facility is another circuit; so is each unknown track by venue and course.
    const curva = written(saveCarSetup(db, BMW, create({ setupId: wing.setupId }, { circuit: CURVA }), [], 2000));
    const unknownA = { layoutKey: 'unknown', trackVenue: 'Nowhere', trackCourse: 'A' };
    written(saveCarSetup(db, BMW, create({ setupId: wing.setupId }, { circuit: unknownA }), [], 2000));
    written(saveCarSetup(db, BMW, create({ setupId: wing.setupId }, { circuit: { ...unknownA, trackCourse: 'B' } }), [], 2000));
    expect(saveCarSetup(db, BMW, create({ setupId: wing.setupId }, { circuit: unknownA, name: 'race' }), [], 2000)).toMatchObject({ status: 409 });
    const lines = storedLines(db, race.id);
    // The whole identity at once, its values kept when none are sent; the creation time never changes.
    const over = (id: number, body: Partial<SavedSetupBody>, now: number) => replaceSavedSetup(db, BMW, id, { ...create({ defaults: true }), ...body }, [], [], now);
    expect(written(over(race.id, { name: 'race', note: 'Softer rear', session: 'qualifying', conditions: 'wet' }, 3000)))
      .toMatchObject({ name: 'race', note: 'Softer rear', session: 'qualifying', conditions: 'wet', updatedTimestamp: 3000, createdTimestamp: 1000 });
    // Moving onto a circuit where the name is taken is a clash; elsewhere it moves.
    expect(over(race.id, { name: 'race', circuit: CURVA }, 3004)).toMatchObject({ status: 409 });
    expect(over(curva.id, { circuit: MONZA }, 3004)).toMatchObject({ status: 409 });
    const moved = written(over(race.id, { note: 'Softer rear', circuit: { ...unknownA, trackCourse: 'C' } }, 3005));
    expect(moved).toMatchObject({ layoutKey: 'unknown', trackVenue: 'Nowhere', trackCourse: 'C', note: 'Softer rear', carSetupKeys: [base.carSetupKey] });
    expect(storedLines(db, race.id)).toEqual(lines);
    expect(over(race.id, { fixed: true }, 3006)).toMatchObject({ status: 400 });
    expect(replaceSavedSetup(db, LEXUS, race.id, create({ defaults: true }), [], [], 1)).toEqual({ status: 404, error: 'Saved setup not found' });
    expect(replaceSavedSetup(db, 'gt3-no-such-car', race.id, create({ defaults: true }), [], [], 1)).toEqual({ status: 404, error: 'Car not found' });
    // Deleted with its lines; only by its own car.
    expect(deleteSavedSetup(db, { carClass: 'GT3', model: 'Lexus RCF LMGT3' }, race.id)).toBe(false);
    expect(deleteSavedSetup(db, BMW_CAR, race.id)).toBe(true);
    expect(deleteSavedSetup(db, BMW_CAR, race.id)).toBe(false);
    expect(storedLines(db, race.id)).toEqual([]);
    expect(queryCarSetups(db, BMW, [])!.saved.some(item => item.id === race.id)).toBe(false);
  }));

  it('keeps a copy of a fixed driven setup fixed with its free keys, open on request, and deletes the keys with it', () => withDb(db => {
    insertSession(db, { id: 'f1', day: '2026-06-01' });
    insertRun(db, 'f1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson({ VM_REAR_WING: FIXED_WING }));
    const [use] = queryCarSetups(db, BMW, [])!.setups;
    const fixed = written(saveCarSetup(db, BMW, create({ setupId: use.setupId }), [], 1000));
    expect(fixed).toMatchObject({ fixed: true, freeKeys: use.freeKeys });
    expect(written(saveCarSetup(db, BMW, create({ savedId: fixed.id }, { name: 'Copy' }), [], 1000))).toMatchObject({ fixed: true, freeKeys: use.freeKeys });
    expect(written(saveCarSetup(db, BMW, create({ setupId: use.setupId }, { name: 'Open', fixed: false }), [], 1000))).toMatchObject({ fixed: false, freeKeys: use.freeKeys });
    // Without a definition no value is built, but a locked one is refused first, in plain words.
    expect(saveCarSetup(db, BMW, create({ setupId: use.setupId }, { name: 'Wing', settings: { VM_REAR_WING: 2 } }), [], 1000)).toMatchObject({ status: 400,
      error: expect.stringContaining('Locked by the fixed setup session: VM_REAR_WING.') as unknown });
  }));

  it("starts a new setup on the car's latest circuit, else the driver's, else none", () => withDb(db => {
    expect(queryCarSetups(db, BMW, [])?.latestCircuit ?? null).toBeNull();
    insertSession(db, { id: 'l1', day: '2026-06-02', car: 'Lexus RCF LMGT3', venue: 'Spa', course: '' });
    insertSession(db, { id: 'm1', day: '2026-06-01' });
    expect(queryCarSetups(db, BMW, [])!.latestCircuit).toEqual(MONZA);
    expect(queryCarSetups(db, carModelId('GT3', 'Mercedes-AMG LMGT3'), [])!.latestCircuit).toMatchObject({ trackVenue: 'Spa' });
  }));

  it("survives clearing the sessions and the telemetry cache: the driver's own data, not a cache", () => withDb(db => {
    const { base } = drive(db);
    const saved = written(saveCarSetup(db, BMW, create({ setupId: base.setupId }), [], 1000));
    const lines = storedLines(db, saved.id);
    clearSessions(db);
    clearTelemetryCache(db);
    const after = queryCarSetups(db, BMW, [])!;
    expect(after.setups).toEqual([]);
    expect(after.saved).toEqual([{ ...saved, carSetupKeys: [] }]);
    expect(storedLines(db, saved.id)).toEqual(lines);
    // With no driven setup left, every range is unknown.
    expect([...setupViewValues(querySavedSetupView(db, BMW, saved.id)!).values()].every(entry => entry.value.firstPosition === null)).toBe(true);
    // The sessions read again: the saved setup names its setup again.
    insertSession(db, { id: 'm1', day: '2026-06-01' });
    insertRun(db, 'm1', 'a.duckdb', '2026-06-01T12:00:00Z', carSetupJson());
    expect(queryCarSetups(db, BMW, [])!.setups[0].savedNames).toEqual(['Race']);
  }));
});
