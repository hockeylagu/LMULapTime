import type { SetupGroupId, SetupWheel } from '../../types/cars/carSetup.js';

/**
 * The setting keys of a native telemetry file's `CarSetup` the app knows (docs/TELEMETRY_FORMAT.md, CarSetup): the
 * keys are the file's field names; the groups, their order and the names are ours. A whole-car key reads
 * `VM_<NAME>`, a per-wheel key `WM_<NAME>-W_<wheel>`; the table names a per-wheel setting once, without its wheel.
 * A key the table does not know goes to "Other" under a name made from the key, never dropped.
 */

export const SETUP_GROUPS: ReadonlyArray<{ id: SetupGroupId; name: string }> = [
  { id: 'tyres', name: 'Tyres' },
  { id: 'aerodynamics', name: 'Aerodynamics' },
  { id: 'suspension', name: 'Suspension' },
  { id: 'chassis', name: 'Chassis' },
  { id: 'dampers', name: 'Dampers' },
  { id: 'brakes', name: 'Brakes' },
  { id: 'drivetrain', name: 'Drivetrain' },
  { id: 'electronics', name: 'Electronics' },
  { id: 'engine', name: 'Engine and cooling' },
  { id: 'steering', name: 'Steering' },
  { id: 'gearing', name: 'Gearing' },
  { id: 'fuel', name: 'Fuel and energy' },
  { id: 'other', name: 'Other' },
];

type Entry = readonly [id: string, name: string];
const numbered = (prefix: string, from: number, to: number, name: (n: number) => string, pad = 0): Entry[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [`${prefix}${String(from + i).padStart(pad, '0')}`, name(from + i)] as const);
const third = (end: 'FRONT' | 'REAR'): Entry[] => {
  const side = end === 'FRONT' ? 'Front' : 'Rear';
  return [
    [`VM_${end}_3RD_SPRING`, `${side} third spring`], [`VM_${end}_3RD_TENDERSPRING`, `${side} third tender spring`],
    [`VM_${end}_3RD_TENDERSPRINGTRAVEL`, `${side} third tender spring travel`], [`VM_${end}_3RD_PACKERS`, `${side} third packers`],
  ];
};
const thirdDampers = (end: 'FRONT' | 'REAR'): Entry[] => {
  const side = end === 'FRONT' ? 'Front' : 'Rear';
  return [
    [`VM_${end}_3RD_SLOWBUMP`, `${side} third slow bump`], [`VM_${end}_3RD_FASTBUMP`, `${side} third fast bump`],
    [`VM_${end}_3RD_SLOWREBOUND`, `${side} third slow rebound`], [`VM_${end}_3RD_FASTREBOUND`, `${side} third fast rebound`],
  ];
};

