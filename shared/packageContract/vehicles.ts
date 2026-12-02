// Copied from LMUTrackPipeline/shared/contract/vehicles.ts, do not edit: change it there and run npm run package -- sync-contract.
/**
 * The vehicle files of a package (docs/PACKAGE_FORMAT.md, Vehicles): `vehicles/index.json` (`{vehicles, bodies}`), `vehicles/logos.json` and `vehicles/outlines.json`. A *vehicle* is a
 * catalog record; a *body* is a 3D model that serves the ids of one or more records. The catalog states no file path (paths.ts derives them).
 */
import {BODY_FOLDER} from './paths.js';
import type {Obj} from './strict.js';
import type {TextureStart} from './textures.js';
import {parseTextureStart} from './textures.js';
import {array, exactKeys, finite, knownKeys, orderedKeys, positiveCount, record, sha256, sortedUnique, text} from './strict.js';

/** The full-size fields of a body texture row, present exactly when it has a start file. */
const FULL_SIZE_KEYS = ['width', 'height', 'levels', 'format'] as const;

/** Base physics defaults, not the setup or upgrade selected for a recorded lap. */
export interface VehicleHandlingData {
  wheelbaseM?: number;
  steeringRatio?: number;
  defaultSteeringWheelRangeDeg?: number;
  defaultSteeringLockDeg?: number;
}

export interface VehicleRecord {
  id: string;
  model: string;
  carClass: string;
  /** Upper-case VEH ids; each id belongs to exactly one record. */
  vehicleIds: string[];
  dimensions?: {lengthM: number; widthM: number; heightM?: number};
  handling?: VehicleHandlingData;
  /** Metres in vehicle-local X/Z; native forward is -Z. Origin is never recentered. */
  outlineXZ?: Array<[number, number]>;
  /** Translation from mesh-local to replay pose origin, established by the data provider. */
  replayOriginOffsetXZ?: [number, number];
  /** Hybrid deployment settings in kW as the game's MFD labels them, ascending. */
  deploymentKw?: number[];
}

/** A content-named GLB of a body with its size and counts. */
export interface VehicleBodyModel {sha256: string; byteLength: number; triangles: number; vertices: number}

export interface VehicleBodyTexture {
  sha256: string;
  byteLength: number;
  /** The full file's size, level count and KTX format name: stated exactly when the texture has a start file, so a reader knows how many levels the start leaves out. */
  width?: number;
  height?: number;
  levels?: number;
  format?: string;
  /** True when only the interior GLB's materials use the texture. */
  interiorOnly?: true;
  start?: TextureStart;
}

/**
 * A cockpit volume of a body (docs/PACKAGE_FORMAT.md, Vehicles): `width * height * depth` unsigned bytes, x fastest, then y, then z, no header. Each byte
 * is a signed distance stored as `d = byte / 255 * 2 - 1` (see the descriptor's material `reflectionOcclusion`).
 */
export interface VehicleBodyVolume {sha256: string; byteLength: number; width: number; height: number; depth: number}

/** The far model of a body: its GLB and the camera distance in metres from which it equals the exterior GLB's parts. */
export interface VehicleFarModel extends VehicleBodyModel {fromM: number}

/** One 3D body of the catalog. */
export interface VehicleBody extends VehicleBodyModel {
  /** The installed vehicle folder, or `<folder>.<hash>` for a further geometry of that folder. Unique. */
  folder: string;
  /** Sorted, duplicate-free, upper-case list of every vehicle id the body serves, across records. */
  vehicleIds: string[];
  /** SHA-256 of the descriptor file. */
  descriptorSha256: string;
  /** The driver-camera-only GLB; null when the body has no such part. */
  interior: VehicleBodyModel | null;
  /** The far model GLB: the exterior parts drawn from `fromM` metres on, merged by role (docs/PACKAGE_FORMAT.md, Vehicles). */
  far: VehicleFarModel;
  /** Every texture the body uses, sorted by `sha256`. */
  textures: VehicleBodyTexture[];
  /** Every cockpit volume the body's materials use, sorted by `sha256`; empty when none does. */
  volumes: VehicleBodyVolume[];
}

