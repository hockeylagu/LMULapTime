import type { Database } from 'better-sqlite3';
import type { SavedSetup, SavedSetupSourceKind, SetupCircuit, SetupConditionsTag, SetupSessionTag } from '../../../shared/types/cars/carSetup.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import { layoutGroup } from '../sessionSummaries/carDetailQueries.js';
import type { SetupLines, SvmCar, SvmSetting } from '../../setups/svmReader.js';

/** A saved setup as stored: its list item without the driven setups it matches, and its lines. */
export interface StoredSavedSetup extends SetupLines {
  setup: Omit<SavedSetup, 'carSetupKeys'>;
}

/** A saved setup's identity: what a save writes besides the values. */
export interface SavedSetupFields {
  name: string;
  note: string;
  circuit: SetupCircuit;
  session: SetupSessionTag;
  conditions: SetupConditionsTag;
}

/** Where a saved setup came from, and the keys a fixed setup session left free (null when none). */
export interface SavedSetupOrigin { kind: SavedSetupSourceKind; label: string | null; freeKeys: readonly string[] | null; }

interface SavedRow {
  id: number; name: string; note: string; layout_key: string; track_venue: string; track_course: string;
  session_tag: SetupSessionTag; conditions_tag: SetupConditionsTag; source_kind: SavedSetupSourceKind; source_label: string | null;
  symmetric: number; fixed_setup: number; created_at: number; updated_at: number;
}

/** A car's saved setups, latest saved first. */
export function readSavedSetups(db: Database, car: SvmCar): StoredSavedSetup[] {
  const rows = db.prepare(`SELECT id,name,note,layout_key,track_venue,track_course,session_tag,conditions_tag,source_kind,
      source_label,symmetric,fixed_setup,created_at,updated_at FROM saved_setups WHERE car_class=? AND car_model=? ORDER BY created_at DESC,id DESC`)
    .all(car.carClass, car.model) as SavedRow[];
  const lines = new Map<number, Map<string, SvmSetting>>(rows.map(row => [row.id, new Map()]));
  const settings = db.prepare(`SELECT s.saved_setup_id id,s.setting_key,s.position,s.label FROM saved_setup_settings s
      JOIN saved_setups v ON v.id=s.saved_setup_id WHERE v.car_class=? AND v.car_model=? ORDER BY s.saved_setup_id,s.setting_key`)
    .all(car.carClass, car.model) as Array<{ id: number; setting_key: string; position: number; label: string }>;
  for (const row of settings) lines.get(row.id)?.set(row.setting_key, { index: row.position, label: row.label });
  const free = new Map<number, string[]>();
  const freeRows = db.prepare(`SELECT f.saved_setup_id id,f.setting_key FROM saved_setup_free_settings f
      JOIN saved_setups v ON v.id=f.saved_setup_id WHERE v.car_class=? AND v.car_model=? ORDER BY f.saved_setup_id,f.setting_key`)
    .all(car.carClass, car.model) as Array<{ id: number; setting_key: string }>;
  for (const row of freeRows) free.set(row.id, [...(free.get(row.id) ?? []), row.setting_key]);
  return rows.map(row => ({ symmetric: row.symmetric === 1, settings: lines.get(row.id) ?? new Map<string, SvmSetting>(),
    setup: { id: row.id, name: row.name, note: row.note, layoutKey: row.layout_key, trackVenue: row.track_venue, trackCourse: row.track_course,
      track: getDisplayTrackName(row.track_venue, row.track_course), session: row.session_tag, conditions: row.conditions_tag,
      sourceKind: row.source_kind, sourceLabel: row.source_label, freeKeys: free.get(row.id) ?? null,
      fixed: row.fixed_setup === 1 && free.has(row.id), createdTimestamp: row.created_at, updatedTimestamp: row.updated_at } }));
}

const circuitRow = (circuit: SetupCircuit) => ({ layout_key: circuit.layoutKey, track_venue: circuit.trackVenue, track_course: circuit.trackCourse });

/**
 * The name of the car's saved setup on the circuit (a layout, or venue and course for a track the definitions do not
 * know: `layoutGroup`) that `name` names whatever the case, other than `exceptId`; null when none.
 */
