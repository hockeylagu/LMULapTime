/**
 * A car setup as the app stores it: the `CarSetup` metadata of a native telemetry file, decoded
 * (docs/TELEMETRY_FORMAT.md, CarSetup). Settings the car does not have are not part of it.
 */

/** A wheel of a per-wheel setting (`WM_<NAME>-W_<wheel>`). */
export type SetupWheel = 'FL' | 'FR' | 'RL' | 'RR';

/** One setting the car has, as the garage showed it when the run started. */
export interface CarSetupSetting {
  /** The file's setting key (`VM_REAR_WING`, `WM_CAMBER-W_FL`). */
  key: string;
  /** The setting's position (`value`). */
  position: number;
  /** The first and last positions the setting could take (`minValue`, `maxValue - 1`); equal for a fixed setting. */
  firstPosition: number;
  lastPosition: number;
  /** The game's label of the position, trimmed ("8.8 deg", "P3 20x2mm", "Medium"). */
  label: string;
  /** The game's own name of the setting on this car, trimmed; null when it gives none. */
  caption: string | null;
}

/** A forward gear's top speed on the game's gear graph. */
export interface CarSetupGear {
  /** 1 for first gear. */
  gear: number;
  topSpeedKph: number;
}

/** A decoded setup: everything the app stores of it. */
export interface CarSetupRecord {
  symmetric: boolean;
  /** Ordered by key. */
  settings: CarSetupSetting[];
  /** Ordered by gear. */
  gears: CarSetupGear[];
}

/** The groups a setup view shows, in garage order. */
export type SetupGroupId = 'tyres' | 'aerodynamics' | 'suspension' | 'chassis' | 'dampers' | 'brakes' | 'drivetrain'
  | 'electronics' | 'engine' | 'steering' | 'gearing' | 'fuel' | 'other';

/** One value of a view row: a whole-car setting, or one wheel of a per-wheel setting. */
export interface SetupValue {
  key: string;
  label: string;
  position: number;
  /**
   * The first and last positions the setting could take; both null when the range is unknown: a setting of a setup file
   * or a saved setup that no driven setup of the car has (neither states a range, docs/SVM_FORMAT.md).
   */
  firstPosition: number | null;
  lastPosition: number | null;
}

/** One line of a setup view: a whole-car setting, or a per-wheel setting with each wheel the car has it on. */
export interface SetupViewRow {
  /** The setting key; for a per-wheel setting the key without its wheel (`WM_CAMBER`). */
  id: string;
  /** Our name of the setting, or the game's caption for this car in our case with its side ("Left dive plane"). */
  name: string;
  /** Every value has one position: the car cannot change it. */
  fixed: boolean;
  /** Per run (`isPerRunKey`): the load, a cockpit adjustment or the driver's pedal force or steering lock; not the setup. */
  perRun: boolean;
  /** A whole-car setting's value; absent on a per-wheel row. */
  value?: SetupValue;
  /** A per-wheel row's values; absent on a whole-car row. */
  wheels?: Partial<Record<SetupWheel, SetupValue>>;
}

export interface SetupViewGroup {
  id: SetupGroupId;
  name: string;
  rows: SetupViewRow[];
}

/**
 * A setup grouped for reading, as the sheet shows it. `GET /api/car/:id/setup-files/:folder/:name` answers a setup file
 * this way and `GET /api/car/:id/saved-setups/:savedId` a saved setup: ranges and captions from the car's driven setups,
 * no gears (neither has a gear graph).
 */
export interface SetupViewContent {
  symmetric: boolean;
  /** Groups in garage order, only those with a setting. */
  groups: SetupViewGroup[];
  /** Empty for a setup file and a saved setup. */
  gears: CarSetupGear[];
}

/** `GET /api/setups/:id`: one stored setup, grouped for reading. */
export interface CarSetupView extends SetupViewContent {
  id: number;
  /** The same-setup key (`CarSetupUse.carSetupKey`, `SessionSetupRun.carSetupKey`): the setup without its per-run settings. */
  carSetupKey: string;
}

/** One setting of two setups side by side, compared by label (a label at another position is no change). */
export interface SetupSettingDiff {
  /** The setting key (with its wheel for a per-wheel setting). */
  key: string;
  groupId: SetupGroupId;
  name: string;
  wheel: SetupWheel | null;
  /** The first setup's label; null when it does not have the setting. */
  before: string | null;
  /** The second setup's label; null when it does not have the setting. */
  after: string | null;
  same: boolean;
  /** Per run (`isPerRunKey`): the load, a cockpit adjustment or the driver's pedal force or steering lock; not the setup. */
  perRun: boolean;
}

