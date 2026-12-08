import type { Database } from 'better-sqlite3';
import type { SetupDefinition } from '../../../shared/packageContract/index.js';
import type { CarSetupFile, CarSetups, CarSetupSetting, CarSetupUse, CarSetupView, SavedSetup, SavedSetupBody, SavedSetupCreate, SessionSetupRun,
  SessionSetups, SetupCircuit, SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { compareSetups } from '../../../shared/domain/setups/setupCompare.js';
import { defaultSetupRecord } from '../../../shared/domain/setups/setupDefaults.js';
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
import {
  insertSavedSetup, readSavedSetups, savedNameClash, updateSavedSetup, type SavedSetupFields, type SavedSetupOrigin, type StoredSavedSetup,
} from './savedStore.js';
import { applyBuiltSettings, moveCompoundPicks, queryCarSetupDefinition } from './definitionQueries.js';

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
  // The session's own player car, read from its rows: a guest's session has no player in the summaries.
  const car = db.prepare(`SELECT d.driver_class carClass,v.car_type model FROM session_drivers d
    JOIN vehicles v ON v.vehicle_id=d.vehicle_id WHERE d.session_id=? AND d.is_player=1`)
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
  return { id, setups, files: setupFiles, saved, latestCircuit: latestCircuit(db, car) };
}

/** The latest session with laps, narrowed by `where`. */
const latestSessionSql = (where: string) => `SELECT layout_key,track_venue,track_course FROM session_summary_facts WHERE laps_count>0${where}
  ORDER BY event_timestamp DESC LIMIT 1`;

