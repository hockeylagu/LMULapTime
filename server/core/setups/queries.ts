import type { Database } from 'better-sqlite3';
import type { CarSetupFile, CarSetups, CarSetupSetting, CarSetupUse, CarSetupView, SavedSetup, SavedSetupCreate, SavedSetupPatch, SessionSetupRun,
  SessionSetups, SetupCircuit, SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { compareSetups } from '../../../shared/domain/setups/setupCompare.js';
import { buildSetupView } from '../../../shared/domain/setups/setupView.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { SESSION_TYPE_BY_KIND } from '../../../shared/domain/compareLapScope.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import { layoutGroup, resolveCarId, type LayoutRow } from '../sessionSummaries/carDetailQueries.js';
import { buildSetupFileView } from '../../setups/setupFileView.js';
import { carSetupFiles, type SetupFile } from '../../setups/setupFolder.js';
import { readsSameAs } from '../../setups/setupMatch.js';
import type { SetupLines, SvmCar } from '../../setups/svmReader.js';
import { carSetupKey, readCarSetup, readFreeSettingKeys } from './store.js';
import { insertSavedSetup, readSavedSetups, savedNameClash, updateSavedSetup, type SavedSetupFields, type StoredSavedSetup } from './savedStore.js';

/** One stored setup grouped for reading, with its same-setup key (computed, never stored); null for an unknown id. */
export function querySetupView(db: Database, id: number): CarSetupView | null {
  const setup = readCarSetup(db, id);
  return setup ? { id, carSetupKey: carSetupKey(setup), ...buildSetupView(setup) } : null;
}

/** Stored setup views read once per query. */
function setupReader(db: Database): (id: number) => CarSetupView | null {
  const read = new Map<number, CarSetupView | null>();
  return id => {
    if (!read.has(id)) read.set(id, querySetupView(db, id));
    return read.get(id) ?? null;
  };
}

/** The setup files or saved setups (of one car) each stored setup reads the same as, matched once per query. */
function linesMatcher<T extends SetupLines>(db: Database, candidates: readonly T[]): (id: number) => T[] {
  const read = new Map<number, T[]>();
  return id => {
    if (!candidates.length) return [];
    if (!read.has(id)) {
      const setup = readCarSetup(db, id);
      read.set(id, setup ? candidates.filter(lines => readsSameAs(setup, lines)) : []);
    }
    return read.get(id) ?? [];
  };
}

/** Sorted, each once. */
const sortedNames = (names: readonly string[]): string[] => [...new Set(names)].sort((a, b) => a.localeCompare(b));
const fileNames = (files: readonly SetupFile[]): string[] => sortedNames(files.map(file => file.name));
const savedNames = (saved: readonly StoredSavedSetup[]): string[] => sortedNames(saved.map(item => item.setup.name));

/**
 * A session's runs in recording order: its telemetry files with laps (every file when none has a lap; the short
 * zero-lap files the game writes before the real one were never driven), each with the setup it started on and what
 * differs from the main run's setup (by label), and the setup files (`files`, any car's) and saved setups its setup
 * reads the same as: those of the session's player car only. Null for an unknown session.
 */
export function querySessionSetups(db: Database, sessionId: string, files: readonly SetupFile[]): SessionSetups | null {
  if (!db.prepare('SELECT 1 FROM sessions WHERE id=?').get(sessionId)) return null;
  const car = db.prepare('SELECT car_class carClass,car_type model FROM session_summary_facts WHERE session_id=?')
    .get(sessionId) as { carClass: string; model: string } | undefined;
  const matching = linesMatcher(db, car ? carSetupFiles(files, car) : []);
  const matchingSaved = linesMatcher(db, car ? readSavedSetups(db, car) : []);
  const recordings = db.prepare(`SELECT t.filename,t.laps_count,coalesce(json_extract(t.metadata_json,'$.timestampEpochMs'),0) start_ms,
      f.setup_id,coalesce(f.fixed_setup,0) fixed_setup
    FROM telemetry_metadata t LEFT JOIN telemetry_file_setups f ON f.filename=t.filename
    WHERE t.matched_session_id=? ORDER BY start_ms,t.filename`).all(sessionId) as Array<{
      filename: string; laps_count: number; start_ms: number; setup_id: number | null; fixed_setup: number;
    }>;
  const driven = recordings.filter(recording => recording.laps_count > 0);
  const rows = driven.length ? driven : recordings;
  const free = readFreeSettingKeys(db, rows.filter(row => row.fixed_setup === 1).map(row => row.filename));
  const read = setupReader(db);
  const setups = rows.map(row => (row.setup_id === null ? null : read(row.setup_id)));
  let main = -1;
  let mainView: CarSetupView | null = null;
  for (const [index, setup] of setups.entries()) {
    if (setup && (main < 0 || rows[index].laps_count >= rows[main].laps_count)) { main = index; mainView = setup; }
  }
  const runs = rows.map<SessionSetupRun>((row, index) => {
    const setup = setups[index];
    const named = setup ? row.setup_id : null;
    return { run: index + 1, startTimestamp: row.start_ms, laps: row.laps_count, main: index === main,
      setupId: setup ? row.setup_id : null, carSetupKey: setup?.carSetupKey ?? null,
      changes: setup && mainView && index !== main ? compareSetups(mainView, setup).filter(diff => !diff.same) : null,
      freeKeys: setup ? free.get(row.filename) ?? null : null,
      fileNames: named === null ? [] : fileNames(matching(named)), savedNames: named === null ? [] : savedNames(matchingSaved(named)) };
  });
  return { sessionId, runs, setup: mainView, fixedSetup: main >= 0 && rows[main].fixed_setup === 1 };
}

type CarRun = LayoutRow & {
  filename: string; setup_id: number | null; fixed_setup: number; session_id: string; event_timestamp: number; start_ms: number;
  session_type: string; best_lap_wet: number;
};

/**
 * A car's runs, oldest first. Only runs with laps count (a zero-lap garage file can hold a setup never driven). The car
 * of a run is its session's player car, never the file's own car name.
 */
function carRuns(db: Database, car: SvmCar): CarRun[] {
  return db.prepare(`SELECT f.filename,f.setup_id,f.fixed_setup,s.session_id,s.event_timestamp,s.layout_key,s.track_venue,s.track_course,
      s.session_type,s.best_lap_wet,coalesce(json_extract(t.metadata_json,'$.timestampEpochMs'),0) start_ms
    FROM telemetry_file_setups f JOIN telemetry_metadata t ON t.filename=f.filename
    JOIN session_summary_facts s ON s.session_id=t.matched_session_id
    WHERE s.car_class=? AND s.car_type=? AND s.laps_count>0 AND t.laps_count>0
    ORDER BY s.event_timestamp,start_ms,t.filename`).all(car.carClass, car.model) as CarRun[];
}

/** The tags a save form starts from: the run's session (qualifying or else race) and its conditions (the best lap's). */
const runTags = (row: CarRun): Pick<CarSetupUse, 'latestSession' | 'latestConditions'> => ({
  latestSession: row.session_type === SESSION_TYPE_BY_KIND.quali ? 'qualifying' : 'race',
  latestConditions: row.best_lap_wet === 1 ? 'wet' : 'dry',
});

/**
 * Every car setup driven in a car (`carRuns`), per circuit layout, latest driven first; null for an id that names no
 * car. With them the car's setup files (`files`, any car's) and saved setups: each with the driven setups that read
 * the same as it, each setup with their names.
 */
export function queryCarSetups(db: Database, id: string, files: readonly SetupFile[]): CarSetups | null {
  const car = resolveCarId(db, id);
  if (!car) return null;
  const carFiles = carSetupFiles(files, car);
  const matching = linesMatcher(db, carFiles);
  const stored = readSavedSetups(db, car);
  const matchingSaved = linesMatcher(db, stored);
  const rows = carRuns(db, car);
  const free = readFreeSettingKeys(db, rows.filter(row => row.fixed_setup === 1).map(row => row.filename));
  const uses = new Map<string, CarSetupUse & { sessionIds: Set<string>; free: Set<string> | null }>();
  const read = setupReader(db);
  for (const row of rows) {
    const key = row.setup_id === null ? undefined : read(row.setup_id)?.carSetupKey;
    if (key === undefined || row.setup_id === null) continue;
    const group = `${layoutGroup(row)}\n${key}`;
    const use = uses.get(group) ?? { carSetupKey: key, setupId: row.setup_id, layoutKey: row.layout_key,
      trackVenue: row.track_venue, trackCourse: row.track_course, track: '', sessions: 0, runs: 0,
      firstDrivenTimestamp: row.event_timestamp, lastDrivenTimestamp: row.event_timestamp, latestSessionId: row.session_id,
      fixedSetup: false, freeKeys: null, fileNames: [], savedNames: [], ...runTags(row), sessionIds: new Set<string>(), free: new Set<string>() };
    // Rows come oldest first: the latest run names the setup, the session, its fixed-setup rule, tags and the layout's names.
    Object.assign(use, { setupId: row.setup_id, trackVenue: row.track_venue, trackCourse: row.track_course,
      lastDrivenTimestamp: row.event_timestamp, latestSessionId: row.session_id, fixedSetup: row.fixed_setup === 1, ...runTags(row) });
    // The free settings add up while every run is fixed with known ones; one open or unknown run leaves nothing to trim.
    const runFree = row.fixed_setup === 1 ? free.get(row.filename) : undefined;
    if (!runFree) use.free = null;
    else for (const setting of runFree) use.free?.add(setting);
    use.sessionIds.add(row.session_id);
    use.runs++;
    uses.set(group, use);
  }
  // Setups of one key differ only per run, so the latest run's setup reads the same as a file exactly when they all do.
  // Every run fixed means the latest one too, so `freeKeys` is never set without `fixedSetup`.
  const setups = [...uses.values()].map<CarSetupUse>(({ sessionIds, free: freeSet, ...use }) => ({ ...use, sessions: sessionIds.size,
    freeKeys: freeSet ? [...freeSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) : null,
    track: getDisplayTrackName(use.trackVenue, use.trackCourse), fileNames: fileNames(matching(use.setupId)),
    savedNames: savedNames(matchingSaved(use.setupId)) }));
  setups.sort((a, b) => b.lastDrivenTimestamp - a.lastDrivenTimestamp || a.track.localeCompare(b.track) || a.carSetupKey.localeCompare(b.carSetupKey));
  const keysOf = <T extends SetupLines>(lines: T, matches: (setupId: number) => T[]): string[] =>
    sortedNames(setups.filter(use => matches(use.setupId).includes(lines)).map(use => use.carSetupKey));
  const setupFiles = carFiles.map<CarSetupFile>(file => ({ folder: file.folder, name: file.name, savedTimestamp: file.savedTimestamp,
    notes: file.notes, carSetupKeys: keysOf(file, matching) }));
  setupFiles.sort((a, b) => b.savedTimestamp - a.savedTimestamp || a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name));
  const saved = stored.map<SavedSetup>(item => ({ ...item.setup, carSetupKeys: keysOf(item, matchingSaved) }));
  return { id, setups, files: setupFiles, saved };
}

