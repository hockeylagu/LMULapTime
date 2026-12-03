import type { SetupWheel } from '../../shared/types/cars/carSetup.js';

/**
 * The setting lines of a game setup file (docs/SVM_FORMAT.md) by section and name, each to the native telemetry
 * `CarSetup` key of the same setting (docs/TELEMETRY_FORMAT.md, CarSetup). Only pairs backed by data are here: the
 * file's index and label equal a stored position and label of that key for that car, or both sides read the
 * not-available form; or a line the game's setup files never write whose name matches the key's setting, for the car setup
 * definitions of the package (`definitionSettingKey`): the axle compounds and the seventh to ninth gears. A line not here
 * has no telemetry counterpart seen; the reader skips it, and a definition setting naming it is not in the builder.
 */

/** Whole-car lines per section. */
const WHOLE_CAR: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  GENERAL: {
    CGHeightSetting: 'VM_WEIGHT_VERTICAL', CGRightSetting: 'VM_WEIGHT_LATERAL', CGRearSetting: 'VM_WEIGHT_DISTRIB',
    WedgeSetting: 'VM_WEIGHT_WEDGE', FuelSetting: 'VM_FUEL_LEVEL', FuelCapacitySetting: 'VM_FUEL_CAPACITY',
    VirtualEnergySetting: 'VM_VIRTUAL_ENERGY', NumPitstopsSetting: 'VM_NUM_PITSTOPS',
    Pitstop1Setting: 'VM_PITSTOP_1', Pitstop2Setting: 'VM_PITSTOP_2', Pitstop3Setting: 'VM_PITSTOP_3',
    FrontTireCompoundSetting: 'VM_FRONT_TIRE_COMPOUND', RearTireCompoundSetting: 'VM_REAR_TIRE_COMPOUND',
  },
  LEFTFENDER: { FenderFlareSetting: 'VM_LEFT_FENDER_FLARE' },
  RIGHTFENDER: { FenderFlareSetting: 'VM_RIGHT_FENDER_FLARE' },
  FRONTWING: { FWSetting: 'VM_FRONT_WING' },
  REARWING: { RWSetting: 'VM_REAR_WING' },
  BODYAERO: {
    WaterRadiatorSetting: 'VM_WATER_RADIATOR', OilRadiatorSetting: 'VM_OIL_RADIATOR',
    BrakeDuctSetting: 'VM_BRAKE_DUCTS', BrakeDuctRearSetting: 'VM_BRAKE_DUCTS_REAR',
  },
  SUSPENSION: {
    FrontWheelTrackSetting: 'VM_FRONT_WHEEL_TRACK', RearWheelTrackSetting: 'VM_REAR_WHEEL_TRACK',
    FrontAntiSwaySetting: 'VM_FRONT_ANTISWAY', RearAntiSwaySetting: 'VM_REAR_ANTISWAY',
    FrontToeInSetting: 'VM_FRONT_TOEIN', FrontToeOffsetSetting: 'VM_FRONT_TOEOFFSET',
    RearToeInSetting: 'VM_REAR_TOEIN', RearToeOffsetSetting: 'VM_REAR_TOEOFFSET',
    LeftCasterSetting: 'VM_LEFT_CASTER', RightCasterSetting: 'VM_RIGHT_CASTER',
    LeftTrackBarSetting: 'VM_LEFT_TRACK_BAR', RightTrackBarSetting: 'VM_RIGHT_TRACK_BAR',
    ...thirdSpring('Front', 'FRONT'), ...thirdSpring('Rear', 'REAR'),
    ...Object.fromEntries(Array.from({ length: 12 }, (_, n) => {
      const two = String(n).padStart(2, '0');
      return [`ChassisAdj${two}Setting`, `VM_CHASSIS_ADJ_${two}`];
    })),
  },
  CONTROLS: {
    SteerLockSetting: 'VM_STEER_LOCK', RearBrakeSetting: 'VM_BRAKE_BALANCE', BrakeMigrationSetting: 'VM_BRAKE_MIGRATION',
    BrakePressureSetting: 'VM_BRAKE_PRESSURE', HandfrontbrakePressSetting: 'VM_HANDFRONTBRAKE_PRESSURE',
    HandbrakePressSetting: 'VM_HANDBRAKE_PRESSURE', TCSetting: 'VM_TRACTION_CONTROL', ABSSetting: 'VM_ANTILOCK_BRAKES',
    TractionControlMapSetting: 'VM_TRACTIONCONTROLMAP', TCPowerCutMapSetting: 'VM_TRACTIONCONTROLPOWERCUTMAP',
    TCSlipAngleMapSetting: 'VM_TRACTIONCONTROLSLIPANGLEMAP', AntilockBrakeSystemMapSetting: 'VM_ANTILOCKBRAKESYSTEMMAP',
  },
  ENGINE: {
    RevLimitSetting: 'VM_REV_LIMITER', EngineBoostSetting: 'VM_ENGINE_BOOST', RegenerationMapSetting: 'VM_REGEN_LEVEL',
    ElectricMotorMapSetting: 'VM_ELECTRIC_MOTOR_MAP', EngineMixtureSetting: 'VM_ENGINE_MIXTURE',
    EngineBrakingMapSetting: 'VM_ENGINE_BRAKEMAP',
  },
  DRIVELINE: {
    FinalDriveSetting: 'VM_GEAR_FINAL', ReverseSetting: 'VM_GEAR_REVERSE',
    ...Object.fromEntries(Array.from({ length: 9 }, (_, n) => [`Gear${n + 1}Setting`, `VM_GEAR_${n + 1}`])),
    RatioSetSetting: 'VM_RATIO_SET', DiffPumpSetting: 'VM_DIFF_PUMP', DiffPowerSetting: 'VM_DIFF_POWER',
    DiffCoastSetting: 'VM_DIFF_COAST', DiffPreloadSetting: 'VM_DIFF_PRELOAD', FrontDiffPumpSetting: 'VM_FRONT_DIFF_PUMP',
    FrontDiffPowerSetting: 'VM_FRONT_DIFF_POWER', FrontDiffCoastSetting: 'VM_FRONT_DIFF_COAST',
    FrontDiffPreloadSetting: 'VM_FRONT_DIFF_PRELOAD', RearSplitSetting: 'VM_TORQUE_SPLIT',
    GearAutoUpShiftSetting: 'VM_GEAR_AUTOUPSHIFT', GearAutoDownShiftSetting: 'VM_GEAR_AUTODOWNSHIFT',
  },
};

