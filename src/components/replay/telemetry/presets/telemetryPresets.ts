import { TELEMETRY_COLORS, WHEEL_CORNER_COLORS } from '../../../../utils/themeColors.js';

export type TelemetryChannelId =
  | 'speed'
  | 'delta'
  | 'throttle'
  | 'brake'
  | 'gear'
  | 'steer'
  | 'steer-force'
  | 'rpm'
  | 'brake-temps'
  | 'ride-height'
  | 'wheel-speeds'
  | 'wheel-slip'
  | 'tire-pressures'
  | 'tire-wear'
  | 'tire-temps'
  | 'lateral-offset'
  | 'accel-lat'
  | 'accel-lon'
  | 'accel-total'
  | 'slip-angle'
  | 'under-over-steer'
  | 'yaw-rate'
  | 'fuel'
  | 'virtual-energy'
  | 'soc'
  | 'regen-rate';

export interface TelemetryChannelInfo {
  id: TelemetryChannelId;
  name: string;
  shortName: string;
  unit: string;
  category: 'speed' | 'delta' | 'inputs' | 'engine' | 'dynamics' | 'forces' | 'wheels' | 'energy';
  isComputed: boolean;
  description: string;
  badgeColor: string;
  lineColor: string;
}

export interface TelemetryPreset {
  id: string;
  name: string;
  isBuiltIn?: boolean;
  channels: TelemetryChannelId[];
}

