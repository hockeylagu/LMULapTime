/**
 * A car's setup definition as the app reads it (`GET /api/cars/:id/setup-definition`): the package's garage settings
 * of the car (docs/PACKAGE_FORMAT.md, Car setups) by the app's setting keys, each position with the text it reads.
 */

/**
 * Where a position's text comes from: the package's own label (`package`); the setting's first value and step written
 * as this car's stored driven setups write the setting, checked against every stored pair (`derived`); the label a
 * stored driven setup showed at that position (`seen`); or, with none of these, the bare place "n of count" (`position`).
 */
export type SetupLabelSource = 'package' | 'derived' | 'seen' | 'position';

/** One setting of the definition that has an app key. */
export interface SetupDefinitionSetting {
  /** The app's setting key, with its wheel for a per-wheel setting (`WM_CAMBER-W_FL`). */
  key: string;
  /** The number of positions, from 0. */
  count: number;
  /** The garage's default position, inside the range; null when the definition gives none. */
  defaultPosition: number | null;
  /** Each position's text, by position (`count` entries). */
  labels: string[];
  /** Each position's source, by position. */
  sources: SetupLabelSource[];
  /** The game's caption for the setting on this car ("Max Pedal Force"), from its driven setups; absent when none has one. */
  caption?: string;
}

/** A setup the game's garage loads for the car on a track: its file name and the position it gives each setting. */
export interface SetupTrackDefault {
  /** The setup file's name without `.svm`. */
  setup: string;
  /** Positions by the definition's setting keys, each inside its setting's range; only settings the definition has. */
  positions: Record<string, number>;
}

/** The kinds of track setup the game ships: its own (`game`) and Coach Dave Academy's race setups (`coachDave`). */
export type SetupTrackDefaultKind = 'game' | 'coachDave';

/** A definition setting with no app key: not editable. */
export interface SetupDefinitionUnmapped { section: string; name: string; }

export interface CarSetupDefinition {
  /** `carModelId`. */
  carId: string;
  /** The package definition the car takes: the one serving most of its vehicle ids. */
  source: { car: string; physics: string; upgrades: string | null };
  /** The car's vehicle ids that another definition serves (another season or variant): their ranges may differ. */
  otherVehicleIds: number;
  /**
   * Settings with more than zero positions, by key, in the definition's order: each garage upgrade type's first level
   * applied, and the levels the track picks on the reply's layout (`?layout=<layoutKey>`, the base lists without).
   */
  settings: SetupDefinitionSetting[];
  unmapped: SetupDefinitionUnmapped[];
  /**
   * The setups the game's garage loads for the car on the reply's layout, of each kind: the one naming the layout, else
   * the "Default" one loaded on any layout no setup of its kind names; null for a kind with neither. Absent without a layout.
   */
  trackDefaults?: Record<SetupTrackDefaultKind, SetupTrackDefault | null>;
}