/** `vehicles/index.json`. */
export interface VehicleCatalog {vehicles: VehicleRecord[]; bodies: VehicleBody[]}
/** The catalog during a build, before the bodies are assembled (`bodies` absent) or while a rebuild leaves ids without a body. */
export interface VehicleBuildCatalog {vehicles: VehicleRecord[]; bodies?: VehicleBody[]}

export const VEHICLE_CATALOG_KEYS = ['vehicles', 'bodies'] as const;
const RECORD_KEYS = ['id', 'model', 'carClass', 'vehicleIds', 'dimensions', 'handling', 'deploymentKw', 'outlineXZ', 'replayOriginOffsetXZ'];
const BODY_KEYS = ['folder', 'vehicleIds', 'descriptorSha256', 'sha256', 'byteLength', 'triangles', 'vertices', 'interior', 'far', 'textures', 'volumes'];
const MAX_RECORDS = 2000, MAX_BODIES = 256, MAX_IDS = 5000, MAX_TEXTURES = 4096, MAX_VOLUMES = 64, MAX_VOLUME_SIDE = 512;

/** A VEH id as the records and the game write it: any case, with or without `.veh`; the canonical form is upper case without it. */
export const normalizeVehicleId = (id: string): string => id.trim().replace(/\.veh$/i, '').toUpperCase();

function parseModel(value: unknown, what: string, keys: string[]): void {
  const model = record(value, what);
  exactKeys(model, keys, what);
  sha256(model.sha256, `${what}.sha256`);
  for (const key of ['byteLength', 'triangles', 'vertices']) positiveCount(model[key], `${what}.${key}`);
}

function parseBody(value: unknown, what: string): VehicleBody {
  const body = record(value, what);
  exactKeys(body, BODY_KEYS, what);
  const folder = text(body.folder, `${what}.folder`, 120);
  if (!BODY_FOLDER.test(folder)) throw Error(`${what}.folder: invalid vehicle body folder`);
  const ids = array(body.vehicleIds, `${what}.vehicleIds`, MAX_IDS).map((id, i) => text(id, `${what}.vehicleIds[${i}]`, 160));
  if (!ids.length || ids.some(id => !/^[A-Z0-9_-]+$/.test(id))) throw Error(`${what}.vehicleIds: expected a list of upper-case vehicle ids`);
  sha256(body.descriptorSha256, `${what}.descriptorSha256`);
  parseModel(body, what, BODY_KEYS);
  if (body.interior !== null) parseModel(body.interior, `${what}.interior`, ['sha256', 'byteLength', 'triangles', 'vertices']);
  parseModel(body.far, `${what}.far`, ['sha256', 'byteLength', 'triangles', 'vertices', 'fromM']);
  const fromM = (body.far as Obj).fromM;
  if (typeof fromM !== 'number' || !Number.isFinite(fromM) || fromM < 0 || fromM > 10000) throw Error(`${what}.far.fromM: expected a distance in metres`);
  const textures = array(body.textures, `${what}.textures`, MAX_TEXTURES).map((item, i) => {
    const at = `${what}.textures[${i}]`, texture = record(item, at);
    knownKeys(texture, ['sha256', 'byteLength'], ['width', 'height', 'levels', 'format', 'interiorOnly', 'start'], at);
    sha256(texture.sha256, `${at}.sha256`);
    positiveCount(texture.byteLength, `${at}.byteLength`);
    if (texture.interiorOnly !== undefined && texture.interiorOnly !== true) throw Error(`${at}.interiorOnly: expected true`);
    if (texture.start === undefined) {
      for (const key of FULL_SIZE_KEYS) if (texture[key] !== undefined) throw Error(`${at}.${key}: stated only beside a start file`);
    } else {
      for (const key of FULL_SIZE_KEYS) if (texture[key] === undefined) throw Error(`${at}: a texture with a start file states its ${key}`);
      for (const key of ['width', 'height', 'levels']) positiveCount(texture[key], `${at}.${key}`);
      text(texture.format, `${at}.format`, 64);
      parseTextureStart(texture.start, `${at}.start`, texture as {width: number; height: number; levels: number; format: string} & Obj);
    }
    return texture.sha256 as string;
  });
  sortedUnique(textures, `${what}.textures (by sha256)`);
  const volumes = array(body.volumes, `${what}.volumes`, MAX_VOLUMES).map((item, i) => {
    const at = `${what}.volumes[${i}]`, volume = record(item, at);
    exactKeys(volume, ['sha256', 'byteLength', 'width', 'height', 'depth'], at);
    sha256(volume.sha256, `${at}.sha256`);
    const [width, height, depth] = ['width', 'height', 'depth'].map(key => positiveCount(volume[key], `${at}.${key}`, MAX_VOLUME_SIDE));
    if (positiveCount(volume.byteLength, `${at}.byteLength`) !== width * height * depth) throw Error(`${at}.byteLength: expected width * height * depth bytes`);
    return volume.sha256 as string;
  });
  sortedUnique(volumes, `${what}.volumes (by sha256)`);
  return value as VehicleBody;
}