export const AVAILABLE_TELEMETRY_CHANNELS: TelemetryChannelInfo[] = [
  {
    id: 'speed',
    name: 'Vehicle Speed',
    shortName: 'SPEED',
    unit: 'km/h',
    category: 'speed',
    isComputed: false,
    description: 'Vehicle GPS speed with baseline comparison trace',
    badgeColor: 'text-lmu-info bg-lmu-info-strong/20',
    lineColor: TELEMETRY_COLORS.primary,
  },
  {
    id: 'delta',
    name: 'Delta Time',
    shortName: 'DELTA',
    unit: 's',
    category: 'delta',
    isComputed: false,
    description: 'Running time gain / loss relative to reference baseline lap',
    badgeColor: 'text-lmu-warn bg-lmu-warn-strong/20',
    lineColor: TELEMETRY_COLORS.baseline,
  },
  {
    id: 'throttle',
    name: 'Throttle Input',
    shortName: 'THROTTLE',
    unit: '%',
    category: 'inputs',
    isComputed: false,
    description: 'Driver throttle pedal position and traction control events',
    badgeColor: 'text-lmu-gain bg-lmu-gain-strong/20',
    lineColor: TELEMETRY_COLORS.throttle,
  },
  {
    id: 'brake',
    name: 'Brake Input',
    shortName: 'BRAKE',
    unit: '%',
    category: 'inputs',
    isComputed: false,
    description: 'Driver brake pedal pressure, ABS activation, and wheel lockup',
    badgeColor: 'text-lmu-loss bg-lmu-loss-strong/20',
    lineColor: TELEMETRY_COLORS.brake,
  },
  {
    id: 'gear',
    name: 'Transmission Gear',
    shortName: 'GEAR',
    unit: 'N/1-7',
    category: 'engine',
    isComputed: false,
    description: 'Selected forward gear step trace and shift points',
    badgeColor: 'text-lmu-warn bg-lmu-warn-strong/20',
    lineColor: TELEMETRY_COLORS.gear,
  },
  {
    id: 'steer',
    name: 'Steering Input',
    shortName: 'STEER',
    unit: '%',
    category: 'inputs',
    isComputed: false,
    description: 'Signed steering input percentage with center zero reference line',
    badgeColor: 'text-lmu-steer bg-lmu-steer-strong/20',
    lineColor: TELEMETRY_COLORS.steer,
  },
  {
    id: 'steer-force',
    name: 'Steering Force',
    shortName: 'STEER FORCE',
    unit: '% FFB',
    category: 'inputs',
    isComputed: true,
    description: "The driver's steering force from the force feedback, positive pushing left. Two laps compare only at the "
      + 'same in-game FFB strength, which the recording does not hold. Amber bands: light hands, the force changes while the wheel '
      + "stays still. Red bands: passive counter-steer, the hands push against the wheel's angle. Measured on laps with DuckDB "
      + 'telemetry; replay laps of a car fitted on your own laps show an estimate (≈) from lateral g and balance, without '
      + 'light-hands bands',
    badgeColor: 'text-lmu-steer-force bg-lmu-steer-force-strong/20',
    lineColor: TELEMETRY_COLORS.steerForce,
  },
  {
    id: 'rpm',
    name: 'Engine RPM',
    shortName: 'RPM',
    unit: 'rpm',
    category: 'engine',
    isComputed: false,
    description: 'Internal combustion engine revs decoded from binary replay stream',
    badgeColor: 'text-lmu-rpm-soft bg-lmu-rpm-strong/20',
    lineColor: TELEMETRY_COLORS.rpm,
  },
  {
    id: 'brake-temps',
    name: 'Brake Rotor Temps (4-Corner)',
    shortName: 'BRAKE TEMP',
    unit: '°C',
    category: 'wheels',
    isComputed: false,
    description: 'Carbon / steel brake disc temperatures across all 4 corners',
    badgeColor: 'text-lmu-brake-temp bg-lmu-brake-temp-strong/20',
    lineColor: TELEMETRY_COLORS.brakeTemp,
  },
  {
    id: 'ride-height',
    name: 'Ride Height (4-Corner)',
    shortName: 'RIDE HEIGHT',
    unit: 'mm',
    category: 'wheels',
    isComputed: false,
    description: 'Measured ride height in millimetres across all 4 corners',
    badgeColor: 'text-lmu-gain bg-lmu-gain-strong/20',
    lineColor: TELEMETRY_COLORS.gain,
  },
  {
    id: 'wheel-speeds',
    name: 'Wheel Speeds (4-Corner)',
    shortName: 'WHEEL SPD',
    unit: 'km/h',
    category: 'wheels',
    isComputed: false,
    description: 'Individual 4-wheel rotation linear velocity (FL, FR, RL, RR)',
    badgeColor: 'text-lmu-wheel-speed bg-lmu-wheel-speed-strong/20',
    lineColor: WHEEL_CORNER_COLORS.fl,
  },
  {
    id: 'wheel-slip',
    name: 'Wheel Slip (4-Corner)',
    shortName: 'WHEEL SLIP',
    unit: '%',
    category: 'wheels',
    isComputed: false,
    description: 'Measured longitudinal slip per wheel with lockups and wheelspin (laps recorded live by the app)',
    badgeColor: 'text-lmu-loss bg-lmu-loss-strong/20',
    lineColor: WHEEL_CORNER_COLORS.fl,
  },
  {
    id: 'tire-pressures',
    name: 'Tire Pressures (4-Corner)',
    shortName: 'PRESSURES',
    unit: 'kPa',
    category: 'wheels',
    isComputed: false,
    description: 'Dynamic tire air inflation pressures across all 4 wheels',
    badgeColor: 'text-lmu-info bg-lmu-info-strong/20',
    lineColor: TELEMETRY_COLORS.primary,
  },
  {
    id: 'tire-wear',
    name: 'Tire Wear (4-Corner)',
    shortName: 'TIRE WEAR',
    unit: '%',
    category: 'wheels',
    isComputed: false,
    description: 'Corner tire tread condition and remaining life (100% = new)',
    badgeColor: 'text-lmu-warn bg-lmu-warn-strong/20',
    lineColor: TELEMETRY_COLORS.baseline,
  },
  {
    id: 'tire-temps',
    name: 'Tire Temps (4-Corner)',
    shortName: 'TIRE TEMP',
    unit: '°C',
    category: 'wheels',
    isComputed: false,
    description: 'Tire carcass and inner rubber bulk temperatures across all 4 wheels',
    badgeColor: 'text-lmu-loss bg-lmu-loss-strong/20',
    lineColor: TELEMETRY_COLORS.tireScrub,
  },
  {
    id: 'lateral-offset',
    name: 'Lateral Track Offset',
    shortName: 'LAT OFFSET',
    unit: 'm',
    category: 'dynamics',
    isComputed: false,
    description: 'Lateral displacement from reference racing line / track centerline',
    badgeColor: 'text-lmu-lateral-offset bg-lmu-lateral-offset-strong/20',
    lineColor: TELEMETRY_COLORS.lateralOffset,
  },
  {
    id: 'accel-lat',
    name: 'Lateral Acceleration (G)',
    shortName: 'LAT G',
    unit: 'G',
    category: 'forces',
    isComputed: true,
    description: 'Computed cornering centripetal load with center zero line (+Right / -Left)',
    badgeColor: 'text-lmu-info bg-lmu-info-strong/20',
    lineColor: TELEMETRY_COLORS.primary,
  },
  {
    id: 'accel-lon',
    name: 'Longitudinal Acceleration (G)',
    shortName: 'LON G',
    unit: 'G',
    category: 'forces',
    isComputed: true,
    description: 'Computed acceleration and braking deceleration rate (-Braking / +Power)',
    badgeColor: 'text-lmu-warn bg-lmu-warn-strong/20',
    lineColor: TELEMETRY_COLORS.baseline,
  },
  {
    id: 'accel-total',
    name: 'Combined Acceleration (G)',
    shortName: 'TOTAL G',
    unit: 'G',
    category: 'forces',
    isComputed: true,
    description: 'Resultant friction circle acceleration vector magnitude (grip utilization)',
    badgeColor: 'text-lmu-loss bg-lmu-loss-strong/20',
    lineColor: TELEMETRY_COLORS.tireScrub,
  },
  {
    id: 'slip-angle',
    name: 'Body Slip Angle (Beta)',
    shortName: 'SLIP ANG',
    unit: '°',
    category: 'dynamics',
    isComputed: true,
    description: 'Computed vehicle attitude angle relative to path velocity vector',
    badgeColor: 'text-lmu-slip-angle bg-lmu-slip-angle-strong/20',
    lineColor: TELEMETRY_COLORS.slipAngle,
  },
  {
    id: 'under-over-steer',
    name: 'Handling Dynamic Balance',
    shortName: 'BALANCE',
    unit: '°',
    category: 'dynamics',
    isComputed: true,
    description: 'Dynamic steering angle deviation: +Understeer (push) / -Oversteer (loose)',
    badgeColor: 'text-lmu-balance-soft bg-lmu-balance-strong/20',
    lineColor: TELEMETRY_COLORS.understeer,
  },
  {
    id: 'yaw-rate',
    name: 'Yaw Angular Rate',
    shortName: 'YAW RATE',
    unit: '°/s',
    category: 'dynamics',
    isComputed: true,
    description: 'Computed vehicle rotation rate showing corner entry agility and rotation',
    badgeColor: 'text-lmu-yaw-rate bg-lmu-yaw-rate-strong/20',
    lineColor: TELEMETRY_COLORS.yawRate,
  },
  {
    id: 'fuel',
    name: 'Fuel Level',
    shortName: 'FUEL',
    unit: 'L',
    category: 'energy',
    isComputed: false,
    description: 'Onboard fuel quantity remaining in tank (L)',
    badgeColor: 'text-lmu-gain bg-lmu-gain-strong/20',
    lineColor: TELEMETRY_COLORS.throttle,
  },
  {
    id: 'virtual-energy',
    name: 'Virtual Energy',
    shortName: 'V-ENERGY',
    unit: '%',
    category: 'energy',
    isComputed: false,
    description: 'WEC Hypercar stint virtual energy allocation remaining (%)',
    badgeColor: 'text-lmu-energy bg-lmu-energy-strong/20',
    lineColor: WHEEL_CORNER_COLORS.fl,
  },
  {
    id: 'soc',
    name: 'Battery State of Charge',
    shortName: 'SOC',
    unit: '%',
    category: 'energy',
    isComputed: false,
    description: 'Hybrid powertrain battery state of charge (%)',
    badgeColor: 'text-lmu-warn bg-lmu-warn-strong/20',
    lineColor: TELEMETRY_COLORS.baseline,
  },
  {
    id: 'regen-rate',
    name: 'Regen Recovery Rate',
    shortName: 'REGEN',
    unit: 'kW',
    category: 'energy',
    isComputed: false,
    description: 'Hybrid kinetic regenerative braking energy recovery (kW)',
    badgeColor: 'text-lmu-regen-rate bg-lmu-regen-rate-strong/20',
    lineColor: TELEMETRY_COLORS.rpm,
  },
];

