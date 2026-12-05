import type { SavedSetupBody, SavedSetupCreate, SavedSetupSource, SetupCircuit, SetupConditionsTag, SetupSessionTag } from '../../shared/types/cars/carSetup.js';
import { CIRCUIT_SPECIFICATIONS } from '../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification } from '../../shared/domain/circuitSpecs.js';

const SAVED_NAME_MAX = 80;
const SAVED_NOTE_MAX = 2000;
const TRACK_TEXT_MAX = 200;
const SESSION_TAGS: readonly SetupSessionTag[] = ['qualifying', 'race'];
const CONDITIONS_TAGS: readonly SetupConditionsTag[] = ['dry', 'wet'];

/** A body field read, or the plain message that says what is wrong with it. */
type Read<T> = { value: T } | { error: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function readName(value: unknown): Read<string> {
  const name = typeof value === 'string' ? value.trim() : '';
  return name.length >= 1 && name.length <= SAVED_NAME_MAX ? { value: name } : { error: `The name must be 1 to ${SAVED_NAME_MAX} characters.` };
}

function readNote(value: unknown): Read<string> {
  const note = typeof value === 'string' ? value.trim() : null;
  return note !== null && note.length <= SAVED_NOTE_MAX ? { value: note } : { error: `The note must be text of at most ${SAVED_NOTE_MAX} characters.` };
}

function readTag<T extends string>(value: unknown, tags: readonly T[], field: string): Read<T> {
  const tag = tags.find(candidate => candidate === value);
  return tag ? { value: tag } : { error: `The ${field} must be one of: ${tags.join(', ')}.` };
}

/**
 * A circuit as the setups name it: a layout key of the circuit definitions, or `unknown` with the track's venue; the
 * venue and course as the session names them (not trimmed: they identify a track the definitions do not know).
 */
function readCircuit(value: unknown): Read<SetupCircuit> {
  const error = { error: 'The circuit must have a known layout key (or "unknown"), a track venue and a track course.' };
  if (!isRecord(value)) return error;
  const { layoutKey, trackVenue, trackCourse } = value;
  if (typeof layoutKey !== 'string' || typeof trackVenue !== 'string' || typeof trackCourse !== 'string') return error;
  if (layoutKey !== 'unknown' && !Object.hasOwn(CIRCUIT_SPECIFICATIONS, layoutKey)) return error;
  if (!trackVenue.trim() || trackVenue.length > TRACK_TEXT_MAX || trackCourse.length > TRACK_TEXT_MAX) return error;
  return { value: { layoutKey, trackVenue, trackCourse } };
}

function readSource(value: unknown): Read<SavedSetupSource> {
  const error = { error: 'The source must be { setupId }, { folder, name }, { savedId } or { defaults: true }.' };
  if (!isRecord(value)) return error;
  const keys = Object.keys(value).sort().join(',');
  if (keys === 'defaults') return value.defaults === true ? { value: { defaults: true } } : error;
  if (keys === 'setupId') {
    const { setupId } = value;
    return typeof setupId === 'number' && Number.isSafeInteger(setupId) && setupId > 0 ? { value: { setupId } } : error;
  }
  if (keys === 'savedId') {
    const { savedId } = value;
    return typeof savedId === 'number' && Number.isSafeInteger(savedId) && savedId > 0 ? { value: { savedId } } : error;
  }
  if (keys === 'folder,name') {
    const { folder, name } = value;
    return typeof folder === 'string' && typeof name === 'string' && folder && name ? { value: { folder, name } } : error;
  }
  return error;
}

const SETTINGS_MAX = 1024;
const SETTING_KEY = /^[A-Z0-9_-]{1,64}$/;

/** Built values: positions (whole numbers) by setting key; the car's definition checks them later. */
function readSettings(value: unknown): Read<Record<string, number>> {
  const error = { error: `The settings must be an object of at most ${SETTINGS_MAX} setting keys, each a whole position.` };
  if (!isRecord(value)) return error;
  const entries = Object.entries(value);
  if (entries.length > SETTINGS_MAX) return error;
  for (const [key, position] of entries) {
    if (!SETTING_KEY.test(key) || typeof position !== 'number' || !Number.isSafeInteger(position)) return error;
  }
  return { value: Object.fromEntries(entries) as Record<string, number> };
}

function readSymmetric(value: unknown): Read<boolean> {
  return typeof value === 'boolean' ? { value } : { error: 'Symmetric must be true or false.' };
}

function readFixed(value: unknown): Read<boolean> {
  return typeof value === 'boolean' ? { value } : { error: 'Fixed must be true or false.' };
}

/** A layout key of the app's circuit definitions; the plain message for anything else. */
function readLayout(value: unknown): Read<string> {
  const error = { error: `The layout must be a circuit layout key the app knows, not ${JSON.stringify(value)}.` };
  if (typeof value !== 'string' || !value) return error;
  // A key no circuit has comes back as the unknown circuit, which keeps the key asked (a prototype name gives no circuit).
  const spec = getCircuitSpecification(null, null, null, null, value);
  return spec.layoutKey === value && spec.circuitId !== 'unknown' ? { value } : error;
}

/** `GET /api/cars/:id/setup-definition?layout=<layoutKey>`: the layout whose track-picked levels apply; null without the parameter. */
export function readLayoutQuery(value: unknown): Read<string | null> {
  return value === undefined ? { value: null } : readLayout(value);
}

/** The built values of a saved setup's body. */
type BuiltValues = Pick<SavedSetupBody, 'settings' | 'symmetric' | 'layout' | 'fixed'>;

/** The optional built values of a body: `settings`, `symmetric`, `layout` and `fixed`, each when present. */
function readValues(body: Record<string, unknown>): Read<BuiltValues> {
  const values: BuiltValues = {};
  if (body.settings !== undefined) {
    const settings = readSettings(body.settings);
    if ('error' in settings) return settings;
    values.settings = settings.value;
  }
  if (body.symmetric !== undefined) {
    const symmetric = readSymmetric(body.symmetric);
    if ('error' in symmetric) return symmetric;
    values.symmetric = symmetric.value;
  }
  if (body.layout !== undefined) {
    const layout = readLayout(body.layout);
    if ('error' in layout) return layout;
    values.layout = layout.value;
  }
  if (body.fixed !== undefined) {
    const fixed = readFixed(body.fixed);
    if ('error' in fixed) return fixed;
    values.fixed = fixed.value;
  }
  return { value: values };
}

/**
 * `PUT /api/cars/:id/saved-setups/:savedId`: a saved setup's identity and built values (`SavedSetupBody`), written
 * together. The name, note, circuit, session and conditions required (the name and note trimmed), the built values
 * optional, nothing else besides `allowed` (a create's `source`).
 */
export function readSavedSetupBody(body: unknown, allowed: readonly string[] = []): Read<SavedSetupBody> {
  if (!isRecord(body)) return { error: 'The body must be a JSON object.' };
  const fields = ['name', 'note', 'circuit', 'session', 'conditions', 'settings', 'symmetric', 'layout', 'fixed', ...allowed];
  const unknown = Object.keys(body).filter(key => !fields.includes(key));
  if (unknown.length) return { error: `Only ${fields.join(', ')} can be sent, not ${unknown.join(', ')}.` };
  const name = readName(body.name);
  if ('error' in name) return name;
  const note = readNote(body.note);
  if ('error' in note) return note;
  const circuit = readCircuit(body.circuit);
  if ('error' in circuit) return circuit;
  const session = readTag(body.session, SESSION_TAGS, 'session');
  if ('error' in session) return session;
  const conditions = readTag(body.conditions, CONDITIONS_TAGS, 'conditions');
  if ('error' in conditions) return conditions;
  const values = readValues(body);
  if ('error' in values) return values;
  return { value: { name: name.value, note: note.value, circuit: circuit.value, session: session.value, conditions: conditions.value, ...values.value } };
}

/** `POST /api/cars/:id/saved-setups`: the source and the saved setup's body. */
export function readSavedSetupCreate(body: unknown): Read<SavedSetupCreate> {
  const read = readSavedSetupBody(body, ['source']);
  if ('error' in read) return read;
  const source = readSource((body as Record<string, unknown>).source);
  return 'error' in source ? source : { value: { source: source.value, ...read.value } };
}
