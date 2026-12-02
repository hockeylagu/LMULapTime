import type { Database } from 'better-sqlite3';
import type { SavedSetup, SavedSetupSourceKind, SetupCircuit, SetupConditionsTag, SetupSessionTag } from '../../../shared/types/cars/carSetup.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import { layoutGroup } from '../sessionSummaries/carDetailQueries.js';
import type { SetupLines, SvmCar, SvmSetting } from '../../setups/svmReader.js';

/** A saved setup as stored: its list item without the driven setups it matches, and its lines. */
export interface StoredSavedSetup extends SetupLines {
  setup: Omit<SavedSetup, 'carSetupKeys'>;
}

/** What a save or an edit writes besides the values. */
export interface SavedSetupFields {
  name: string;
  note: string;
  circuit: SetupCircuit;
  session: SetupSessionTag;
  conditions: SetupConditionsTag;
}

interface SavedRow {
  id: number; name: string; note: string; layout_key: string; track_venue: string; track_course: string;
  session_tag: SetupSessionTag; conditions_tag: SetupConditionsTag; source_kind: SavedSetupSourceKind; source_label: string | null;
  symmetric: number; created_at: number; updated_at: number;
}

/** A car's saved setups, latest saved first. */
export function readSavedSetups(db: Database, car: SvmCar): StoredSavedSetup[] {
  const rows = db.prepare(`SELECT id,name,note,layout_key,track_venue,track_course,session_tag,conditions_tag,source_kind,
      source_label,symmetric,created_at,updated_at FROM saved_setups WHERE car_class=? AND car_model=? ORDER BY created_at DESC,id DESC`)
    .all(car.carClass, car.model) as SavedRow[];
  const lines = new Map<number, Map<string, SvmSetting>>(rows.map(row => [row.id, new Map()]));
  const settings = db.prepare(`SELECT s.saved_setup_id id,s.setting_key,s.position,s.label FROM saved_setup_settings s
      JOIN saved_setups v ON v.id=s.saved_setup_id WHERE v.car_class=? AND v.car_model=? ORDER BY s.saved_setup_id,s.setting_key`)
    .all(car.carClass, car.model) as Array<{ id: number; setting_key: string; position: number; label: string }>;
  for (const row of settings) lines.get(row.id)?.set(row.setting_key, { index: row.position, label: row.label });
  return rows.map(row => ({ symmetric: row.symmetric === 1, settings: lines.get(row.id) ?? new Map<string, SvmSetting>(),
    setup: { id: row.id, name: row.name, note: row.note, layoutKey: row.layout_key, trackVenue: row.track_venue, trackCourse: row.track_course,
      track: getDisplayTrackName(row.track_venue, row.track_course), session: row.session_tag, conditions: row.conditions_tag,
      sourceKind: row.source_kind, sourceLabel: row.source_label, createdTimestamp: row.created_at, updatedTimestamp: row.updated_at } }));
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

/** Stores a saved setup of the car with every line, in one transaction; its id. The caller checks the name. */
export function insertSavedSetup(db: Database, car: SvmCar, fields: SavedSetupFields,
  source: { kind: SavedSetupSourceKind; label: string | null }, lines: SetupLines, now: number): number {
  return db.transaction(() => {
    const id = Number(db.prepare(`INSERT INTO saved_setups (car_class,car_model,name,note,layout_key,track_venue,track_course,session_tag,
        conditions_tag,source_kind,source_label,symmetric,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(car.carClass, car.model, fields.name, fields.note, fields.circuit.layoutKey, fields.circuit.trackVenue, fields.circuit.trackCourse,
        fields.session, fields.conditions, source.kind, source.label, Number(lines.symmetric), now, now).lastInsertRowid);
    const setting = db.prepare('INSERT INTO saved_setup_settings (saved_setup_id,setting_key,position,label) VALUES (?,?,?,?)');
    for (const [key, line] of lines.settings) setting.run(id, key, line.index, line.label);
    return id;
  })();
}

/** Writes the given fields of the car's saved setup (never its values); false for an id the car does not have. */
export function updateSavedSetup(db: Database, car: SvmCar, id: number, fields: Partial<SavedSetupFields>, now: number): boolean {
  const columns: Record<string, string | number> = {};
  if (fields.name !== undefined) columns.name = fields.name;
  if (fields.note !== undefined) columns.note = fields.note;
  if (fields.circuit) Object.assign(columns, circuitRow(fields.circuit));
  if (fields.session !== undefined) columns.session_tag = fields.session;
  if (fields.conditions !== undefined) columns.conditions_tag = fields.conditions;
  columns.updated_at = now;
  // Column names come from the fixed list above, never from the request.
  return db.prepare(`UPDATE saved_setups SET ${Object.keys(columns).map(column => `${column}=@${column}`).join(',')}
      WHERE id=@id AND car_class=@carClass AND car_model=@model`)
    .run({ ...columns, id, carClass: car.carClass, model: car.model }).changes > 0;
}

/** Deletes the car's saved setup and its lines; false for an id the car does not have. */
export function deleteSavedSetup(db: Database, car: SvmCar, id: number): boolean {
  return db.transaction(() => {
    const deleted = db.prepare('DELETE FROM saved_setups WHERE id=? AND car_class=? AND car_model=?').run(id, car.carClass, car.model).changes > 0;
    if (deleted) db.prepare('DELETE FROM saved_setup_settings WHERE saved_setup_id=?').run(id);
    return deleted;
  })();
}