export const DEFAULT_TELEMETRY_PRESETS: TelemetryPreset[] = [
  {
    id: 'default',
    name: 'Standard Telemetry',
    isBuiltIn: true,
    channels: ['speed', 'delta', 'throttle', 'brake', 'steer', 'gear'],
  },
  {
    id: 'powertrain',
    name: 'Powertrain & Inputs',
    isBuiltIn: true,
    channels: ['speed', 'delta', 'throttle', 'brake', 'gear', 'rpm', 'steer'],
  },
  {
    id: 'wheels-suspension',
    name: 'Wheels & Tires',
    isBuiltIn: true,
    channels: ['speed', 'delta', 'ride-height', 'wheel-speeds', 'wheel-slip', 'tire-pressures', 'tire-wear', 'tire-temps', 'brake-temps'],
  },
  {
    id: 'g-forces',
    name: 'G-Forces & Dynamics',
    isBuiltIn: true,
    channels: ['speed', 'delta', 'accel-lat', 'accel-lon', 'accel-total', 'steer'],
  },
  {
    id: 'handling',
    name: 'Handling & Line',
    isBuiltIn: true,
    channels: ['speed', 'delta', 'steer', 'steer-force', 'lateral-offset', 'accel-lat', 'under-over-steer', 'slip-angle', 'throttle', 'brake'],
  },
  {
    id: 'energy-fuel',
    name: 'Energy & Fuel',
    isBuiltIn: true,
    channels: ['speed', 'delta', 'fuel', 'virtual-energy', 'soc', 'regen-rate', 'throttle', 'brake'],
  },
  {
    id: 'all-channels',
    name: 'All Telemetry Channels',
    isBuiltIn: true,
    channels: [
      'speed',
      'delta',
      'throttle',
      'brake',
      'gear',
      'steer',
      'steer-force',
      'rpm',
      'brake-temps',
      'ride-height',
      'wheel-speeds',
      'wheel-slip',
      'tire-pressures',
      'tire-wear',
      'tire-temps',
      'lateral-offset',
      'accel-lat',
      'accel-lon',
      'accel-total',
      'slip-angle',
      'under-over-steer',
      'yaw-rate',
      'fuel',
      'virtual-energy',
      'soc',
      'regen-rate',
    ],
  },
];