/**
 * Problems with how the catalog's bodies serve the records' vehicle ids: bodies sorted by folder with unique folders and sorted unique
 * upper-case ids, every record id in exactly one body, every body id an id of exactly one record (ids are unique across records, which
 * `parseVehicleCatalog` checks). A body may serve ids of several records. `partial` tolerates ids without a body (a `--cars` rebuild) but nothing else.
 */
export function vehicleBodyProblems(catalog: VehicleBuildCatalog, {partial = false}: {partial?: boolean} = {}): string[] {
  const problems: string[] = [], bodies = catalog.bodies;
  if (!Array.isArray(bodies)) return ['The catalog has no bodies list'];
  const recordOf = new Map<string, string>(), owner = new Map<string, string>(), folders = new Set<string>();
  for (const vehicle of catalog.vehicles) for (const id of vehicle.vehicleIds) recordOf.set(id, vehicle.id);
  bodies.forEach((body, index) => {
    if (folders.has(body.folder)) problems.push(`body ${body.folder} is listed twice`);
    folders.add(body.folder);
    if (index > 0 && !(bodies[index - 1].folder < body.folder)) problems.push(`bodies are not sorted by folder at ${body.folder}`);
    if (body.vehicleIds.some((id, i) => id !== id.toUpperCase() || (i > 0 && !(body.vehicleIds[i - 1] < id)))) {
      problems.push(`body ${body.folder}: vehicleIds are not sorted, unique and upper-case`);
    }
    for (const id of body.vehicleIds) {
      if (!recordOf.has(id)) problems.push(`body ${body.folder} names ${id}, which belongs to no record`);
      if (owner.has(id)) problems.push(`${id} is in bodies ${owner.get(id)} and ${body.folder}`);
      else owner.set(id, body.folder);
    }
  });
  if (!partial) for (const [id, vehicle] of recordOf) if (!owner.has(id)) problems.push(`${vehicle}: ${id} has no body`);
  return problems;
}