/** Where a new setup starts (`CarSetups.latestCircuit`): the car's latest session with laps, else the driver's; null with none. */
function latestCircuit(db: Database, car: SvmCar): SetupCircuit | null {
  const row = (db.prepare(latestSessionSql(' AND car_class=? AND car_type=?')).get(car.carClass, car.model)
    ?? db.prepare(latestSessionSql('')).get()) as LayoutRow | undefined;
  return row ? { layoutKey: row.layout_key, trackVenue: row.track_venue, trackCourse: row.track_course } : null;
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

/**
 * A saved setup written, or why not: 400 (built values the car's setup definition refuses, or a car without one), 404
 * (no such car, source or saved setup) or 409 (the name is taken on the circuit).
 */
export type SavedSetupWrite = { saved: SavedSetup } | { status: 400 | 404 | 409; error: string };

const NO_DEFINITION = 'This car has no setup definition in the data package: its values cannot be changed.';

/** The circuit goes by its short name, as everywhere but the track page (DESIGN.md, Circuit names). */
const circuitName = (circuit: SetupCircuit): string =>
  getCircuitSpecification(circuit.trackVenue, circuit.trackCourse, null, null, circuit.layoutKey).shortName;

/** The layout whose track-picked levels apply on a circuit: none for a track the definitions do not know. */
const circuitLayout = (circuit: SetupCircuit): string | null => (circuit.layoutKey === 'unknown' ? null : circuit.layoutKey);

/** The plain message for built values a fixed setup locks (`freeKeys`: the keys its session left free); null when none is locked. */
function lockedError(settings: Readonly<Record<string, number>> | undefined, freeKeys: readonly string[] | null): string | null {
  const locked = freeKeys ? Object.keys(settings ?? {}).filter(key => !freeKeys.includes(key)) : [];
  if (!locked.length) return null;
  return `Locked by the fixed setup session: ${locked.join(', ')}. A fixed setup changes only the values the session left free; turn it open to change the others.`;
}

/**
 * Built values over `lines` (`applyBuiltSettings`), checked against the car's setup definition on the body's circuit
 * (its layout's track-picked levels; none for an unknown track). Compound picks built on another layout's lists
 * (`layout`, none: the base) move to the circuit's by name (`moveCompoundPicks`), refused when its list lacks them. A
 * fixed setup (`freeKeys`, its session's free keys; null for an open one) refuses a value its session locked. The lines
 * as they are without values.
 */
function withBuiltValues(db: Database, id: string, lines: SetupLines, values: SavedSetupBody,
  definitions: readonly SetupDefinition[], freeKeys: readonly string[] | null): { lines: SetupLines } | { status: 400; error: string } {
  const locked = lockedError(values.settings, freeKeys);
  if (locked) return { status: 400, error: locked };
  if (values.settings === undefined && values.symmetric === undefined) return { lines };
  const { circuit } = values;
  const layout = circuitLayout(circuit);
  const definition = queryCarSetupDefinition(db, id, definitions, layout);
  if (!definition) return { status: 400, error: NO_DEFINITION };
  let settings = values.settings ?? {};
  if ((values.layout ?? null) !== layout) {
    const from = queryCarSetupDefinition(db, id, definitions, values.layout ?? null);
    if (!from) return { status: 400, error: NO_DEFINITION };
    const moved = moveCompoundPicks(settings, from, definition, circuitName(circuit));
    if ('error' in moved) return { status: 400, error: moved.error };
    settings = moved.settings;
  }
  const built = applyBuiltSettings(lines, settings, definition, values.symmetric);
  return 'error' in built ? { status: 400, error: built.error } : built;
}

const clashError = (name: string, circuit: SetupCircuit): SavedSetupWrite => ({
  status: 409,
  error: `A saved setup named "${name}" already exists for this car on ${circuitName(circuit)}.`,
});

/** The saved setup as listed (`CarSetups.saved`), with the driven setups that read the same as it. */
function listedSaved(db: Database, id: string, savedId: number, files: readonly SetupFile[]): SavedSetupWrite {
  const saved = queryCarSetups(db, id, files)?.saved.find(item => item.id === savedId);
  return saved ? { saved } : { status: 404, error: 'Saved setup not found' };
}

/**
 * The free keys of a driven setup of the car whose session fixed the setup (`CarSetupUse.freeKeys`: the use with that
 * setup on the circuit, else any); null for an open setup or one whose free keys are unknown.
 */
function drivenFreeKeys(db: Database, id: string, setupId: number, circuit: SetupCircuit): string[] | null {
  const uses = queryCarSetups(db, id, [])?.setups.filter(use => use.setupId === setupId) ?? [];
  const use = uses.find(entry => entry.layoutKey === circuit.layoutKey) ?? uses[0];
  return use?.fixedSetup ? use.freeKeys : null;
}

/** A source's lines, its origin and the rule a copy takes by default; why not (404, or 400 for the defaults of a car without a definition). */
type SourceRead = { lines: SetupLines; origin: SavedSetupOrigin; fixed: boolean } | { status: 400 | 404; error: string };

function readSource(db: Database, id: string, car: SvmCar, input: SavedSetupCreate, files: readonly SetupFile[],
  definitions: readonly SetupDefinition[]): SourceRead {
  const { source } = input;
  if ('setupId' in source) {
    const setup = carRuns(db, car).some(run => run.setup_id === source.setupId) ? readCarSetup(db, source.setupId) : null;
    if (!setup) return { status: 404, error: 'Setup not found' };
    const freeKeys = drivenFreeKeys(db, id, source.setupId, input.circuit);
    const lines = { symmetric: setup.symmetric, settings: new Map(setup.settings.map(setting => [setting.key, { index: setting.position, label: setting.label }])) };
    return { lines, origin: { kind: 'driven', label: null, freeKeys }, fixed: freeKeys !== null };
  }
  if ('savedId' in source) {
    const saved = readSavedSetups(db, car).find(item => item.setup.id === source.savedId);
    if (!saved) return { status: 404, error: 'Saved setup not found' };
    // A copy of a saved setup keeps where that one came from, and its rule.
    return { lines: saved, origin: { kind: saved.setup.sourceKind, label: saved.setup.sourceLabel, freeKeys: saved.setup.freeKeys }, fixed: saved.setup.fixed };
  }
  if ('defaults' in source) {
    const definition = queryCarSetupDefinition(db, id, definitions, circuitLayout(input.circuit));
    if (!definition) return { status: 400, error: NO_DEFINITION };
    const record = defaultSetupRecord(definition);
    const lines = { symmetric: record.symmetric, settings: new Map(record.settings.map(setting => [setting.key, { index: setting.position, label: setting.label }])) };
    return { lines, origin: { kind: 'defaults', label: null, freeKeys: null }, fixed: false };
  }
  const file = carSetupFiles(files, car).find(candidate => candidate.folder === source.folder && candidate.name === source.name);
  if (!file) return { status: 404, error: 'Setup file not found' };
  return { lines: file, origin: { kind: 'file', label: `${file.folder}/${file.name}`, freeKeys: null }, fixed: false };
}

/** A body's identity, as stored. */
const fieldsOf = (body: SavedSetupBody): SavedSetupFields =>
  ({ name: body.name, note: body.note, circuit: body.circuit, session: body.session, conditions: body.conditions });

const NOT_FIXABLE = 'Only a copy of a fixed setup session\'s setup can be fixed: this one has no free settings to keep.';

/**
 * Saves a copy of a driven setup of the car (driven in it: `carRuns`), of another saved setup of the car, of one of its
 * setup files (found by exact folder and name among `files`, never by a path) or of the car's defaults (a new setup,
 * `defaultSetupRecord` on the circuit's definition): every line, "N/A" and per-run ones included. Names are trimmed and
 * checked by the caller; this checks the name is free on the circuit. A copy of a fixed driven setup keeps its free keys
 * and is fixed unless `fixed` is false. Values built in the setup builder (`settings`, `symmetric`, checked on its
 * `upgrades`) go over the source's lines (`withBuiltValues`); the source is never changed.
 */
export function saveCarSetup(db: Database, id: string, input: SavedSetupCreate, files: readonly SetupFile[], now: number,
  definitions: readonly SetupDefinition[] = []): SavedSetupWrite {
  const car = resolveCarId(db, id);
  if (!car) return { status: 404, error: 'Car not found' };
  const source = readSource(db, id, car, input, files, definitions);
  if ('error' in source) return source;
  const fixed = input.fixed ?? source.fixed;
  if (fixed && source.origin.freeKeys === null) return { status: 400, error: NOT_FIXABLE };
  const built = withBuiltValues(db, id, source.lines, input, definitions, fixed ? source.origin.freeKeys : null);
  if ('error' in built) return built;
  const { lines } = built;
  const fields = fieldsOf(input);
  const savedId = db.transaction(() => {
    const clash = savedNameClash(db, car, fields.circuit, fields.name);
    return clash === null ? insertSavedSetup(db, car, fields, source.origin, fixed, lines, now) : clash;
  })();
  if (typeof savedId === 'string') return clashError(savedId, fields.circuit);
  return listedSaved(db, id, savedId, files);
}

/**
 * Overwrites a saved setup of the car (`PUT /api/cars/:id/saved-setups/:savedId`, "Save" in the setup builder): its
 * identity (the name checked free on its circuit) and its values together, positions by key over its own lines
 * (`withBuiltValues`, checked on that circuit), its symmetry and its rule (fixed or open, its own when absent); a fixed
 * one refuses a locked value. `updated_at` moves. Driven setups and files are never touched.
 */
export function replaceSavedSetup(db: Database, id: string, savedId: number, body: SavedSetupBody, files: readonly SetupFile[],
  definitions: readonly SetupDefinition[], now: number): SavedSetupWrite {
  const car = resolveCarId(db, id);
  if (!car) return { status: 404, error: 'Car not found' };
  const current = readSavedSetups(db, car).find(item => item.setup.id === savedId);
  if (!current) return { status: 404, error: 'Saved setup not found' };
  const fixed = body.fixed ?? current.setup.fixed;
  if (fixed && current.setup.freeKeys === null) return { status: 400, error: NOT_FIXABLE };
  const built = withBuiltValues(db, id, current, body, definitions, fixed ? current.setup.freeKeys : null);
  if ('error' in built) return built;
  const clash = db.transaction(() => {
    const taken = savedNameClash(db, car, body.circuit, body.name, savedId);
    if (taken === null) updateSavedSetup(db, car, savedId, fieldsOf(body), built.lines, fixed, now);
    return taken;
  })();
  return clash === null ? listedSaved(db, id, savedId, files) : clashError(clash, body.circuit);
}
