import type { CarSetupDefinition, SetupDefinitionSetting } from '../../types/cars/setupDefinition.js';
import { setupSettingInfo, splitSetupKey } from './setupKeys.js';

/**
 * How a setup drives (docs/analysis/SETUP_EFFECTS.md, §6.4 and §6.5), read against the game's own setups of the car
 * across its tracks (`SetupDefinitionSetting.gameTracks`), on four axes: the balance, safe or pointy in each part of a
 * corner (safe: stable and forgiving, the rear stays behind the driver; pointy: rotates readily and asks the driver to
 * catch it), then three trade-offs of the car's character, each with a price at both ends: downforce against top speed
 * (the wing), margin against a low car (ride height), compliance against response (springs, bars and slow dampers; bars
 * act in roll only, so they sharpen the response without riding bumps worse; dampers shape the transitions). Only
 * effects the research marks True (§10) are rules here, and a brake balance moved rearward is pointier on entry with ABS
 * too (driver, 2026-12-02: "with gt3 back bias is pointy"); the disputed ones (rear slow rebound on entry, front slow rebound on exit, diff power lock and preload on exit),
 * the two-sided ones (fast bump: too stiff skips, too soft bottoms) and the unsettled ones (packers; camber, whose right
 * amount the tyre temperatures decide: driver, 2026-12-02, "If uncertain keep it out") are left out.
 * Deterministic: the same values read the same.
 */

/** A part of the balance (a phase of a corner) or a trade-off of the car's character. */
export type SetupPhase = 'entry' | 'slow' | 'exit' | 'fast' | 'downforce' | 'margin' | 'compliance';

/** Which axis a phase belongs to: the balance (safe ↔ pointy, four phases) or one of the character trade-offs. */
export type PhaseGroup = 'balance' | 'character';

/**
 * The phases in order. A positive pull is pointier on the balance; on the character axes it is toward `ends[1]`
 * (more downforce, a lower car, a stiffer response) and a negative one toward `ends[0]`.
 */
export const SETUP_PHASES: ReadonlyArray<{ id: SetupPhase; name: string; group: PhaseGroup; ends: readonly [string, string] }> = [
  { id: 'entry', name: 'Braking and entry', group: 'balance', ends: ['Safe', 'Pointy'] },
  { id: 'slow', name: 'Slow corners', group: 'balance', ends: ['Safe', 'Pointy'] },
  { id: 'exit', name: 'Exit', group: 'balance', ends: ['Safe', 'Pointy'] },
  { id: 'fast', name: 'Fast corners', group: 'balance', ends: ['Safe', 'Pointy'] },
  { id: 'downforce', name: 'Downforce', group: 'character', ends: ['Top speed', 'Downforce'] },
  { id: 'margin', name: 'Ride height', group: 'character', ends: ['Margin', 'Low car'] },
  { id: 'compliance', name: 'Stiffness', group: 'character', ends: ['Compliance', 'Response'] },
];

/** What a phase gets when a setting moves it up (pointier, toward its second end) or down. */
const PHASE_EFFECT: Record<SetupPhase, { up: string; down: string }> = {
  entry: { up: 'turns in more on the brakes', down: 'more stable on the brakes and into the turn' },
  slow: { up: 'more rotation in slow corners', down: 'more push in slow corners' },
  exit: { up: 'a livelier rear on exit', down: 'more traction and a calmer rear on exit' },
  fast: { up: 'more front bite in fast corners, a lighter rear', down: 'a more planted rear in fast corners' },
  downforce: { up: 'more downforce', down: 'less downforce' },
  margin: { up: 'less margin over kerbs and bumps', down: 'more margin over kerbs and bumps' },
  compliance: { up: 'a sharper, stiffer response', down: 'a softer, slower response' },
};

/**
 * One rule: a setting (by its key without the wheel; a per-wheel one on one axle, both wheels read), what "more" means
 * for it, and which phases more of it moves up (+1: pointier, or toward the axis's second end) or down (-1). `rake`: which way more of it moves the rake,
 * read on fast corners as the rake itself (`setupRake`), not per end. Rules of one `group` are one control (the TC maps)
 * and read as one. `more` and `less` name the change; `costMore` and `costLess` what it costs besides.
 */
interface Rule {
  id: string;
  axle?: 'front' | 'rear';
  group?: { id: string; name: string };
  phases: Partial<Record<SetupPhase, 1 | -1>>;
  rake?: 1 | -1;
  /** What more and less of it do, in its own words, in place of the phases' (brake balance: only when trail braking). */
  says?: { more: string; less: string };
  more: string;
  less: string;
  costMore?: string;
  costLess?: string;
}

