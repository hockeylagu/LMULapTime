import { knownCarClass, listedCarId, resolveVehicle } from '../../shared/domain/vehicleMapping.js';
import { svmSettingKey } from './svmNames.js';

/** One setting line of a setup file: the game's index of the choice and its label, trimmed. */
export interface SvmSetting {
  index: number;
  label: string;
}

/**
 * A setup as a file states it: each setting line by telemetry key (`svmSettingKey`), "N/A" lines included, and whether
 * it is symmetric. A setup file, or a saved setup (stored the same way). No range, caption or gear top speed.
 */
export interface SetupLines {
  symmetric: boolean;
  settings: ReadonlyMap<string, SvmSetting>;
}

/** What the app reads of a game setup file (docs/SVM_FORMAT.md). */
export interface SvmFile {
  /** The header's `VehicleClassSetting` tokens; empty without the line. */
  vehicleClassTokens: string[];
  /** The `//VEH=` comment's vehicle file path; null without it. */
  vehicleFile: string | null;
  /** `[GENERAL] Notes`, without its quotes; empty when none. */
  notes: string;
  /** `[GENERAL] Symmetric`; null without the line. */
  symmetric: boolean | null;
  /** Each setting line with a telemetry counterpart (`svmSettingKey`), by that key. */
  settings: Map<string, SvmSetting>;
}

const SETTING = /^(-?\d+)\/\/(.*)$/;

/**
 * Reads a setup file's text: the header (`VehicleClassSetting`, the `//VEH=` comment), `[GENERAL]` notes and symmetry,
 * and every `Name=<index>//<label>` line the name map knows. Any line ending; other comment lines, unknown lines and
 * malformed lines are skipped.
 */
export function parseSvm(text: string): SvmFile {
  const file: SvmFile = { vehicleClassTokens: [], vehicleFile: null, notes: '', symmetric: null, settings: new Map() };
  let section: string | null = null;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('//')) {
      if (section === null && line.startsWith('//VEH=')) file.vehicleFile = line.slice('//VEH='.length).trim() || null;
      continue;
    }
    const heading = /^\[([^\]]+)\]$/.exec(line);
    if (heading) { section = heading[1].trim().toUpperCase(); continue; }
    const equals = line.indexOf('=');
    if (equals <= 0) continue;
    const name = line.slice(0, equals).trim();
    const value = line.slice(equals + 1);
    if (section === null) {
      if (name === 'VehicleClassSetting') file.vehicleClassTokens = unquote(value).split(/\s+/).filter(Boolean);
      continue;
    }
    if (section === 'GENERAL' && name === 'Notes') { file.notes = unquote(value); continue; }
    if (section === 'GENERAL' && name === 'Symmetric') { file.symmetric = value.trim() === '1'; continue; }
    const key = svmSettingKey(section, name);
    const setting = key ? SETTING.exec(value.trim()) : null;
    if (key && setting) file.settings.set(key, { index: Number(setting[1]), label: setting[2].trim() });
  }
  return file;
}

function unquote(value: string): string {
  const text = value.trim();
  return text.length >= 2 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1) : text;
}

/** A car of the car list. */
export interface SvmCar {
  carClass: string;
  model: string;
}

/**
 * The file's car: its `//VEH=` vehicle file (`resolveVehicle`); when that gives no model and class, the
 * `VehicleClassSetting` tokens complete it, a car name for the model and a class label for the class (`knownCarClass`).
 * Null when model or class stays unknown, when the tokens name two, or when the pair is no car of the list.
 */
export function svmCar(file: SvmFile): SvmCar | null {
  const vehicle = file.vehicleFile ? resolveVehicle(file.vehicleFile) : null;
  if (vehicle?.carClass) return { carClass: vehicle.carClass, model: vehicle.model };
  const models = new Set(vehicle ? [vehicle.model] : []);
  const classes = new Set<string>();
  for (const token of file.vehicleClassTokens) {
    const named = resolveVehicle(token);
    if (named) {
      models.add(named.model);
      if (named.carClass) classes.add(named.carClass);
    }
    const carClass = knownCarClass(token);
    if (carClass) classes.add(carClass);
  }
  if (models.size !== 1 || classes.size !== 1) return null;
  const car = { carClass: [...classes][0], model: [...models][0] };
  return listedCarId(car.carClass, car.model) ? car : null;
}
