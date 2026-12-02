import type { SavedSetupCreate, SavedSetupPatch, SavedSetupSource, SetupCircuit, SetupConditionsTag, SetupSessionTag } from '../../shared/types/cars/carSetup.js';
import { CIRCUIT_SPECIFICATIONS } from '../../shared/domain/circuitDefinitions.js';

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
  const error = { error: 'The source must be { setupId } or { folder, name }.' };
  if (!isRecord(value)) return error;
  const keys = Object.keys(value).sort().join(',');
  if (keys === 'setupId') {
    const { setupId } = value;
    return typeof setupId === 'number' && Number.isSafeInteger(setupId) && setupId > 0 ? { value: { setupId } } : error;
  }
  if (keys === 'folder,name') {
    const { folder, name } = value;
    return typeof folder === 'string' && typeof name === 'string' && folder && name ? { value: { folder, name } } : error;
  }
  return error;
}

const READERS = {
  name: readName,
  note: readNote,
  circuit: readCircuit,
  session: (value: unknown) => readTag(value, SESSION_TAGS, 'session'),
  conditions: (value: unknown) => readTag(value, CONDITIONS_TAGS, 'conditions'),
} as const;

type FieldName = keyof typeof READERS;
const FIELDS = Object.keys(READERS) as FieldName[];

/** Reads the fields present in `body`; the first error stops it. */
function readFields(body: Record<string, unknown>, required: boolean): Read<SavedSetupPatch> {
  const fields: SavedSetupPatch = {};
  for (const field of FIELDS) {
    if (body[field] === undefined && !required) continue;
    const read = READERS[field](body[field]);
    if ('error' in read) return read;
    Object.assign(fields, { [field]: read.value });
  }
  return { value: fields };
}

/** `POST /api/car/:id/saved-setups`: every field required; the name and note trimmed. */
export function readSavedSetupCreate(body: unknown): Read<SavedSetupCreate> {
  if (!isRecord(body)) return { error: 'The body must be a JSON object.' };
  const source = readSource(body.source);
  if ('error' in source) return source;
  const fields = readFields(body, true);
  if ('error' in fields) return fields;
  const { name, note, circuit, session, conditions } = fields.value;
  if (name === undefined || note === undefined || !circuit || !session || !conditions) return { error: 'Every field is required.' };
  return { value: { source: source.value, name, note, circuit, session, conditions } };
}

/** `PATCH /api/car/:id/saved-setups/:savedId`: any of the fields, at least one; never a value of the setup. */
export function readSavedSetupPatch(body: unknown): Read<SavedSetupPatch> {
  if (!isRecord(body)) return { error: 'The body must be a JSON object.' };
  const unknown = Object.keys(body).filter(key => !(FIELDS as string[]).includes(key));
  if (unknown.length) return { error: `Only ${FIELDS.join(', ')} can change, not ${unknown.join(', ')}.` };
  const fields = readFields(body, false);
  if ('error' in fields) return fields;
  return Object.keys(fields.value).length ? fields : { error: `Send at least one of: ${FIELDS.join(', ')}.` };
}