function parseRecord(item: unknown, at: string, ids: Set<string>, aliases: Set<string>): void {
  const row = record(item, at);
  knownKeys(row, RECORD_KEYS.slice(0, 4), RECORD_KEYS.slice(4), at);
  const id = text(row.id, `${at}.id`, 160);
  text(row.model, `${at}.model`, 160);
  text(row.carClass, `${at}.carClass`, 160);
  if (!/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id)) throw Error(`${at}: Invalid vehicle identity (${id})`);
  ids.add(id);
  for (const alias of array(row.vehicleIds, `${at}.vehicleIds`, MAX_IDS)) {
    const normalized = normalizeVehicleId(text(alias, `${at}.vehicleIds`, 160));
    if (!/^[A-Z0-9_-]+$/.test(normalized) || aliases.has(normalized)) throw Error(`${at}.vehicleIds: Conflicting vehicle alias ${normalized}`);
    aliases.add(normalized);
  }
  const pair = (v: unknown, what: string): [number, number] => {
    if (!Array.isArray(v) || v.length !== 2 || !v.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 10)) throw Error(`${what}: expected two coordinates within 10 m`);
    return v as [number, number];
  };
  let dimensions: {lengthM: number; widthM: number} | undefined;
  if (row.dimensions !== undefined) {
    const d = record(row.dimensions, `${at}.dimensions`);
    knownKeys(d, ['lengthM', 'widthM'], ['heightM'], `${at}.dimensions`);
    if (!(finite(d.lengthM, `${at}.dimensions.lengthM`) >= 3 && (d.lengthM as number) <= 7) || !(finite(d.widthM, `${at}.dimensions.widthM`) >= 1 && (d.widthM as number) <= 3)
      || (d.heightM !== undefined && !(finite(d.heightM, `${at}.dimensions.heightM`) >= 0.3 && (d.heightM as number) <= 3))) throw Error(`${at}.dimensions: Invalid vehicle dimensions`);
    dimensions = {lengthM: d.lengthM as number, widthM: d.widthM as number};
  }
  if (row.handling !== undefined) {
    const h = record(row.handling, `${at}.handling`);
    knownKeys(h, [], ['wheelbaseM', 'steeringRatio', 'defaultSteeringWheelRangeDeg', 'defaultSteeringLockDeg'], `${at}.handling`);
    const bounds: Record<string, number[]> = {wheelbaseM: [1.5, 4], steeringRatio: [3, 40], defaultSteeringWheelRangeDeg: [90, 1440], defaultSteeringLockDeg: [2, 60]};
    if (!Object.keys(h).length) throw Error(`${at}.handling: Empty handling data`);
    for (const [key, value] of Object.entries(h)) if (typeof value !== 'number' || !Number.isFinite(value) || value < bounds[key][0] || value > bounds[key][1]) throw Error(`${at}.handling.${key}: Invalid handling data`);
    const steering = [h.steeringRatio, h.defaultSteeringWheelRangeDeg, h.defaultSteeringLockDeg];
    if (steering.some(v => v !== undefined) && !steering.every(v => typeof v === 'number')) throw Error(`${at}.handling: Incomplete steering data`);
    if (h.steeringRatio !== undefined && Math.abs((h.defaultSteeringWheelRangeDeg as number) / (2 * (h.defaultSteeringLockDeg as number)) - (h.steeringRatio as number)) > 0.01) throw Error(`${at}.handling: Inconsistent steering data`);
  }
  // The MFD's deployment labels in kW, ascending, one per motor map position.
  if (row.deploymentKw !== undefined) {
    const kw = row.deploymentKw;
    if (!Array.isArray(kw) || kw.length < 2 || kw.length > 40 || kw.some((v, i) => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 500 || (i > 0 && v <= (kw[i - 1] as number)))) throw Error(`${at}.deploymentKw: Invalid deployment map`);
  }
  if (row.replayOriginOffsetXZ !== undefined) pair(row.replayOriginOffsetXZ, `${at}.replayOriginOffsetXZ`);
  if (row.outlineXZ !== undefined) {
    if (!dimensions || !Array.isArray(row.outlineXZ) || row.outlineXZ.length < 3 || row.outlineXZ.length > 256) throw Error(`${at}.outlineXZ: Invalid vehicle outline`);
    const outline = row.outlineXZ.map((p, i) => pair(p, `${at}.outlineXZ[${i}]`));
    if (outline.length > 3 && outline[0].every((n, i) => n === outline[outline.length - 1][i])) outline.pop();
    const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]);
    if (Math.abs(Math.max(...xs) - Math.min(...xs) - dimensions.widthM) > 0.02 || Math.abs(Math.max(...zs) - Math.min(...zs) - dimensions.lengthM) > 0.02) {
      throw Error(`${at}.outlineXZ: Outline dimensions disagree`);
    }
    for (let i = 0; i < outline.length; i++) {
      for (let j = i + 1; j < outline.length; j++) {
        if (outline[i][0] === outline[j][0] && outline[i][1] === outline[j][1]) throw Error(`${at}.outlineXZ: Outline dimensions disagree`);
      }
    }
    // A convex collision envelope: every point on one side of every edge.
    let sign = 0;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      for (const c of outline) {
        const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(cross) > 1e-8) { if (sign && sign !== Math.sign(cross)) throw Error(`${at}.outlineXZ: Outline must be convex`); sign = Math.sign(cross); }
      }
    }
    if (!sign) throw Error(`${at}.outlineXZ: Degenerate vehicle outline`);
  }
}

