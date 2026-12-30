import type { LiveSnapshot } from '../../../../types/live.js';
import type { LiveFieldCar } from '../../../../types/liveField.js';
import { SAFETY_CAR_CLASS, VEHICLE_MODELS } from '../../../vehicleMapping.js';
import type { LiveCall } from '../liveCalls.js';
import { carClassOf, classWord } from './spokenCar.js';

/** rF2 game phases: green flag; 9 is "after formation" in `mIndividualPhase`, still before the car's green. */
const GREEN_PHASE = 5;
const AFTER_FORMATION = 9;
/** Every class green within this many seconds is one start: "Green flag." once. */
const SINGLE_START_S = 1;

/** A car's own phase at or past its green: green, full course yellow, stopped, over, or 10 under yellow. */
const pastGreen = (phase: number): boolean => phase >= GREEN_PHASE && phase !== AFTER_FORMATION;

export function classGreenFlagText(carClass: string): string | null {
  const word = classWord(carClass);
  if (word === 'car') return null;
  return `${word === 'IC' ? 'I-C' : word} green flag.`;
}

/** Every green flag call: the single start's and each class's. */
export const GREEN_FLAG_TEXTS: readonly string[] = [...new Set(['Green flag.',
  ...VEHICLE_MODELS.map(model => classGreenFlagText(model.carClass)).filter(text => text !== null)])];

/** A car's class at the start; null for a car in the garage, out of the race or the safety car. */
function startingClass(car: LiveFieldCar): string | null {
  const carClass = carClassOf(car) ?? car.vehicleClass;
  return car.inGarage || car.finishStatus !== 0 || carClass === SAFETY_CAR_CLASS ? null : carClass;
}

/**
 * Each class's first car (the best placed) and its own phase (`mIndividualPhase`), keys sorted: what the green flag
 * call reads, and what the recording keeps. The class is the canonical one, the game's name when unknown; cars in the
 * garage, out of the race and the safety car are left out.
 */
export function classPhases(cars: readonly LiveFieldCar[]): Record<string, number> {
  const first = new Map<string, LiveFieldCar>();
  for (const car of cars) {
    const carClass = startingClass(car);
    if (carClass === null) continue;
    const leader = first.get(carClass);
    if (!leader || car.place < leader.place) first.set(carClass, car);
  }
  return Object.fromEntries([...first].toSorted(([a], [b]) => a.localeCompare(b)).map(([carClass, car]) => [carClass, car.individualPhase]));
}

/**
 * The race's green flag as LMU 1.5's race director says it (driver, 2026-12-08: "can we have the same green flag call
 * of the multiclass like the game does?"). A class is green when its first car's own phase turns green with the
 * session's; when no car's phase ever moves from 0, every class at the session's green. Every class green within 1 s
 * is one start: "Green flag." (P1, key `green`), unless the player's class goes first: its own green is said at once, never
 * held for the others (Le Mans 2026-12-29 and 12-30: "Hyper green flag." 1.0 and 1.2 s late; driver: "slow"). Classes started apart are said each: "Hyper green flag.", the
 * player's own class P1, the classes before it P2 at once (the player's start is next), nothing after it. Only on
 * the race's first lap with the player in the car. A class is also green from its first car's telemetry lap start
 * (`carGreen`) when that comes before the scoring's green: up to 0.16 s sooner at Sarthe (2026-12-17, driver: "this
 * is the most critical call"); every class in the same telemetry update is a single start, said at once.
 */
export class GreenFlagWatch {
  private session: string | null = null;
  /** A car's phase read something other than 0 this session: the phases are set. */
  private moved = false;
  /** When each class went green. */
  private readonly greenAt = new Map<string, number>();
  private start: 'single' | 'staggered' | null = null;
  /** When each class's first car began its first lap in telemetry this session. */
  private readonly telemetryAt = new Map<string, number>();

  /** The car began its first lap in telemetry at `t` (session seconds): its class went green then. */
  public carGreen(car: LiveFieldCar, t: number): void {
    const carClass = startingClass(car);
    if (carClass !== null && !this.telemetryAt.has(carClass)) this.telemetryAt.set(carClass, t);
  }

  public calls(t: number, gamePhase: number, cars: readonly LiveFieldCar[], snapshot: LiveSnapshot | null): LiveCall[] {
    const session = snapshot?.session;
    const sessionKey = session ? `${snapshot.identity?.layoutKey ?? ''}|${session.sessionCode}` : null;
    if (sessionKey !== this.session) {
      this.session = sessionKey;
      this.moved = false;
      this.greenAt.clear();
      this.start = null;
      this.telemetryAt.clear();
    }
    if (!snapshot || !session || session.kind !== 'race') return [];
    const phases = classPhases(cars);
    if (Object.values(phases).some(phase => phase !== 0)) this.moved = true;
    const player = cars.find(car => car.isPlayer);
    const playerClass = player ? carClassOf(player) ?? player.vehicleClass : null;
    // Telemetry counts only while the scoring has not caught up: after the green it is the scoring's phase that says.
    const green = gamePhase === GREEN_PHASE || (this.telemetryAt.size > 0 && gamePhase < GREEN_PHASE);
    if (green) {
      for (const [carClass, at] of this.telemetryAt) if (!this.greenAt.has(carClass)) this.greenAt.set(carClass, at);
      for (const [carClass, phase] of Object.entries(phases)) {
        if (!this.greenAt.has(carClass) && (pastGreen(phase) || !this.moved)) this.greenAt.set(carClass, t);
      }
    }
    if (!green || session.playerLapsCompleted !== 0 || this.greenAt.size === 0) return [];
    const ownGreen = playerClass !== null && this.greenAt.has(playerClass);
    if (this.start === null) {
      const times = [...this.greenAt.values()];
      const first = Math.min(...times);
      const allGreen = Object.keys(phases).every(carClass => this.greenAt.has(carClass));
      if (allGreen && Math.max(...times) - first <= SINGLE_START_S) this.start = 'single';
      else if (allGreen || ownGreen || t - first > SINGLE_START_S) this.start = 'staggered';
      else return [];
    }
    // Still `starting` at the telemetry green: the scoring's phase, and the lifecycle with it, come up to 0.2 s later.
    if ((snapshot.lifecycle !== 'driving' && snapshot.lifecycle !== 'starting') || !session.inRealtime) return [];
    const key = (event: string) => [snapshot.identity?.layoutKey, session.sessionCode, snapshot.audit?.runId, event].join('|');
    if (this.start === 'single') return [{ key: key('green'), text: 'Green flag.', priority: 1, family: 'clock' }];
    const calls: LiveCall[] = [];
    for (const [carClass] of [...this.greenAt].toSorted((a, b) => a[1] - b[1])) {
      const text = classGreenFlagText(carClass);
      if (carClass === playerClass) {
        calls.push({ key: key(`green-${carClass}`), text: text ?? 'Green flag.', priority: 1, family: 'clock' });
      } else if (!ownGreen && text !== null) {
        calls.push({ key: key(`green-${carClass}`), text, priority: 2, family: 'clock', immediate: true, waitSeconds: 10 });
      }
    }
    return calls;
  }
}
