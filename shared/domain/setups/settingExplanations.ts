/**
 * What each setup setting is and what it tends to do, shown on the setting's name in the setup sheet and the builder
 * (docs/plans/proposed/CARS_SECTION.md, open work 1). Fixed, reviewed wording that ships with the app: no runtime AI
 * (AGENTS.md §3C). The evidence is docs/analysis/SETUP_EFFECTS.md: an effect is here only when §10 marks it True or
 * True in LMU (or §11 confirms it, as brake balance rearward); disputed or unverified effects are left out, and a
 * setting with nothing established beyond what it is has `what` alone.
 *
 * Directions are physical ("Stiffer", "More to the rear"), never a label's number: several cars count down as a setting
 * stiffens (damper labels B41 to B1, diff ramp angles). The wording says "tends to" and makes no lap-time claim.
 */

/** One direction of a setting: its physical name and what it tends to do, by corner phase with its cost. */
export interface SettingDirection {
  label: string;
  text: string;
}

export interface SettingExplanation {
  /** One plain sentence: what the setting is. */
  what: string;
  /** Turning it one way ("Stiffer", "More wing") and the other ("Softer", "Less wing"); absent when nothing is established. */
  more?: SettingDirection;
  less?: SettingDirection;
  /** Related settings by id (a per-wheel setting without its wheel). */
  worksWith?: readonly string[];
}

const COMPOUND_MORE: SettingDirection = { label: 'Softer', text: 'Tends to give more grip and a shorter life.' };
const COMPOUND_LESS: SettingDirection = { label: 'Harder', text: 'Tends to give less grip and a longer life.' };

const LONGER: SettingDirection = { label: 'Longer', text: 'More top speed, less acceleration.' };
const SHORTER: SettingDirection = { label: 'Shorter', text: 'More acceleration, less top speed.' };

const ducts = (end: 'front' | 'rear', other: string): SettingExplanation => ({
  what: `Cooling air to the ${end} brakes, and through them to the ${end} tyres.`,
  more: { label: 'More open', text: 'Tends to cool the brakes and tyres; more drag.' },
  less: { label: 'More closed', text: 'Tends to heat the brakes and tyres; less drag.' },
  worksWith: [other, 'WM_PRESSURE'],
});

const thirdSpring = (end: 'FRONT' | 'REAR'): SettingExplanation => (end === 'FRONT'
  ? {
    what: 'A spring linking both front wheels: it resists the nose sinking under braking and at speed, not roll.',
    more: { label: 'Stiffer', text: 'Tends to hold the front ride height under braking and at speed, without stiffening the car in roll.' },
    less: { label: 'Softer', text: 'Tends to let the front sink more under braking and at speed; with a low front it can bottom.' },
    worksWith: ['WM_RIDEHEIGHT', 'VM_FRONT_3RD_PACKERS'],
  }
  : {
    what: 'A spring linking both rear wheels: it resists the rear sinking at speed, not roll.',
    more: { label: 'Stiffer', text: 'Tends to hold the rear ride height at speed, without stiffening the car in roll.' },
    less: { label: 'Softer', text: 'Tends to let the rear sink more at speed; with a low rear it can bottom.' },
    worksWith: ['WM_RIDEHEIGHT', 'VM_REAR_3RD_PACKERS'],
  });

/** The third spring's four dampers: what they are; their effects are not established (SETUP_EFFECTS §10). */
const THIRD_DAMPER_MOTION = {
  SLOWBUMP: 'compresses in slow motions', FASTBUMP: 'compresses fast',
  SLOWREBOUND: 'extends in slow motions', FASTREBOUND: 'extends fast',
} as const;
const thirdDampers = (end: 'FRONT' | 'REAR'): Array<[string, SettingExplanation]> => {
  const side = end.toLowerCase();
  return Object.entries(THIRD_DAMPER_MOTION).map(([kind, motion]) => [`VM_${end}_3RD_${kind}`, {
    what: `Damping of the ${side} third spring as it ${motion}; it acts only when both ${side} wheels move together.`,
    worksWith: [`VM_${end}_3RD_SPRING`],
  }]);
};

