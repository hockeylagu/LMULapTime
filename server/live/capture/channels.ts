import { LIVE_CAPTURE_NORMALIZATION_VERSION } from '../../../shared/types/liveCapture.js';

export interface LiveCaptureChannel {
  name: string;
  unit: string;
  sourceField: string;
  /** `raw`: a source value stored as the game reports it, with no ISO frame (its meaning is not yet validated). */
  frame: 'iso8855-vehicle' | 'iso8855-wheel' | 'raw';
  verified: boolean;
}

/**
 * Version 4: raw hybrid values for validating the live deployment advice. Stored as the game reports them (zero on a
 * car without a hybrid system); `verified` here only means the column is stored, not that the meaning is confirmed.
 */
const HYBRID_CHANNELS: readonly LiveCaptureChannel[] = [
  { name: 'battery_charge_fraction', unit: 'fraction', sourceField: 'batteryChargeFraction', frame: 'raw', verified: true },
  { name: 'soc_raw', unit: 'raw', sourceField: 'soc', frame: 'raw', verified: true },
  { name: 'motor_map', unit: 'index', sourceField: 'motorMap', frame: 'raw', verified: true },
  { name: 'motor_map_max', unit: 'index', sourceField: 'motorMapMax', frame: 'raw', verified: true },
  { name: 'electric_motor_state', unit: 'enum', sourceField: 'electricBoostMotorState', frame: 'raw', verified: true },
  { name: 'regen_raw', unit: 'raw', sourceField: 'regen', frame: 'raw', verified: true },
];

/**
 * Vehicle velocity and yaw rate, recorded up to version 4. Version 5 drops them: the replay measures the same values for
 * every car (2026-11-10 Le Mans race: r >= 0.9995 against the capture).
 */
const MOTION_CHANNELS: readonly LiveCaptureChannel[] = [
  { name: 'velocity_forward_mps', unit: 'm/s', sourceField: 'localVel.z', frame: 'iso8855-vehicle', verified: true },
  { name: 'velocity_left_mps', unit: 'm/s', sourceField: 'localVel.x', frame: 'iso8855-vehicle', verified: true },
  { name: 'yaw_rate_radps', unit: 'rad/s', sourceField: 'localRot.y', frame: 'iso8855-vehicle', verified: true },
];

/** Oldest normalization version still read: every older recording was rewritten offline to version 3 on 2026-10-21. */
const MIN_LIVE_CAPTURE_NORMALIZATION_VERSION = 3;

/** True for a normalization version this build reads (3 up to the current version). */
export function isSupportedLiveCaptureNormalizationVersion(normalizationVersion: number): boolean {
  return Number.isInteger(normalizationVersion) && normalizationVersion >= MIN_LIVE_CAPTURE_NORMALIZATION_VERSION
    && normalizationVersion <= LIVE_CAPTURE_NORMALIZATION_VERSION;
}

/** Per-recording catalog: each version lists exactly the channels its recordings hold. */
export function liveCaptureChannels(normalizationVersion: number): readonly LiveCaptureChannel[] {
  if (!isSupportedLiveCaptureNormalizationVersion(normalizationVersion)) {
    throw new Error(`Unsupported live capture normalization version ${normalizationVersion}`);
  }
  // Only channels the app reads; dropped source fields and their conventions are listed in docs/LIVE_CAPTURE_FORMAT.md.
  return [
    ...(normalizationVersion < 5 ? MOTION_CHANNELS : []),
    ...(['patch', 'ground'] as const).flatMap(kind => ['fl', 'fr', 'rl', 'rr'].map(corner => ({
      name: `${corner}_${kind}_longitudinal_mps`, unit: 'm/s', sourceField: `longitudinal${kind === 'patch' ? 'Patch' : 'Ground'}Vel`,
      frame: 'iso8855-wheel' as const, verified: true,
    }))),
    ...(normalizationVersion >= 4 ? HYBRID_CHANNELS : []),
  ];
}

export const LIVE_CAPTURE_CHANNELS = liveCaptureChannels(LIVE_CAPTURE_NORMALIZATION_VERSION);