function parseRecords(catalog: Obj): void {
  const records = array(catalog.vehicles, 'vehicle catalog.vehicles', MAX_RECORDS), ids = new Set<string>(), aliases = new Set<string>();
  records.forEach((item, i) => parseRecord(item, `vehicles[${i}]`, ids, aliases));
}

/**
 * `vehicles/index.json`. The package form (`bodies: 'required'`, the default) is exactly `{vehicles, bodies}` in that order, with the bodies serving every record
 * id exactly once. A build (`bodies: 'optional'`) may still lack `bodies`; present ones are checked for shape and order, and how they serve the ids is left to
 * `vehicleBodyProblems`. Returns the value typed (unchanged).
 */
export function parseVehicleCatalog(value: unknown, {bodies = 'required'}: {bodies?: 'required' | 'optional'} = {}): VehicleCatalog {
  const catalog = record(value, 'vehicle catalog');
  if (bodies === 'required') orderedKeys(catalog, VEHICLE_CATALOG_KEYS, 'vehicle catalog'); else knownKeys(catalog, ['vehicles'], ['bodies'], 'vehicle catalog');
  parseRecords(catalog);
  if (catalog.bodies !== undefined) {
    array(catalog.bodies, 'vehicle catalog.bodies', MAX_BODIES).forEach((body, i) => parseBody(body, `bodies[${i}]`));
    if (bodies === 'required') {
      const problems = vehicleBodyProblems(catalog as unknown as VehicleCatalog);
      if (problems.length) throw Error(`vehicle catalog: bodies do not serve the vehicle ids exactly once: ${problems.slice(0, 5).join('; ')}`);
    }
  }
  return value as VehicleCatalog;
}

export interface VehicleLogos {logos: Record<string, string>}

/** `vehicles/logos.json`: `{logos}` of brand name to SVG text. A bad entry is an error here; a reader that treats logos as cosmetic may catch it. */
export function parseLogos(value: unknown): VehicleLogos {
  const payload = record(value, 'vehicle logos');
  exactKeys(payload, ['logos'], 'vehicle logos');
  const logos: Record<string, string> = {};
  for (const [key, svg] of Object.entries(record(payload.logos, 'vehicle logos.logos'))) {
    if (!text(key, 'logo brand', 160) || !/^[a-zA-Z0-9_ -]+$/.test(key) || typeof svg !== 'string') throw Error(`vehicle logos.${key}: Invalid logo brand identity`);
    const trimmed = svg.trim();
    if (!trimmed.startsWith('<svg') || !trimmed.endsWith('</svg>') || !trimmed.includes('viewBox') || trimmed.length > 2_000_000) throw Error(`vehicle logos.${key}: Invalid logo SVG content`);
    logos[key] = trimmed;
  }
  return {logos};
}

/**
 * The box every car outline is drawn in (`viewBox`, millimetres): x = 0 at the centre of the car's length with the front to the right, y = 0 on
 * the ground (the tyres' lowest point), up negative. One box and one scale for all cars, so outlines drawn at one size keep the cars' proportions.
 */
export const VEHICLE_OUTLINE_VIEWBOX = '-2600 -1400 5200 1420';
const MAX_OUTLINE_BYTES = 65_536;

export interface VehicleOutlines {outlines: Record<string, string>}

/**
 * The whole grammar of an outline SVG: one `<svg>` element holding one or more self-closed `<path>` elements, nothing else (no text, comment,
 * entity, other element or whitespace between elements). Attribute values are quoted and hold no quote, angle bracket or ampersand. Each element
 * allows only the attributes listed, each at most once, with the values given; `required` ones must be present.
 */