function thirdSpring(side: 'Front' | 'Rear', end: 'FRONT' | 'REAR'): Record<string, string> {
  return {
    [`${side}3rdPackerSetting`]: `VM_${end}_3RD_PACKERS`, [`${side}3rdSpringSetting`]: `VM_${end}_3RD_SPRING`,
    [`${side}3rdTenderSpringSetting`]: `VM_${end}_3RD_TENDERSPRING`, [`${side}3rdTenderTravelSetting`]: `VM_${end}_3RD_TENDERSPRINGTRAVEL`,
    [`${side}3rdSlowBumpSetting`]: `VM_${end}_3RD_SLOWBUMP`, [`${side}3rdFastBumpSetting`]: `VM_${end}_3RD_FASTBUMP`,
    [`${side}3rdSlowReboundSetting`]: `VM_${end}_3RD_SLOWREBOUND`, [`${side}3rdFastReboundSetting`]: `VM_${end}_3RD_FASTREBOUND`,
  };
}

/** The wheel sections and their wheel. */
const WHEEL_SECTIONS: Readonly<Record<string, SetupWheel>> = { FRONTLEFT: 'FL', FRONTRIGHT: 'FR', REARLEFT: 'RL', REARRIGHT: 'RR' };

/** A wheel section's lines, each to its per-wheel key without the wheel. */
const PER_WHEEL: Readonly<Record<string, string>> = {
  CamberSetting: 'WM_CAMBER', PressureSetting: 'WM_PRESSURE', PackerSetting: 'WM_PACKERS', SpringSetting: 'WM_SPRING',
  TenderSpringSetting: 'WM_TENDERSPRING', TenderTravelSetting: 'WM_TENDERSPRINGTRAVEL', SpringRubberSetting: 'WM_SRUBBER',
  RideHeightSetting: 'WM_RIDEHEIGHT', SlowBumpSetting: 'WM_SLOWBUMP', FastBumpSetting: 'WM_FASTBUMP',
  SlowReboundSetting: 'WM_SLOWREBOUND', FastReboundSetting: 'WM_FASTREBOUND', BrakeDiscSetting: 'WM_BRAKEDISC',
  BrakePadSetting: 'WM_BRAKEPAD', CompoundSetting: 'WM_COMPOUND',
};

const own = <T>(table: Readonly<Record<string, T>>, name: string): T | undefined =>
  (Object.hasOwn(table, name) ? table[name] : undefined);

/** The telemetry key of a setting line (`[FRONTLEFT] CamberSetting` → `WM_CAMBER-W_FL`); null for a line with none. */
export function svmSettingKey(section: string, name: string): string | null {
  const wheel = own(WHEEL_SECTIONS, section);
  if (wheel) {
    const id = own(PER_WHEEL, name);
    return id ? `${id}-W_${wheel}` : null;
  }
  const lines = own(WHOLE_CAR, section);
  return (lines && own(lines, name)) ?? null;
}

/** A setting of a car setup definition (docs/PACKAGE_FORMAT.md, Car setups) as its setup file line names it: the physics file's `Fender` is `FenderFlare`. */
const DEFINITION_LINES: Readonly<Record<string, string>> = { Fender: 'FenderFlare' };

/**
 * The telemetry key of a car setup definition's setting: its setup file line `<name>Setting` in its section
 * (`svmSettingKey`), the name matched whatever its case when the exact line is not known (the physics files write
 * `HandFrontBrakePress` and `HandfrontBrakePress` for the line `HandfrontbrakePressSetting`); null for a setting with none.
 */
export function definitionSettingKey(section: string, name: string): string | null {
  const line = `${own(DEFINITION_LINES, name) ?? name}Setting`;
  const exact = svmSettingKey(section, line);
  if (exact) return exact;
  const lower = line.toLowerCase();
  const lines = own(WHEEL_SECTIONS, section) ? PER_WHEEL : own(WHOLE_CAR, section) ?? {};
  const match = Object.keys(lines).find(candidate => candidate.toLowerCase() === lower);
  return match ? svmSettingKey(section, match) : null;
}