/**
 * One run of a session: a telemetry file with laps, with the setup it started on. When no file of the session has a
 * lap, every file is a run.
 */
export interface SessionSetupRun {
  /** From 1, in recording order. */
  run: number;
  /** The recording's start (epoch ms). */
  startTimestamp: number;
  laps: number;
  /** The main run: the most laps among the runs with a setup, the later one on a tie. */
  main: boolean;
  /** Null when the file has no setup (or is not read yet). */
  setupId: number | null;
  /** Runs with the same key drove the same setup; they may differ per run (`isPerRunKey`). Computed, not stored. */
  carSetupKey: string | null;
  /**
   * The settings whose label differs from the main run's setup (`before` the main run's label, `after` this run's);
   * null for the main run and for a run without a setup.
   */
  changes: SetupSettingDiff[] | null;
  /**
   * The setting keys the run's session left free when it fixed the setup, sorted (`isLockedSetting`); null when there is
   * nothing to trim: an open setup, no setup, or a fixed one whose free settings are unknown (its recording is gone).
   */
  freeKeys: string[] | null;
  /** The names of the car's setup files (`CarSetupFile.name`) that read the same as this run's setup: sorted, each once; empty without a setup. */
  fileNames: string[];
  /** The names of the car's saved setups (`SavedSetup.name`) that read the same as this run's setup: sorted, each once; empty without a setup. */
  savedNames: string[];
}

/** `GET /api/session/:id/setups`: the main run's setup, and how every other run differed from it. */
export interface SessionSetups {
  sessionId: string;
  /** In recording order; empty for a session with no telemetry. */
  runs: SessionSetupRun[];
  /** The main run's setup; null when no run has one. */
  setup: CarSetupView | null;
  /** The main run's session fixed the setup: the driver could change only a few settings (TELEMETRY_FORMAT, CarSetup); false without a setup. */
  fixedSetup: boolean;
}

/** One setup (by `carSetupKey`, per-run settings left out) driven in a car on one circuit layout. */
export interface CarSetupUse {
  carSetupKey: string;
  /** The setup of the latest run with it: shows the setup with its latest per-run settings. */
  setupId: number;
  /** `unknown` for a track the definitions do not know: venue and course tell those apart. */
  layoutKey: string;
  trackVenue: string;
  trackCourse: string;
  /** The layout's display name (the track page's path). */
  track: string;
  sessions: number;
  runs: number;
  firstDrivenTimestamp: number;
  lastDrivenTimestamp: number;
  latestSessionId: string;
  /** The latest run's session fixed the setup: the driver could change only a few settings (TELEMETRY_FORMAT, CarSetup). */
  fixedSetup: boolean;
  /**
   * The setting keys its sessions left free, sorted: the union over its runs when every run's session fixed the setup
   * and each one's free settings are known; null otherwise (nothing to trim). Never set without `fixedSetup`.
   */
  freeKeys: string[] | null;
  /** The names of the car's setup files (`CarSetupFile.name`) that read the same as this setup: sorted, each once; empty when none. */
  fileNames: string[];
  /** The names of the car's saved setups (`SavedSetup.name`) that read the same as this setup: sorted, each once; empty when none. */
  savedNames: string[];
  /** The latest run's session as a save form's tag: `qualifying` for a qualifying session, else `race`. */
  latestSession: SetupSessionTag;
  /** The latest run's session as a save form's tag: `wet` when the driver's best lap there was wet (AGENTS 3B), else `dry`. */
  latestConditions: SetupConditionsTag;
}

/** The session a saved setup is meant for. */
export type SetupSessionTag = 'qualifying' | 'race';

/** The conditions a saved setup is meant for. */
export type SetupConditionsTag = 'dry' | 'wet';

/** Where a saved setup came from: a setup driven with telemetry, a setup file, or the car's defaults (a new setup). */
export type SavedSetupSourceKind = 'driven' | 'file' | 'defaults';

/** A circuit layout as the setups name it (`CarSetupUse`): `getCircuitSpecification(layoutKey)` reads it. */
export interface SetupCircuit {
  /** `unknown` for a track the definitions do not know: venue and course tell those apart. */
  layoutKey: string;
  trackVenue: string;
  trackCourse: string;
}