const OUTLINE_SVG = /^<svg((?: [A-Za-z-]+="[^"<>&]*")*)>((?:<path(?: [A-Za-z-]+="[^"<>&]*")*\/>)+)<\/svg>$/;
const OUTLINE_ATTRIBUTE = / ([A-Za-z-]+)="([^"<>&]*)"/g;
const STROKE_WIDTH = /^(?:0|[1-9]\d?)(?:\.\d{1,3})?$/;
const OUTLINE_ATTRIBUTES: Record<'svg' | 'path', Record<string, {value: (text: string) => boolean; required?: true}>> = {
  svg: {
    xmlns: {value: text => text === 'http://www.w3.org/2000/svg'},
    viewBox: {value: text => text === VEHICLE_OUTLINE_VIEWBOX, required: true},
    fill: {value: text => text === 'none', required: true},
    stroke: {value: text => text === 'currentColor', required: true},
    'stroke-width': {value: text => STROKE_WIDTH.test(text)},
    'stroke-linecap': {value: text => ['butt', 'round', 'square'].includes(text)},
    'stroke-linejoin': {value: text => ['miter', 'round', 'bevel'].includes(text)},
  },
  path: {
    // A move first, then moves and lines with plain (optionally signed, decimal) numbers: no curves, arcs or exponents.
    d: {value: text => /^[Mm](?:[MLHVZmlhvz]|-?\d+(?:\.\d+)?|[ ,])*$/.test(text), required: true},
    'stroke-width': {value: text => STROKE_WIDTH.test(text)},
    'vector-effect': {value: text => text === 'non-scaling-stroke'},
  },
};

function outlineAttributesValid(element: 'svg' | 'path', text: string): boolean {
  const allowed = OUTLINE_ATTRIBUTES[element], seen = new Set<string>();
  for (const [, name, value] of text.matchAll(OUTLINE_ATTRIBUTE)) {
    if (!Object.hasOwn(allowed, name) || seen.has(name) || !allowed[name].value(value)) return false;
    seen.add(name);
  }
  return Object.entries(allowed).every(([name, rule]) => !rule.required || seen.has(name));
}

/** True when `svg` is an outline SVG of the grammar above, at most MAX_OUTLINE_BYTES long. */
export function isOutlineSvg(svg: unknown): boolean {
  if (typeof svg !== 'string' || svg.length > MAX_OUTLINE_BYTES) return false;
  const match = OUTLINE_SVG.exec(svg);
  if (!match || !outlineAttributesValid('svg', match[1])) return false;
  return [...match[2].matchAll(/<path((?: [A-Za-z-]+="[^"<>&]*")*)\/>/g)].every(path => outlineAttributesValid('path', path[1]));
}

/**
 * `vehicles/outlines.json`: `{outlines}` of body folder to a side-view line drawing (docs/PACKAGE_FORMAT.md#car-outlines), folders sorted and
 * unique, each SVG of the outline grammar (isOutlineSvg): lines only, the outline box as its viewBox, no fill, strokes on `currentColor`. Which
 * folders it has (exactly the catalog's bodies) is a package check (vehicleOutlineProblems).
 */
export function parseOutlines(value: unknown): VehicleOutlines {
  const payload = record(value, 'vehicle outlines');
  exactKeys(payload, ['outlines'], 'vehicle outlines');
  const table = record(payload.outlines, 'vehicle outlines.outlines'), folders = Object.keys(table);
  if (folders.length > MAX_BODIES) throw Error('vehicle outlines.outlines: too many outlines');
  sortedUnique(folders, 'vehicle outlines.outlines');
  for (const folder of folders) {
    if (!BODY_FOLDER.test(folder)) throw Error(`vehicle outlines.${folder}: Invalid body folder`);
    if (!isOutlineSvg(table[folder])) throw Error(`vehicle outlines.${folder}: Invalid outline SVG`);
  }
  // Own data properties for every key, `__proto__` included.
  return {outlines: Object.fromEntries(folders.map(folder => [folder, table[folder] as string]))};
}

/** How an outline set fails to cover a catalog's bodies: every body folder has exactly one outline, and there is none for another folder. */
export function vehicleOutlineProblems(outlines: VehicleOutlines, catalog: {bodies?: Array<{folder: string}>}): string[] {
  const folders = new Set((catalog.bodies ?? []).map(body => body.folder)), problems: string[] = [];
  for (const folder of folders) if (!Object.hasOwn(outlines.outlines, folder)) problems.push(`body ${folder} has no outline`);
  for (const folder of Object.keys(outlines.outlines)) if (!folders.has(folder)) problems.push(`outline ${folder} is not a catalog body`);
  return problems;
}
