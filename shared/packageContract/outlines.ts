// Copied from LMUTrackPipeline/shared/contract/outlines.ts, do not edit: change it there and run npm run package -- sync-contract.
/**
 * `vehicles/outlines.json` (docs/PACKAGE_FORMAT.md#car-outlines): a side-view line drawing per catalog body. Its own file so that the car build
 * stamp, which hashes vehicles.ts, does not rebuild every car when an outline rule changes; vehicles.ts re-exports it.
 */
import {BODY_FOLDER} from './paths.js';
import {exactKeys, record, sortedUnique} from './strict.js';

/** An input-size guard; which folders the file has (exactly the catalog's bodies) is vehicleOutlineProblems. */
const MAX_OUTLINES = 4096;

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
  if (folders.length > MAX_OUTLINES) throw Error('vehicle outlines.outlines: too many outlines');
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