/** The car's driven settings by key, each from the latest driven setup that has it: a range does not depend on the session. */
function drivenSettings(db: Database, car: SvmCar): Map<string, CarSetupSetting> {
  const driven = new Map<string, CarSetupSetting>();
  const seen = new Set<number>();
  for (const run of carRuns(db, car).toReversed()) {
    if (run.setup_id === null || seen.has(run.setup_id)) continue;
    seen.add(run.setup_id);
    for (const setting of readCarSetup(db, run.setup_id)?.settings ?? []) if (!driven.has(setting.key)) driven.set(setting.key, setting);
  }
  return driven;
}

/**
 * One setup file of a car read as a setup (`buildSetupFileView`), found by its exact folder and name among the car's
 * files (`files`, any car's), never by a path. Ranges and captions come from the car's driven setups (`drivenSettings`).
 * Null for an id that names no car or a file the car does not have.
 */
export function queryCarSetupFile(db: Database, id: string, folder: string, name: string, files: readonly SetupFile[]): SetupViewContent | null {
  const car = resolveCarId(db, id);
  if (!car) return null;
  const file = carSetupFiles(files, car).find(candidate => candidate.folder === folder && candidate.name === name);
  return file ? buildSetupFileView(file, drivenSettings(db, car)) : null;
}