/** Each group's settings in garage order; a per-wheel setting by its key without the wheel. */
const TABLE: ReadonlyArray<readonly [SetupGroupId, readonly Entry[]]> = [
  ['tyres', [
    ['VM_FRONT_TIRE_COMPOUND', 'Front compound'], ['VM_REAR_TIRE_COMPOUND', 'Rear compound'],
    ['WM_COMPOUND', 'Compound'], ['WM_PRESSURE', 'Pressure'],
  ]],
  ['aerodynamics', [
    ['VM_FRONT_WING', 'Front wing'], ['VM_REAR_WING', 'Rear wing'],
    ['VM_LEFT_FENDER_FLARE', 'Left fender flare'], ['VM_RIGHT_FENDER_FLARE', 'Right fender flare'],
  ]],
  ['suspension', [
    ['WM_RIDEHEIGHT', 'Ride height'], ['WM_CAMBER', 'Camber'],
    ['VM_FRONT_TOEIN', 'Front toe'], ['VM_REAR_TOEIN', 'Rear toe'],
    ['VM_FRONT_TOEOFFSET', 'Front toe offset'], ['VM_REAR_TOEOFFSET', 'Rear toe offset'],
    ['VM_LEFT_CASTER', 'Left caster'], ['VM_RIGHT_CASTER', 'Right caster'],
    ['WM_SPRING', 'Spring'], ['WM_TENDERSPRING', 'Tender spring'], ['WM_TENDERSPRINGTRAVEL', 'Tender spring travel'],
    ['WM_SRUBBER', 'Spring rubber'], ['WM_PACKERS', 'Packers'],
    ['VM_FRONT_ANTISWAY', 'Front anti-roll bar'], ['VM_REAR_ANTISWAY', 'Rear anti-roll bar'],
    ...third('FRONT'), ...third('REAR'),
  ]],
  ['chassis', [
    ['VM_FRONT_WHEEL_TRACK', 'Front track width'], ['VM_REAR_WHEEL_TRACK', 'Rear track width'],
    ['VM_LEFT_TRACK_BAR', 'Left track bar'], ['VM_RIGHT_TRACK_BAR', 'Right track bar'],
    ['VM_WEIGHT_DISTRIB', 'Weight distribution'], ['VM_WEIGHT_LATERAL', 'Lateral weight'],
    ['VM_WEIGHT_VERTICAL', 'Vertical weight'], ['VM_WEIGHT_WEDGE', 'Wedge'],
    ...numbered('VM_CHASSIS_ADJ_', 0, 11, n => `Chassis adjustment ${n}`, 2),
  ]],
  ['dampers', [
    ['WM_SLOWBUMP', 'Slow bump'], ['WM_FASTBUMP', 'Fast bump'], ['WM_SLOWREBOUND', 'Slow rebound'], ['WM_FASTREBOUND', 'Fast rebound'],
    ...thirdDampers('FRONT'), ...thirdDampers('REAR'),
  ]],
  ['brakes', [
    ['VM_BRAKE_BALANCE', 'Brake balance'], ['VM_BRAKE_MIGRATION', 'Brake migration'], ['VM_BRAKE_PRESSURE', 'Brake pressure'],
    ['VM_BRAKE_DUCTS', 'Front brake ducts'], ['VM_BRAKE_DUCTS_REAR', 'Rear brake ducts'],
    ['WM_BRAKEDISC', 'Brake disc'], ['WM_BRAKEPAD', 'Brake pad'],
    ['VM_HANDBRAKE_PRESSURE', 'Handbrake pressure'], ['VM_HANDFRONTBRAKE_PRESSURE', 'Front handbrake pressure'],
  ]],
  ['drivetrain', [
    ['VM_DIFF_POWER', 'Diff power'], ['VM_DIFF_COAST', 'Diff coast'], ['VM_DIFF_PRELOAD', 'Diff preload'], ['VM_DIFF_PUMP', 'Diff pump'],
    ['VM_FRONT_DIFF_POWER', 'Front diff power'], ['VM_FRONT_DIFF_COAST', 'Front diff coast'],
    ['VM_FRONT_DIFF_PRELOAD', 'Front diff preload'], ['VM_FRONT_DIFF_PUMP', 'Front diff pump'],
    ['VM_TORQUE_SPLIT', 'Torque split'],
  ]],
  ['electronics', [
    ['VM_TRACTION_CONTROL', 'Traction control'], ['VM_TRACTIONCONTROLMAP', 'TC map'],
    ['VM_TRACTIONCONTROLPOWERCUTMAP', 'TC power cut'], ['VM_TRACTIONCONTROLSLIPANGLEMAP', 'TC slip angle'],
    ['VM_ANTILOCK_BRAKES', 'ABS'], ['VM_ANTILOCKBRAKESYSTEMMAP', 'ABS map'],
    ['VM_ELECTRIC_MOTOR_MAP', 'Electric motor map'], ['VM_REGEN_LEVEL', 'Regeneration level'],
  ]],
  ['engine', [
    ['VM_ENGINE_MIXTURE', 'Engine mixture'], ['VM_ENGINE_BOOST', 'Engine boost'], ['VM_ENGINE_BRAKEMAP', 'Engine braking'],
    ['VM_REV_LIMITER', 'Rev limiter'], ['VM_WATER_RADIATOR', 'Water radiator'], ['VM_OIL_RADIATOR', 'Oil radiator'],
  ]],
  ['steering', [['VM_STEER_LOCK', 'Steering lock']]],
  ['gearing', [
    ['VM_RATIO_SET', 'Gear ratio set'], ['VM_GEAR_FINAL', 'Final drive'],
    ...numbered('VM_GEAR_', 1, 9, n => `Gear ${n}`), ['VM_GEAR_REVERSE', 'Reverse gear'],
    ...numbered('VM_GEAR_UPSHIFT_RPM_', 1, 8, n => `Upshift revs, gear ${n}`),
    ['VM_GEAR_AUTOUPSHIFT', 'Auto upshift'], ['VM_GEAR_AUTODOWNSHIFT', 'Auto downshift'],
  ]],
  ['fuel', [
    ['VM_FUEL_LEVEL', 'Fuel'], ['VM_FUEL_CAPACITY', 'Fuel capacity'], ['VM_VIRTUAL_ENERGY', 'Virtual energy'],
    ['VM_NUM_PITSTOPS', 'Planned pit stops'], ...numbered('VM_PITSTOP_', 1, 3, n => `Stop ${n} fuel`),
  ]],
];