const gears = (to: number): Array<[string, SettingExplanation]> => Array.from({ length: to }, (_, index) => [`VM_GEAR_${index + 1}`, {
  what: `Gear ${index + 1}'s ratio.`,
  more: { label: 'Longer', text: 'More speed in this gear, less acceleration.' },
  less: { label: 'Shorter', text: 'More acceleration in this gear, less speed.' },
  worksWith: ['VM_GEAR_FINAL'],
}]);

const stopFuel = (to: number): Array<[string, SettingExplanation]> =>
  Array.from({ length: to }, (_, index) => [`VM_PITSTOP_${index + 1}`, { what: `The fuel added at planned stop ${index + 1}.` }]);

/** Every setting adjustable on some car (a per-wheel setting once, without its wheel), in garage order. */
const EXPLANATIONS = new Map<string, SettingExplanation>([
  // Tyres
  ['WM_COMPOUND', {
    what: 'The tyre on each wheel, from the compounds the car has at this track.',
    more: COMPOUND_MORE, less: COMPOUND_LESS, worksWith: ['WM_PRESSURE'],
  }],
  ['VM_FRONT_TIRE_COMPOUND', {
    what: 'The tyre on the front axle, from the compounds the car has at this track.',
    more: COMPOUND_MORE, less: COMPOUND_LESS, worksWith: ['VM_REAR_TIRE_COMPOUND', 'WM_PRESSURE'],
  }],
  ['VM_REAR_TIRE_COMPOUND', {
    what: 'The tyre on the rear axle, from the compounds the car has at this track.',
    more: COMPOUND_MORE, less: COMPOUND_LESS, worksWith: ['VM_FRONT_TIRE_COMPOUND', 'WM_PRESSURE'],
  }],
  ['WM_PRESSURE', {
    what: 'Cold tyre pressure; it rises as the tyre heats.',
    more: { label: 'More', text: 'Tends to give less grip and a cooler tyre.' },
    less: { label: 'Less', text: 'Tends to give more grip and a hotter tyre. The defaults start at the minimum.' },
    worksWith: ['WM_CAMBER', 'VM_BRAKE_DUCTS'],
  }],
  // Aerodynamics
  ['VM_FRONT_WING', { what: 'Front downforce: the splitter or front wing angle.', worksWith: ['VM_REAR_WING'] }],
  ['VM_REAR_WING', {
    what: 'The rear wing angle: rear downforce and drag, felt in fast corners far more than in slow ones.',
    more: { label: 'More wing', text: 'Tends to keep the rear stable in fast corners and under fast braking; more drag, less top speed.' },
    less: { label: 'Less wing', text: 'Tends to rotate more in fast corners and gain top speed; a lighter rear at speed.' },
    worksWith: ['WM_RIDEHEIGHT'],
  }],
  // Suspension
  ['WM_RIDEHEIGHT', {
    what: 'The car\'s height at each wheel, set without fuel; more at the rear than the front (rake) moves aero grip forward.',
    more: { label: 'More height', text: 'Tends to give more margin over bumps and kerbs, and less downforce.' },
    less: { label: 'Less height', text: 'Tends to give more downforce and less margin; too little and the car bottoms.' },
    worksWith: ['WM_PACKERS', 'VM_REAR_WING'],
  }],
  ['WM_CAMBER', {
    what: 'How far each tyre leans in at the top.',
    more: { label: 'More camber', text: 'Tends to add grip in corners; less in straight braking and on power, and a hotter inside edge.' },
    less: { label: 'Less camber', text: 'Tends to brake and put power down better on a flatter tyre; less grip in corners.' },
    worksWith: ['WM_PRESSURE'],
  }],
  ['VM_FRONT_TOEIN', {
    what: 'Which way the front wheels point, in or out, when the car runs straight.',
    more: { label: 'More toe-out', text: 'Tends to sharpen turn-in; costs a little straight-line speed and tyre heat.' },
    less: { label: 'Less toe-out', text: 'Tends to calm turn-in, with less tyre scrub.' },
    worksWith: ['VM_REAR_TOEIN'],
  }],
  ['VM_REAR_TOEIN', {
    what: 'Which way the rear wheels point, in or out, when the car runs straight.',
    more: { label: 'More toe-in', text: 'Tends to keep the rear stable on entry and exit; costs a little straight-line speed and tyre heat.' },
    less: { label: 'Less toe-in', text: 'Tends to free the rear to rotate, less stable.' },
    worksWith: ['VM_FRONT_TOEIN', 'VM_DIFF_COAST'],
  }],
  ['WM_SPRING', {
    what: 'The spring at each wheel: it carries the car and shares the cornering load between front and rear.',
    more: { label: 'Stiffer', text: 'Tends to make that end slide first mid-corner: the front toward understeer, the rear toward oversteer.' },
    less: { label: 'Softer', text: 'Tends to give that end more grip; a softer rear stays planted on power. The car sinks more at speed.' },
    worksWith: ['VM_FRONT_ANTISWAY', 'WM_SLOWBUMP'],
  }],
  ['WM_TENDERSPRING', {
    what: 'A soft helper spring that takes the first part of the travel before the main spring.',
    worksWith: ['WM_SPRING', 'WM_TENDERSPRINGTRAVEL'],
  }],
  ['WM_TENDERSPRINGTRAVEL', { what: 'How far the tender spring compresses before the main spring takes over.', worksWith: ['WM_TENDERSPRING'] }],
  ['WM_PACKERS', {
    what: 'Spacers that stop the suspension\'s travel near its end without raising the car; an end sitting on them goes stiff and loses grip.',
    worksWith: ['WM_RIDEHEIGHT', 'WM_SPRING'],
  }],
  ['VM_FRONT_ANTISWAY', {
    what: 'A bar between the two front wheels that resists roll only, so it moves the balance without changing the ride height.',
    more: { label: 'Stiffer', text: 'Tends to add understeer mid-corner; very stiff lifts the inside wheel over kerbs.' },
    less: { label: 'Softer', text: 'Tends to give the front more grip mid-corner; the car leans more.' },
    worksWith: ['VM_REAR_ANTISWAY', 'WM_SPRING'],
  }],
  ['VM_REAR_ANTISWAY', {
    what: 'A bar between the two rear wheels that resists roll only, so it moves the balance without changing the ride height.',
    more: { label: 'Stiffer', text: 'Tends to add rotation mid-corner and on power; very stiff lifts the inside wheel over kerbs.' },
    less: { label: 'Softer', text: 'Tends to keep the rear planted on power; less rotation mid-corner.' },
    worksWith: ['VM_FRONT_ANTISWAY', 'WM_SPRING'],
  }],
  ['VM_FRONT_3RD_SPRING', thirdSpring('FRONT')],
  ['VM_FRONT_3RD_PACKERS', { what: 'Spacers that limit the front third spring\'s travel.', worksWith: ['VM_FRONT_3RD_SPRING'] }],
  ['VM_REAR_3RD_SPRING', thirdSpring('REAR')],
  ['VM_REAR_3RD_PACKERS', { what: 'Spacers that limit the rear third spring\'s travel.', worksWith: ['VM_REAR_3RD_SPRING'] }],
  // Dampers
  ['WM_SLOWBUMP', {
    what: 'Damping as the suspension compresses in slow motions: braking, turning in, getting on power.',
    more: { label: 'Stiffer', text: 'At the front, tends to calm the entry toward understeer; at the rear, tends to add rotation on exit.' },
    less: { label: 'Softer', text: 'At the front, tends to free the entry; at the rear, tends to add traction on exit.' },
    worksWith: ['WM_SPRING', 'WM_SLOWREBOUND'],
  }],
  ['WM_FASTBUMP', {
    what: 'Damping as the suspension compresses fast: kerbs and bumps.',
    more: { label: 'Stiffer', text: 'Tends to stop slight bottoming; too stiff and the tyre skips over kerbs.' },
    less: { label: 'Softer', text: 'Tends to ride kerbs and bumps; too soft and the car wallows.' },
    worksWith: ['WM_FASTREBOUND'],
  }],
  ['WM_SLOWREBOUND', { what: 'Damping as the suspension extends in slow motions: braking, turning in, getting on power.', worksWith: ['WM_SLOWBUMP'] }],
  ['WM_FASTREBOUND', { what: 'Damping as the suspension extends fast, after kerbs and bumps.', worksWith: ['WM_FASTBUMP'] }],
  ...thirdDampers('FRONT'), ...thirdDampers('REAR'),
  // Brakes
  ['VM_BRAKE_BALANCE', {
    what: 'How the braking is shared between the front and rear wheels.',
    more: { label: 'More to the front', text: 'Tends to stay stable under braking, with understeer on entry; the fronts lock first.' },
    less: { label: 'More to the rear', text: 'Tends to rotate more on entry, with a nervous rear when trail braking; braking in a straight line stays fine.' },
    worksWith: ['VM_BRAKE_MIGRATION', 'VM_ANTILOCKBRAKESYSTEMMAP'],
  }],
  ['VM_BRAKE_MIGRATION', { what: 'Moves the brake balance forward as the pedal goes down, and back as it comes up.', worksWith: ['VM_BRAKE_BALANCE'] }],
  ['VM_BRAKE_PRESSURE', {
    what: 'The braking at full pedal; the pedal\'s travel stays the same.',
    more: { label: 'More', text: 'More braking at full pedal; the wheels lock more easily.' },
    less: { label: 'Less', text: 'Fewer lock-ups; longer braking at full pedal.' },
    worksWith: ['VM_ANTILOCKBRAKESYSTEMMAP', 'VM_BRAKE_BALANCE'],
  }],
  ['VM_BRAKE_DUCTS', ducts('front', 'VM_BRAKE_DUCTS_REAR')],
  ['VM_BRAKE_DUCTS_REAR', ducts('rear', 'VM_BRAKE_DUCTS')],
  // Drivetrain
  ['VM_DIFF_POWER', { what: 'How much the diff locks the driven wheels together on the throttle.', worksWith: ['VM_DIFF_PRELOAD', 'VM_TRACTIONCONTROLMAP'] }],
  ['VM_DIFF_COAST', {
    what: 'How much the diff locks the driven wheels together off the throttle: braking and lifting.',
    more: { label: 'More lock', text: 'Tends to stay stable under braking and on a lift; understeer on turn-in.' },
    less: { label: 'Less lock', text: 'Tends to rotate more on entry; a looser rear on a lift.' },
    worksWith: ['VM_DIFF_PRELOAD', 'VM_BRAKE_BALANCE'],
  }],
  ['VM_DIFF_PRELOAD', {
    what: 'A constant lock between the driven wheels, on and off the throttle.',
    more: { label: 'More', text: 'Tends to steady the entry; the car is harder to rotate.' },
    less: { label: 'Less', text: 'Tends to rotate more easily on entry.' },
    worksWith: ['VM_DIFF_COAST', 'VM_DIFF_POWER'],
  }],
  ['VM_FRONT_DIFF_POWER', { what: 'How much the front diff locks the front wheels together on the throttle.', worksWith: ['VM_FRONT_DIFF_PRELOAD'] }],
  ['VM_FRONT_DIFF_COAST', { what: 'How much the front diff locks the front wheels together off the throttle.', worksWith: ['VM_FRONT_DIFF_PRELOAD'] }],
  ['VM_FRONT_DIFF_PRELOAD', { what: 'A constant lock between the front wheels, on and off the throttle.', worksWith: ['VM_FRONT_DIFF_POWER', 'VM_FRONT_DIFF_COAST'] }],
  // Electronics
  ['VM_TRACTIONCONTROLMAP', {
    what: 'How much wheelspin traction control allows before it steps in.',
    more: { label: 'More help', text: 'Tends to cut wheelspin and steady the exit; less drive out of corners.' },
    less: { label: 'Less help', text: 'Tends to allow more wheelspin and a looser rear on exit.' },
    worksWith: ['VM_TRACTIONCONTROLPOWERCUTMAP', 'VM_TRACTIONCONTROLSLIPANGLEMAP'],
  }],
  ['VM_TRACTIONCONTROLPOWERCUTMAP', { what: 'How hard traction control cuts the power when it steps in.', worksWith: ['VM_TRACTIONCONTROLMAP'] }],
  ['VM_TRACTIONCONTROLSLIPANGLEMAP', { what: 'How much sideways slip traction control allows on the throttle.', worksWith: ['VM_TRACTIONCONTROLMAP'] }],
  ['VM_ANTILOCKBRAKESYSTEMMAP', {
    what: 'How much the ABS steps in to stop the wheels locking.',
    more: { label: 'More help', text: 'Tends to stop lock-ups and take rotation away under braking.' },
    less: { label: 'Less help', text: 'Tends to rotate more under braking, with more lock-ups.' },
    worksWith: ['VM_BRAKE_BALANCE', 'VM_BRAKE_PRESSURE'],
  }],
  ['VM_ELECTRIC_MOTOR_MAP', { what: 'How much power the electric motor adds, and so how fast it spends the battery.', worksWith: ['VM_REGEN_LEVEL'] }],
  ['VM_REGEN_LEVEL', {
    what: 'How hard the motor brakes to charge the battery; with a full battery it stops, which shifts the brake balance.',
    worksWith: ['VM_ELECTRIC_MOTOR_MAP', 'VM_BRAKE_BALANCE'],
  }],
  // Engine and cooling
  ['VM_ENGINE_MIXTURE', { what: 'An engine mode for the safety car or the race, not a fuel map.' }],
  ['VM_WATER_RADIATOR', { what: 'Cooling air through the water radiator, traded against drag.', worksWith: ['VM_OIL_RADIATOR'] }],
  ['VM_OIL_RADIATOR', { what: 'Cooling air through the oil radiator, traded against drag.', worksWith: ['VM_WATER_RADIATOR'] }],
  // Steering
  ['VM_STEER_LOCK', { what: 'How far the steering wheel turns from lock to lock; more rotation gives finer steering.' }],
  // Gearing
  ['VM_RATIO_SET', { what: 'The gear ratios as one set, picked for the track.', more: LONGER, less: SHORTER, worksWith: ['VM_GEAR_FINAL'] }],
  ['VM_GEAR_FINAL', { what: 'The last reduction to the wheels: it moves every gear together.', more: LONGER, less: SHORTER, worksWith: ['VM_RATIO_SET'] }],
  ...gears(7),
  // Fuel and energy: the load of the run, what it is only.
  ['VM_FUEL_LEVEL', { what: 'The fuel on board at the start of the run.' }],
  ['VM_VIRTUAL_ENERGY', { what: 'The virtual energy the car starts the run with.' }],
  ['VM_NUM_PITSTOPS', { what: 'The number of pit stops planned for the run.' }],
  ...stopFuel(3),
]);

/** A setting's explanation by its id (a per-wheel setting without its wheel); null for a setting without one. */
export function settingExplanation(id: string): SettingExplanation | null {
  return EXPLANATIONS.get(id) ?? null;
}