/** One saved setup of a car read as a setup, as a setup file reads; null for an id that names no car or a saved setup of another car. */
export function querySavedSetupView(db: Database, id: string, savedId: number): SetupViewContent | null {
  const car = resolveCarId(db, id);
  const saved = car ? readSavedSetups(db, car).find(item => item.setup.id === savedId) : undefined;
  return car && saved ? buildSetupFileView(saved, drivenSettings(db, car)) : null;
}

/** A saved setup written, or why not: 404 (no such car, source or saved setup) or 409 (the name is taken on the circuit). */
export type SavedSetupWrite = { saved: SavedSetup } | { status: 404 | 409; error: string };

/** The circuit goes by its short name, as everywhere but the track page (DESIGN.md, Circuit names). */
const clashError = (name: string, circuit: SetupCircuit): SavedSetupWrite => ({
  status: 409,
  error: `A saved setup named "${name}" already exists for this car on ${getCircuitSpecification(circuit.trackVenue, circuit.trackCourse, null, null, circuit.layoutKey).shortName}.`,
});

/** The saved setup as listed (`CarSetups.saved`), with the driven setups that read the same as it. */
function listedSaved(db: Database, id: string, savedId: number, files: readonly SetupFile[]): SavedSetupWrite {
  const saved = queryCarSetups(db, id, files)?.saved.find(item => item.id === savedId);
  return saved ? { saved } : { status: 404, error: 'Saved setup not found' };
}