const PRESETS_STORAGE_KEY = 'lmu_telemetry_presets_v10';
const ACTIVE_PRESET_STORAGE_KEY = 'lmu_telemetry_active_preset_v10';
const LEGACY_PRESETS_STORAGE_KEY = 'lmu_telemetry_presets_v9';
const LEGACY_ACTIVE_PRESET_STORAGE_KEY = 'lmu_telemetry_active_preset_v9';

export function loadTelemetryPresets(): TelemetryPreset[] {
  try {
    let raw = typeof window !== 'undefined' ? localStorage.getItem(PRESETS_STORAGE_KEY) : null;
    let isMigrating = false;

    if (!raw && typeof window !== 'undefined') {
      raw = localStorage.getItem(LEGACY_PRESETS_STORAGE_KEY);
      if (raw) isMigrating = true;
    }

    if (!raw) return DEFAULT_TELEMETRY_PRESETS;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_TELEMETRY_PRESETS;
    const presets = (parsed as unknown[]).filter((value): value is Record<string, unknown> =>
      value !== null && typeof value === 'object' && !Array.isArray(value));

    // When migrating, include newly added default presets while preserving custom presets
    const customPresets = isMigrating
      ? presets.filter(p => !p.isBuiltIn)
      : [];
    
    // Ensure all presets have valid channels and non-empty name (and filter legacy driver-inputs)
    const baseList = isMigrating ? [...DEFAULT_TELEMETRY_PRESETS, ...customPresets] : presets;
    const validated: TelemetryPreset[] = (baseList as Record<string, unknown>[])
      .filter((p) => p.id !== 'driver-inputs')
      .map((p, idx) => {
      const defaultChannels: TelemetryChannelId[] = ['speed', 'delta', 'throttle', 'brake', 'steer', 'gear'];
      const fallbackSingle: TelemetryChannelId[] = ['speed'];
      const validChannels: TelemetryChannelId[] = Array.isArray(p.channels)
        ? (p.channels.filter((c: unknown): c is TelemetryChannelId =>
            typeof c === 'string' && AVAILABLE_TELEMETRY_CHANNELS.some(info => info.id === c)
          ))
        : defaultChannels;
      
      return {
        id: typeof p.id === 'string' && p.id.trim() ? p.id : `preset-${idx}`,
        name: typeof p.name === 'string' && p.name.trim() ? p.name : `Preset ${idx + 1}`,
        isBuiltIn: Boolean(p.isBuiltIn),
        channels: validChannels.length > 0 ? validChannels : fallbackSingle,
      };
    });

    const result = validated.length > 0 ? validated : DEFAULT_TELEMETRY_PRESETS;
    if (isMigrating) {
      saveTelemetryPresets(result);
    }
    return result;
  } catch {
    return DEFAULT_TELEMETRY_PRESETS;
  }
}

export function saveTelemetryPresets(presets: TelemetryPreset[]): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
    }
  } catch {
    // Ignore storage write errors in restricted environments
  }
}

export function loadActivePresetId(availablePresets: TelemetryPreset[]): string {
  try {
    if (typeof window !== 'undefined') {
      let saved = localStorage.getItem(ACTIVE_PRESET_STORAGE_KEY);
      if (!saved) {
        saved = localStorage.getItem(LEGACY_ACTIVE_PRESET_STORAGE_KEY);
      }
      if (saved && availablePresets.some(p => p.id === saved)) {
        return saved;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return availablePresets[0]?.id ?? 'default';
}

export function saveActivePresetId(id: string): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(ACTIVE_PRESET_STORAGE_KEY, id);
    }
  } catch {
    // Ignore storage errors
  }
}

export function resetTelemetryPresetsToDefault(): TelemetryPreset[] {
  saveTelemetryPresets(DEFAULT_TELEMETRY_PRESETS);
  saveActivePresetId(DEFAULT_TELEMETRY_PRESETS[0].id);
  return DEFAULT_TELEMETRY_PRESETS;
}