/**
 * A setup in the app's own library for one car: a named copy of every value of a driven setup, a setup file or the
 * car's defaults, for one circuit, session and conditions. It reads like a setup file: positions and labels, no ranges
 * and no gears. A driven setup reads the same as it by the rule of a setup file (`CarSetupFile`).
 */
export interface SavedSetup extends SetupCircuit {
  id: number;
  /** Unique per car and circuit, whatever the case; 1 to 80 characters. */
  name: string;
  /** Up to 2000 characters; empty when none. */
  note: string;
  /** The layout's display name (the track page's path). */
  track: string;
  session: SetupSessionTag;
  conditions: SetupConditionsTag;
  sourceKind: SavedSetupSourceKind;
  /** For a setup file `<folder>/<name>` at the time it was saved; null for a driven setup and the car's defaults. */
  sourceLabel: string | null;
  /**
   * The setting keys the fixed setup session it was copied from left free, sorted (`CarSetupUse.freeKeys`); null when
   * none: a copy of an open or unknown driven setup, of a setup file, or a new setup. Kept when it turns open.
   */
  freeKeys: string[] | null;
  /** A fixed setup: only its `freeKeys` change. Never true without them; a copy of a fixed driven setup starts fixed. */
  fixed: boolean;
  /** Epoch ms. */
  createdTimestamp: number;
  /** The last change of the name, note, circuit, tags or values (epoch ms); equal to `createdTimestamp` until one. */
  updatedTimestamp: number;
  /** The `carSetupKey`s of the car's driven setups that read the same as it: sorted, each once. */
  carSetupKeys: string[];
}

/**
 * What a saved setup is copied from: a driven setup of the car (`CarSetupUse.setupId`), a setup file of the car,
 * another saved setup of the car (the copy keeps that one's origin and rule), or the car's defaults (a new setup: every
 * setting of the car's setup definition at its default position, `defaultSetupRecord`).
 */
export type SavedSetupSource = { setupId: number } | { folder: string; name: string } | { savedId: number } | { defaults: true };

/**
 * A saved setup's identity and values, as the setup builder writes them: `PUT /api/car/:id/saved-setups/:savedId`
 * overwrites one with it ("Save"), and a create carries it with its source.
 */
export interface SavedSetupBody {
  name: string;
  /** May be empty. */
  note: string;
  circuit: SetupCircuit;
  session: SetupSessionTag;
  conditions: SetupConditionsTag;
  /**
   * Built in the setup builder: positions by key over the source's values (a saved setup's own when overwriting), each
   * checked against the car's setup definition on the circuit and labelled from it (a position equal to the source's
   * keeps the source's label). The source is never changed; its values as they are when absent.
   */
  settings?: Record<string, number>;
  /** Left and right linked; the source's flag when absent. */
  symmetric?: boolean;
  /**
   * The layout key whose track-picked tyre compound lists the settings were built on (the base lists when absent); never
   * stored. The compounds are checked against the lists of the circuit's own layout, moved there by name.
   */
  layout?: string;
  /** Fixed (only the source's free keys change) or open; the source's rule when absent. Fixed needs a source with free keys. */
  fixed?: boolean;
}

/** `POST /api/car/:id/saved-setups`: a new saved setup from its source; the source is never changed. */
export interface SavedSetupCreate extends SavedSetupBody {
  source: SavedSetupSource;
}

/**
 * A setup file of the car in the game's settings folder (docs/SVM_FORMAT.md), read from disk when asked. A driven setup
 * reads the same as the file when every setting not per run (`isPerRunKey`) has the same label in both.
 */
export interface CarSetupFile {
  /** The settings subfolder, as the game names it ("Bahrain", "Lemans"). */
  folder: string;
  /** The file name without `.svm`. */
  name: string;
  /** The file's last write (epoch ms). */
  savedTimestamp: number;
  /** The file's `Notes`; empty when none. */
  notes: string;
  /** The `carSetupKey`s of the car's driven setups that read the same as the file: sorted, each once. */
  carSetupKeys: string[];
}

/** `GET /api/car/:id/setups`: latest driven first. */
export interface CarSetups {
  /** `carModelId(carClass, model)`. */
  id: string;
  setups: CarSetupUse[];
  /** The car's setup files, latest saved first, then by folder and name. */
  files: CarSetupFile[];
  /** The car's saved setups, latest saved first. */
  saved: SavedSetup[];
  /** Where a new setup starts: the circuit of the car's latest session, else of the driver's latest session; null with none. */
  latestCircuit: SetupCircuit | null;
}