const TC = { id: 'tc', name: 'TC' };

/** The slow dampers: on the stiffness axis, an axle's bump and rebound read as one input. */
const SLOW_DAMPERS = new Set(['WM_SLOWBUMP', 'WM_SLOWREBOUND']);

const RULES: readonly Rule[] = [
  { id: 'VM_REAR_WING', phases: { fast: -1, downforce: 1 }, more: 'more wing', less: 'less wing', costMore: 'less top speed', costLess: 'more top speed' },
  { id: 'WM_RIDEHEIGHT', axle: 'front', phases: { margin: -1 }, rake: -1, more: 'higher front, less rake', less: 'lower front, more rake' },
  { id: 'WM_RIDEHEIGHT', axle: 'rear', phases: { margin: -1 }, rake: 1, more: 'higher rear, more rake', less: 'lower rear, less rake' },
  { id: 'VM_FRONT_ANTISWAY', phases: { slow: -1, compliance: 1 }, more: 'stiffer', less: 'softer' },
  { id: 'VM_REAR_ANTISWAY', phases: { slow: 1, exit: 1, compliance: 1 }, more: 'stiffer', less: 'softer' },
  { id: 'WM_SPRING', axle: 'front', phases: { slow: -1, compliance: 1 }, more: 'stiffer', less: 'softer' },
  { id: 'WM_SPRING', axle: 'rear', phases: { slow: 1, exit: 1, compliance: 1 }, more: 'stiffer', less: 'softer' },
  { id: 'WM_SLOWBUMP', axle: 'front', phases: { entry: -1, compliance: 1 }, more: 'stiffer', less: 'softer' },
  { id: 'WM_SLOWBUMP', axle: 'rear', phases: { exit: 1, compliance: 1 }, more: 'stiffer', less: 'softer' },
  { id: 'WM_SLOWREBOUND', axle: 'front', phases: { compliance: 1 }, more: 'stiffer', less: 'softer' },
  { id: 'WM_SLOWREBOUND', axle: 'rear', phases: { compliance: 1 }, more: 'stiffer', less: 'softer' },
  // Driver, 2026-12-02: "Bias rearward is nervous in the tail brake, in straight it's fine".
  { id: 'VM_BRAKE_BALANCE', phases: { entry: 1 }, more: 'more rearward', less: 'more forward',
    says: { more: 'a nervous rear when trail braking; straight-line braking stays fine', less: 'a calmer rear when trail braking, more push on turn-in' } },
  { id: 'VM_BRAKE_MIGRATION', phases: { entry: -1 }, more: 'more migration', less: 'less migration' },
  { id: 'VM_ANTILOCKBRAKESYSTEMMAP', phases: { entry: -1 }, more: 'more ABS', less: 'less ABS', costLess: 'more lock-ups' },
  { id: 'VM_DIFF_PRELOAD', phases: { entry: -1, slow: -1 }, more: 'more preload', less: 'less preload' },
  { id: 'VM_DIFF_COAST', phases: { entry: -1 }, more: 'more coast lock', less: 'less coast lock' },
  { id: 'VM_TRACTIONCONTROLMAP', group: TC, phases: { exit: -1 }, more: 'more TC', less: 'less TC', costMore: 'slower exits', costLess: 'more wheelspin' },
  { id: 'VM_TRACTIONCONTROLPOWERCUTMAP', group: TC, phases: { exit: -1 }, more: 'more power cut', less: 'less power cut', costMore: 'slower exits' },
  { id: 'VM_TRACTIONCONTROLSLIPANGLEMAP', group: TC, phases: { exit: -1 }, more: 'less slip allowed', less: 'more slip allowed', costMore: 'slower exits' },
  { id: 'VM_FRONT_TOEIN', phases: { entry: -1 }, more: 'more toe-in', less: 'more toe-out' },
  { id: 'VM_REAR_TOEIN', phases: { entry: -1, exit: -1 }, more: 'more toe-in', less: 'more toe-out' },
];

const AXLE_WHEELS = { front: ['FL', 'FR'], rear: ['RL', 'RR'] } as const;
const WHEEL_NAMES: Record<string, string> = { FL: 'Front left', FR: 'Front right', RL: 'Rear left', RR: 'Rear right' };

/** The rule of a key; a per-wheel key by its wheel's axle. */
function ruleOf(key: string): Rule | null {
  const { id, wheel } = splitSetupKey(key);
  return RULES.find(rule => rule.id === id
    && (rule.axle === undefined ? wheel === null : wheel !== null && (AXLE_WHEELS[rule.axle] as readonly string[]).includes(wheel))) ?? null;
}

