import type { CarLamp } from '../../../../../shared/packageContract/index.js';
import { Mesh, ShaderMaterial, type Material, type Object3D, type Texture } from 'three';
import { CAR_BRAKE_LIGHT_THRESHOLD } from '../../../../../shared/packageContract/index.js';
import type { ReplayTrajectoryPoint } from '../../../../../shared/types/replay.js';
import type { RenderPose } from '../scene/replayPose.js';

type LampStatesRow = NonNullable<CarLamp['states']>;

/**
 * A switching lamp's states, whether it flashes in the pit lane and whether it lights with the rain light (a rain lamp, or a pit lamp
 * on the same light), and its own texture copy per frame index that has a texture. `surface`: a surface lamp lit by an event
 * (`surfaceLamp`), drawn with its own car material while lit and hidden while dark; it has no frames.
 */
export interface LampSwitch { flashes: boolean; rain: boolean; states: LampStatesRow; maps: Map<number, Texture>; surface?: true }

/**
 * App assumption, not package data (the user's choice, 2026-11-11): a pit lamp flashes at 4 Hz, lit then dark for equal halves,
 * while the pit limiter is on, as the race rules ask of pit-limiter lights. The package says neither what lights it nor how it
 * flashes, and its own animation method and rate are not used.
 */
export const PIT_FLASH_HZ = 4;

/** Whether a pit lamp is in the lit half of its flash at `timeSec` with the limiter on. */
export function pitFlashLit(pitLimiter: boolean, timeSec: number): boolean {
  return pitLimiter && Math.floor(timeSec * PIT_FLASH_HZ * 2) % 2 === 0;
}

/** Whether a car brakes by the game's lamp rule: its brake input (percent, as the replay holds it) above `CAR_BRAKE_LIGHT_THRESHOLD`. */
export const isBraking = (brakePercent: number | undefined): boolean => (brakePercent ?? 0) / 100 > CAR_BRAKE_LIGHT_THRESHOLD;

/**
 * The frame a lamp shows: its brake frame while braking, else its headlights-on frame while the headlights are on, else its off
 * frame; a state the package leaves null falls back the same way. Each state is one frame (no cycling).
 */
export function lampStateFrame(states: LampStatesRow, headlights: boolean, braking: boolean): number | null {
  if (braking && states.brake !== null) return states.brake;
  if (headlights && states.on !== null) return states.on;
  return states.off;
}

/**
 * Whether a lamp with a lit frame flashes with the pit limiter: a pit lamp, or a rain lamp when `rainFlashes` (its body has no pit
 * lamp). App assumption, not package data (the user's choice, 2026-11-12): no car file says which light flashes in the pit lane;
 * a car without a pit light flashes its rain light, as seen on the Oreca 07, and a body with a pit lamp leaves its rain light alone.
 */
export function flashes(lamp: CarLamp, rainFlashes: boolean): lamp is CarLamp & {states: LampStatesRow} {
  if (lamp.states === null || lamp.states.on === null) return false;
  return lamp.role === 'pit' || (lamp.role === 'rain' && rainFlashes);
}

/** Whether a body's rain lamps take the pit-lane flash: it has no pit lamp. */
export function rainLampsFlash(lamps: readonly CarLamp[]): boolean {
  return !lamps.some(lamp => lamp.role === 'pit');
}

/**
 * Whether a lamp is lit by an event rather than shown by default: a flashing lamp (`flashes`), or a rain lamp with a lit frame (lit
 * while the lap's rain light flag is on). Such a lamp shows its off frame when dark, or nothing when it has none.
 */
export function litByEvent(lamp: CarLamp, rainFlashes: boolean): lamp is CarLamp & {states: LampStatesRow} {
  return flashes(lamp, rainFlashes) || (lamp.role === 'rain' && lamp.states !== null && lamp.states.on !== null);
}

/**
 * Whether a lamp switches with its car: headlight and brake lamps with the headlights and brake pedal, flashing lamps with the pit
 * limiter and rain lamps with the rain light (`litByEvent`).
 */
export function switches(lamp: CarLamp, rainFlashes: boolean): lamp is CarLamp & {states: LampStatesRow} {
  if (lamp.states === null) return false;
  return lamp.role === 'headlight' || lamp.role === 'brake' || litByEvent(lamp, rainFlashes);
}

/** Every frame index a lamp can show: the ones whose texture the car loads. */
export function lampStateFrames(states: LampStatesRow): number[] {
  return [...new Set([states.off, states.on, states.brake].filter((index): index is number => index !== null))];
}

export interface LampStates { update(pose: RenderPose): void }

/**
 * Switches a car's lamps with its lap: headlights from the lap's headlight flag, brake lamps while braking (`isBraking`), flashing lamps
 * while the pit limiter is on, and rain lamps (or a pit lamp on the same light) while the rain light flag is on and the limiter
 * is off. Dark: their off frame, or nothing when they have none. A frame without a texture draws nothing. Null when no lamp of the
 * car can switch.
 */
export function createLampStates(car: Object3D, points: ReplayTrajectoryPoint[]): LampStates | null {
  const lamps: Array<{material: Material; lamp: LampSwitch}> = [];
  const seen = new Set<Material>();
  car.traverse(object => {
    if (!(object instanceof Mesh)) return;
    for (const material of (Array.isArray(object.material) ? object.material : [object.material]) as Material[]) {
      const lamp = material.userData.lampSwitch as LampSwitch | undefined;
      if (lamp && !seen.has(material)) { seen.add(material); lamps.push({material, lamp}); }
    }
  });
  if (!lamps.some(({lamp}) => lamp.states.on !== null || lamp.states.brake !== null)) return null;
  return {
    update(pose) {
      const point = points[pose.index], next = points[pose.index + 1] ?? point;
      const headlights = point?.headlights === true, braking = isBraking(point?.brake);
      const timeSec = (point?.timeSec ?? 0) + ((next?.timeSec ?? 0) - (point?.timeSec ?? 0)) * pose.fraction;
      const limiter = point?.pitLimiter === true, rainLit = point?.rainLight === true, flash = pitFlashLit(limiter, timeSec);
      const frameOf = ({flashes: pitFlashes, rain, states}: LampSwitch) => {
        if (pitFlashes && limiter) return flash ? states.on : states.off;
        if (pitFlashes || rain) return rain && rainLit ? states.on : states.off;
        return lampStateFrame(states, headlights, braking);
      };
      for (const {material, lamp} of lamps) {
        const index = frameOf(lamp);
        if (lamp.surface) { material.visible = index !== null && index === lamp.states.on; continue; }
        const map = index === null ? undefined : lamp.maps.get(index);
        material.visible = map !== undefined;
        if (map && material instanceof ShaderMaterial) (material.uniforms.map as {value: Texture}).value = map;
      }
    },
  };
}