/**
 * Saves a copy of a driven setup of the car (driven in it: `carRuns`) or of one of its setup files (found by exact
 * folder and name among `files`, never by a path): every line, "N/A" and per-run ones included. Names are trimmed and
 * checked by the caller; this checks the name is free on the circuit.
 */
export function saveCarSetup(db: Database, id: string, input: SavedSetupCreate, files: readonly SetupFile[], now: number): SavedSetupWrite {
  const car = resolveCarId(db, id);
  if (!car) return { status: 404, error: 'Car not found' };
  let lines: SetupLines;
  let source: { kind: 'driven' | 'file'; label: string | null };
  if ('setupId' in input.source) {
    const { setupId } = input.source;
    const setup = carRuns(db, car).some(run => run.setup_id === setupId) ? readCarSetup(db, setupId) : null;
    if (!setup) return { status: 404, error: 'Setup not found' };
    lines = { symmetric: setup.symmetric, settings: new Map(setup.settings.map(setting => [setting.key, { index: setting.position, label: setting.label }])) };
    source = { kind: 'driven', label: null };
  } else {
    const { folder, name } = input.source;
    const file = carSetupFiles(files, car).find(candidate => candidate.folder === folder && candidate.name === name);
    if (!file) return { status: 404, error: 'Setup file not found' };
    lines = file;
    source = { kind: 'file', label: `${file.folder}/${file.name}` };
  }
  const fields: SavedSetupFields = { name: input.name, note: input.note, circuit: input.circuit, session: input.session, conditions: input.conditions };
  const savedId = db.transaction(() => {
    const clash = savedNameClash(db, car, fields.circuit, fields.name);
    return clash === null ? insertSavedSetup(db, car, fields, source, lines, now) : clash;
  })();
  if (typeof savedId === 'string') return clashError(savedId, fields.circuit);
  return listedSaved(db, id, savedId, files);
}

/** Changes the name, note, circuit or tags of a saved setup of the car (never its values), checking the name is free on its circuit. */
export function editSavedSetup(db: Database, id: string, savedId: number, patch: SavedSetupPatch, files: readonly SetupFile[], now: number): SavedSetupWrite {
  const car = resolveCarId(db, id);
  if (!car) return { status: 404, error: 'Car not found' };
  const result = db.transaction((): SavedSetupWrite | null => {
    const current = readSavedSetups(db, car).find(item => item.setup.id === savedId)?.setup;
    if (!current) return { status: 404, error: 'Saved setup not found' };
    const circuit = patch.circuit ?? current;
    const name = patch.name ?? current.name;
    const clash = savedNameClash(db, car, circuit, name, savedId);
    if (clash !== null) return clashError(clash, circuit);
    updateSavedSetup(db, car, savedId, patch, now);
    return null;
  })();
  return result ?? listedSaved(db, id, savedId, files);
}