/** The first number a label states ("52.0:48.0" → 52, "5.4 cm" → 5.4); "Disabled" reads 0; null without one. */
const labelNumber = (label: string): number | null => {
  if (/disabled/i.test(label)) return 0;
  const match = /-?\d+(?:\.\d+)?/.exec(label);
  return match ? Number(match[0]) : null;
};

/**
 * Whether a higher position is more of the setting (+1) or less (-1), from its labels: dampers that count down as they
 * stiffen ("B41 (soft)" .. "B1 (hard)" still rise; "(hard)" first falls), a brake balance whose front share grows to the
 * right (more forward), a brake migration whose shift shrinks to the right ("2.5% F" .. "Disabled"). Every other setting
 * rises.
 */
export function positionDirection(setting: Pick<SetupDefinitionSetting, 'key' | 'labels'>): 1 | -1 {
  const first = setting.labels[0] ?? '', last = setting.labels.at(-1) ?? '';
  if (/\(hard\)/i.test(first) || /\(soft\)/i.test(last)) return -1;
  const id = splitSetupKey(setting.key).id;
  if (id === 'VM_BRAKE_BALANCE' || id === 'VM_BRAKE_MIGRATION') {
    const values = setting.labels.map(labelNumber).filter((value): value is number => value !== null);
    const grows = values.length >= 2 && values.at(-1)! > values[0];
    const shrinks = values.length >= 2 && values.at(-1)! < values[0];
    // Balance: the front share growing is less rearward. Migration: the shift shrinking is less migration.
    if (id === 'VM_BRAKE_BALANCE' ? grows : shrinks) return -1;
  }
  return 1;
}

/**
 * A value against the game's setups of the car across tracks, as "more": 0 in the middle of their band, ±1 at its
 * ends, up to ±2 beyond. A band of one value (the car's standard) reads `single` per unit.
 */
const placeIn = (value: number, band: { min: number; max: number }, single: number): number => {
  const [middle, half] = band.max > band.min ? [(band.min + band.max) / 2, (band.max - band.min) / 2] : [band.min, single];
  return Math.min(Math.max((value - middle) / half, -2), 2);
};

/** A position against its setting's game band (a quarter of the range per unit for a standard; without a band, the whole range). */
function against(setting: SetupDefinitionSetting, position: number): number {
  const span = Math.max(setting.count - 1, 1);
  const band = setting.gameTracks ?? { min: 0, max: span };
  return placeIn(position, band, Math.max(span / 4, 1)) * positionDirection(setting);
}

/** At the car's standard: the game's setups all take one position and the setup takes it too. */
const atStandard = (setting: SetupDefinitionSetting, position: number): boolean =>
  setting.gameTracks !== undefined && setting.gameTracks.min === setting.gameTracks.max && position === setting.gameTracks.min;

/** One axle's ride height from its wheels' labels, in the labels' unit; null when a wheel lacks a position or a number. */
function axleHeight(settings: ReadonlyArray<Pick<SetupDefinitionSetting, 'key' | 'labels'>>, positions: Readonly<Record<string, number>>,
  axle: 'front' | 'rear'): number | null {
  const heights = AXLE_WHEELS[axle].map(wheel => {
    const key = `WM_RIDEHEIGHT-W_${wheel}`;
    const setting = settings.find(entry => entry.key === key);
    const position = positions[key];
    // Only a height the label states ("5.4 cm"): a bare place ("7 of 12") is no height.
    const match = setting && position !== undefined ? /^\s*(-?\d+(?:\.\d+)?)\s*(?:cm|mm)\s*$/i.exec(setting.labels[position] ?? '') : null;
    return match ? Number(match[1]) : null;
  });
  const [left, right] = heights;
  return left === null || right === null ? null : (left + right) / 2;
}

/**
 * The rake of a setup: the rear ride height less the front, each axle the mean of its wheels, in the ride height
 * labels' unit ("6.6 cm" .. "5.4 cm" → 1.2). Null when the labels state no heights.
 */
export function setupRake(settings: ReadonlyArray<Pick<SetupDefinitionSetting, 'key' | 'labels'>>, positions: Readonly<Record<string, number>>): number | null {
  const front = axleHeight(settings, positions, 'front'), rear = axleHeight(settings, positions, 'rear');
  return front === null || rear === null ? null : Math.round((rear - front) * 1000) / 1000;
}

/**
 * One input of a phase: its name, value, the game's band and the default setup's value on the setup's layout (`here`,
 * null without one) in words, toward pointy (+) or safe (-), and whether it sits on the car's standard.
 */