export function savedNameClash(db: Database, car: SvmCar, circuit: SetupCircuit, name: string, exceptId?: number): string | null {
  const group = layoutGroup(circuitRow(circuit));
  const wanted = name.toLowerCase();
  const rows = db.prepare('SELECT id,name,layout_key,track_venue,track_course FROM saved_setups WHERE car_class=? AND car_model=? AND layout_key=?')
    .all(car.carClass, car.model, circuit.layoutKey) as Array<{ id: number; name: string; layout_key: string; track_venue: string; track_course: string }>;
  return rows.find(row => row.id !== exceptId && layoutGroup(row) === group && row.name.toLowerCase() === wanted)?.name ?? null;
}

/**
 * Stores a saved setup of the car with every line and its origin's free keys, in one transaction; its id. The caller
 * checks the name, and that a fixed one has free keys.
 */
export function insertSavedSetup(db: Database, car: SvmCar, fields: SavedSetupFields, origin: SavedSetupOrigin, fixed: boolean,
  lines: SetupLines, now: number): number {
  return db.transaction(() => {
    const id = Number(db.prepare(`INSERT INTO saved_setups (car_class,car_model,name,note,layout_key,track_venue,track_course,session_tag,
        conditions_tag,source_kind,source_label,symmetric,fixed_setup,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(car.carClass, car.model, fields.name, fields.note, fields.circuit.layoutKey, fields.circuit.trackVenue, fields.circuit.trackCourse,
        fields.session, fields.conditions, origin.kind, origin.label, Number(lines.symmetric), Number(fixed), now, now).lastInsertRowid);
    const setting = db.prepare('INSERT INTO saved_setup_settings (saved_setup_id,setting_key,position,label) VALUES (?,?,?,?)');
    for (const [key, line] of lines.settings) setting.run(id, key, line.index, line.label);
    const free = db.prepare('INSERT INTO saved_setup_free_settings (saved_setup_id,setting_key) VALUES (?,?)');
    for (const key of origin.freeKeys ?? []) free.run(id, key);
    return id;
  })();
}

/**
 * Overwrites the car's saved setup: its identity (`fields`), its values (every line, and its symmetry) and its rule,
 * and moves its `updated_at`; false for an id the car does not have. The caller checks the name on the circuit.
 */
export function updateSavedSetup(db: Database, car: SvmCar, id: number, fields: SavedSetupFields, lines: SetupLines, fixed: boolean, now: number): boolean {
  return db.transaction(() => {
    const changed = db.prepare(`UPDATE saved_setups SET name=?,note=?,layout_key=?,track_venue=?,track_course=?,session_tag=?,conditions_tag=?,
        symmetric=?,fixed_setup=?,updated_at=? WHERE id=? AND car_class=? AND car_model=?`)
      .run(fields.name, fields.note, fields.circuit.layoutKey, fields.circuit.trackVenue, fields.circuit.trackCourse, fields.session, fields.conditions,
        Number(lines.symmetric), Number(fixed), now, id, car.carClass, car.model).changes > 0;
    if (!changed) return false;
    db.prepare('DELETE FROM saved_setup_settings WHERE saved_setup_id=?').run(id);
    const setting = db.prepare('INSERT INTO saved_setup_settings (saved_setup_id,setting_key,position,label) VALUES (?,?,?,?)');
    for (const [key, line] of lines.settings) setting.run(id, key, line.index, line.label);
    return true;
  })();
}

/** Deletes the car's saved setup, its lines and free keys; false for an id the car does not have. */
export function deleteSavedSetup(db: Database, car: SvmCar, id: number): boolean {
  return db.transaction(() => {
    const deleted = db.prepare('DELETE FROM saved_setups WHERE id=? AND car_class=? AND car_model=?').run(id, car.carClass, car.model).changes > 0;
    if (!deleted) return false;
    db.prepare('DELETE FROM saved_setup_settings WHERE saved_setup_id=?').run(id);
    db.prepare('DELETE FROM saved_setup_free_settings WHERE saved_setup_id=?').run(id);
    return true;
  })();
}