interface KnownSetting { groupId: SetupGroupId; name: string; order: number; }
const KNOWN = new Map<string, KnownSetting>(TABLE.flatMap(([groupId, entries]) =>
  entries.map(([id, name]) => [id, { groupId, name }] as const)).map(([id, known], order) => [id, { ...known, order }]));

/**
 * Per run: the load, the cockpit adjustments, and the driver's own pedal force and steering lock; not the setup. Fuel
 * level and capacity, virtual energy, planned stops and their fuel, every tyre compound; brake balance and migration,
 * the traction control settings, the ABS map, the electric motor map, the regeneration level; brake pressure (pedal
 * force) and steering lock. In a fixed-setup session these stay free while the setup does not. Two runs that differ
 * only here drove the same setup.
 */
const PER_RUN = new Set<string>([
  'VM_FUEL_LEVEL', 'VM_FUEL_CAPACITY', 'VM_VIRTUAL_ENERGY', 'VM_NUM_PITSTOPS', 'VM_PITSTOP_1', 'VM_PITSTOP_2', 'VM_PITSTOP_3',
  'VM_FRONT_TIRE_COMPOUND', 'VM_REAR_TIRE_COMPOUND', 'WM_COMPOUND',
  'VM_BRAKE_BALANCE', 'VM_BRAKE_MIGRATION',
  'VM_TRACTIONCONTROLMAP', 'VM_TRACTIONCONTROLPOWERCUTMAP', 'VM_TRACTIONCONTROLSLIPANGLEMAP', 'VM_ANTILOCKBRAKESYSTEMMAP',
  'VM_ELECTRIC_MOTOR_MAP', 'VM_REGEN_LEVEL',
  'VM_BRAKE_PRESSURE', 'VM_STEER_LOCK',
]);

/** A setting key split into its setting (`WM_CAMBER`) and wheel; a whole-car key has no wheel. */
export function splitSetupKey(key: string): { id: string; wheel: SetupWheel | null } {
  const match = /^(WM_.+)-W_(FL|FR|RL|RR)$/.exec(key);
  return match ? { id: match[1], wheel: match[2] as SetupWheel } : { id: key, wheel: null };
}

export function isPerRunKey(key: string): boolean {
  return PER_RUN.has(splitSetupKey(key).id);
}

/**
 * Recorded but not in the game's garage: the planned pit stops and each stop's fuel (driver, 2026-12-02: "the stop fuel
 * i cannot see them in the game, even the planned pit stop"). Never a builder value nor a difference between setups;
 * the sheet shows them only with "All settings".
 */
const NOT_IN_GARAGE = new Set<string>(['VM_NUM_PITSTOPS', 'VM_PITSTOP_1', 'VM_PITSTOP_2', 'VM_PITSTOP_3']);

export function isNotInGarageKey(key: string): boolean {
  return NOT_IN_GARAGE.has(splitSetupKey(key).id);
}

/** Sentence case: "DIVE PLANE" and "Wheel Range (Lock)" read "Dive plane" and "Wheel range (lock)". */
export function sentenceCase(text: string): string {
  const lower = text.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * The side a caption keeps: a whole-car key that names its side (`VM_LEFT_`, `VM_RIGHT_`, `VM_FRONT_`, `VM_REAR_`)
 * belongs to a pair the game can caption alike ("DIVE PLANE" on both fender flares). The wings have none: the front
 * wing's caption ("SPLITTER") names its end.
 */
function captionSide(id: string): string | null {
  if (id === 'VM_FRONT_WING' || id === 'VM_REAR_WING') return null;
  const match = /^VM_(LEFT|RIGHT|FRONT|REAR)_/.exec(id);
  return match ? sentenceCase(match[1]) : null;
}

/** A setting's name from the game's caption, in our case and with its side: "Left dive plane", "Splitter". */
export function captionName(id: string, caption: string): string {
  const side = captionSide(id);
  return side ? `${side} ${caption.toLowerCase()}` : sentenceCase(caption);
}

/** A setting's group, name and order (by its key without the wheel); an unknown one is in "Other", after the rest. */
export function setupSettingInfo(id: string): KnownSetting {
  const known = KNOWN.get(id);
  if (known) return known;
  const words = id.replace(/^[VW]M_/, '').replace(/_/g, ' ').trim();
  return { groupId: 'other', name: sentenceCase(words || id), order: KNOWN.size };
}