export interface PhaseDriver { key: string; name: string; value: string; gameBand: string | null; here: string | null; pull: number; standard: boolean; }

export type PhaseLevel = -2 | -1 | 0 | 1 | 2;

/**
 * A phase read: its level (-2 much safer .. +2 much pointier than the game runs the car; on a character axis, toward its
 * first or second end), its ends, and what pulls it.
 */
export interface PhaseReading {
  phase: SetupPhase; name: string; group: PhaseGroup; ends: readonly [string, string]; level: PhaseLevel; drivers: PhaseDriver[];
}

/**
 * A score in levels: ±1 toward an end of how the game runs the car (its band reads up to ±1), ±2 only past the game's own
 * setups (a setup the game ships never reads it).
 */
const levelOf = (score: number): PhaseLevel => {
  if (score <= -1.05) return -2;
  if (score <= -0.25) return -1;
  if (score < 0.25) return 0;
  return score < 1.05 ? 1 : 2;
};

const settingName = (setting: Pick<SetupDefinitionSetting, 'key'>, apart = false): string => {
  const { id, wheel } = splitSetupKey(setting.key);
  const name = setupSettingInfo(id).name;
  if (!wheel) return name;
  const where = apart ? WHEEL_NAMES[wheel] : wheel.startsWith('F') ? 'Front' : 'Rear';
  return `${where} ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
};

const labelAt = (setting: SetupDefinitionSetting, position: number): string => setting.labels[position] ?? `${position + 1} of ${setting.count}`;

const bandText = (setting: SetupDefinitionSetting): string | null => {
  const band = setting.gameTracks;
  if (!band) return null;
  return band.min === band.max ? labelAt(setting, band.min) : `${labelAt(setting, band.min)} to ${labelAt(setting, band.max)}`;
};

/** Texts side by side, each once; null without any. */
const joined = (texts: ReadonlyArray<string | null>): string | null => {
  const unique = [...new Set(texts.filter((text): text is string => text !== null))];
  return unique.length ? unique.join(' / ') : null;
};

/** The settings of one control on one phase (both wheels of an axle, the TC maps) as one input: values side by side, the pull their mean. */
function mergeDrivers(entries: readonly PhaseDriver[]): PhaseDriver {
  if (entries.length === 1) return entries[0];
  // A setting on the car's standard does not dilute the ones moved (a TC map the game never changes beside a power cut).
  const moving = entries.some(entry => !entry.standard) ? entries.filter(entry => !entry.standard) : entries;
  return {
    key: entries[0].key, name: entries[0].name, value: joined(entries.map(entry => entry.value)) ?? '',
    gameBand: joined(entries.map(entry => entry.gameBand)), here: joined(entries.map(entry => entry.here)),
    pull: moving.reduce((sum, entry) => sum + entry.pull, 0) / moving.length, standard: entries.every(entry => entry.standard),
  };
}

const number = (value: number): string => String(Math.round(value * 100) / 100);

/** The rake input of fast corners, against the game's rake across tracks (`gameRake`); null without heights or a band. */
function rakeDriver(definition: Pick<CarSetupDefinition, 'settings' | 'gameRake'>, positions: Readonly<Record<string, number>>): PhaseDriver | null {
  const rake = setupRake(definition.settings, positions);
  const band = definition.gameRake;
  if (rake === null || !band) return null;
  const rear = definition.settings.find(setting => setting.key === 'WM_RIDEHEIGHT-W_RL');
  const unit = /[a-z]+\s*$/i.exec(rear?.labels[0] ?? '')?.[0].trim() ?? '';
  const ends = rear ? [labelNumber(rear.labels[0] ?? ''), labelNumber(rear.labels.at(-1) ?? '')] : [];
  // A rake the game never changes reads a quarter of the rear ride height range per unit.
  const single = ends[0] !== null && ends[1] !== null && ends[0] !== undefined && ends[1] !== undefined && ends[1] !== ends[0] ? Math.abs(ends[1] - ends[0]) / 4 : 1;
  const withUnit = (value: number) => `${number(value)}${unit ? ` ${unit}` : ''}`;
  return {
    key: 'rake', name: 'Rake', value: withUnit(rake),
    gameBand: band.min === band.max ? withUnit(band.min) : `${number(band.min)} to ${withUnit(band.max)}`, here: null,
    pull: placeIn(rake, band, single), standard: band.min === band.max && rake === band.min,
  };
}

/**
 * The default setup's value of each setting on the layout a definition was built for (`gameTracks.here`), by key, in
 * words; empty for a definition built without a layout.
 */
export function defaultsHere(definition: Pick<CarSetupDefinition, 'settings'>): Readonly<Record<string, string>> {
  const here: Record<string, string> = {};
  for (const setting of definition.settings) {
    const position = setting.gameTracks?.here;
    if (position !== undefined && position !== null) here[setting.key] = labelAt(setting, position);
  }
  return here;
}

/**
 * Each phase of a setup (`positions`, by key) on the car's definition: the mean pull of the inputs that move it, against
 * the game's setups of the car across tracks. An input on the car's standard is listed but does not dilute the others
 * (it counts once moved off it). A phase no input moves reads level 0. Each input carries the default setup's value on
 * the setup's layout from `here` (`defaultsHere`), when given.
 */
export function readSetupPhases(definition: Pick<CarSetupDefinition, 'settings' | 'gameRake'>, positions: Readonly<Record<string, number>>,
  here: Readonly<Record<string, string>> = {}): PhaseReading[] {
  const inputs = new Map<SetupPhase, Map<string, PhaseDriver[]>>(SETUP_PHASES.map(phase => [phase.id, new Map()]));
  const add = (phase: SetupPhase, group: string, driver: PhaseDriver) => {
    const groups = inputs.get(phase)!;
    groups.set(group, [...(groups.get(group) ?? []), driver]);
  };
  for (const setting of definition.settings) {
    const rule = setting.count > 1 ? ruleOf(setting.key) : null;
    const position = positions[setting.key];
    if (!rule || position === undefined) continue;
    const placed = against(setting, position);
    for (const [phase, sign] of Object.entries(rule.phases) as Array<[SetupPhase, 1 | -1]>) {
      // On the stiffness axis an axle's slow dampers are one input beside its spring and its bar.
      const dampers = phase === 'compliance' && SLOW_DAMPERS.has(rule.id) && rule.axle;
      const group = dampers ? `dampers:${dampers}` : rule.group?.id ?? `${rule.id}:${rule.axle ?? ''}`;
      const name = dampers ? `${dampers === 'front' ? 'Front' : 'Rear'} slow dampers` : rule.group?.name ?? settingName(setting);
      add(phase, group, { key: setting.key, name, value: labelAt(setting, position), gameBand: bandText(setting),
        here: here[setting.key] ?? null, pull: sign * placed, standard: atStandard(setting, position) });
    }
  }
  const rake = rakeDriver(definition, positions);
  if (rake) add('fast', 'rake', rake);
  return SETUP_PHASES.map(({ id, name, group, ends }) => {
    const drivers = [...inputs.get(id)!.values()].map(mergeDrivers).toSorted((a, b) => Math.abs(b.pull) - Math.abs(a.pull));
    const moving = drivers.filter(driver => !driver.standard);
    const score = moving.length ? moving.reduce((sum, driver) => sum + driver.pull, 0) / moving.length : 0;
    return { phase: id, name, group, ends, level: levelOf(score), drivers };
  });
}

const sentence = (parts: readonly string[]): string => {
  const text = parts.join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * One change in words (the builder's last change): the setting (by its wheel when the sides are `apart`), from and to,
 * what "more" or "less" of it does to each phase it moves (a ride height's rake on fast corners) and what it costs, and
 * for springs and bars how big the steps are on this car. Null when the position did not move.
 */
export function describeSetupChange(setting: SetupDefinitionSetting, from: number, to: number, apart = false): string | null {
  if (from === to) return null;
  const head = `${settingName(setting, apart)} ${labelAt(setting, from)} → ${labelAt(setting, to)}`;
  const steps = Math.abs(to - from);
  const click = setting.clickPercent === undefined ? ''
    : ` ${steps === 1 ? 'One click is' : `Each of the ${steps} clicks is`} about ${setting.clickPercent} % on this car.`;
  const rule = ruleOf(setting.key);
  if (!rule) return `${head}. Not part of the setup reading.${click}`;
  const more = (to - from) * positionDirection(setting) > 0;
  const signs = [...(rule.rake ? [['fast', rule.rake] as const] : []), ...(Object.entries(rule.phases) as Array<[SetupPhase, 1 | -1]>)];
  const effects = rule.says ? [more ? rule.says.more : rule.says.less]
    : signs.map(([phase, sign]) => (sign > 0) === more ? PHASE_EFFECT[phase].up : PHASE_EFFECT[phase].down);
  const cost = more ? rule.costMore : rule.costLess;
  return `${head} (${more ? rule.more : rule.less}). ${sentence(cost ? [...effects, cost] : effects)}.${click}`;
}
