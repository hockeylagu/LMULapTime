import type { LiveSnapshot } from '../../../../types/live.js';
import type { LiveFieldCar } from '../../../../types/liveField.js';
import { SAFETY_CAR_CLASS } from '../../../vehicleMapping.js';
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

/**
 * Each class's first car (the best placed) and its own phase (`mIndividualPhase`), keys sorted: what the green flag
 * call reads, and what the recording keeps. The class is the canonical one, the game's name when unknown; cars in the
 * garage, out of the race and the safety car are left out.
 */
export function classPhases(cars: readonly LiveFieldCar[]): Record<string, number> {
  const first = new Map<string, LiveFieldCar>();
  for (const car of cars) {
    const carClass = carClassOf(car) ?? car.vehicleClass;
    if (car.inGarage || car.finishStatus !== 0 || carClass === SAFETY_CAR_CLASS) continue;
    const leader = first.get(carClass);
    if (!leader || car.place < leader.place) first.set(carClass, car);
  }
  return Object.fromEntries([...first].toSorted(([a], [b]) => a.localeCompare(b)).map(([carClass, car]) => [carClass, car.individualPhase]));
}

/**
 * The race's green flag as LMU 1.5's race director says it (driver, 2026-12-08: "can we have the same green flag call
 * of the multiclass like the game does?"). A class is green when its first car's own phase turns green with the
 * session's; when no car's phase ever moves from 0, every class at the session's green. Every class green within 1 s
 * is one start: "Green flag." (P1, key `green`). Classes started apart are said each: "Hyper green flag.", the
 * player's own class P1, the classes before it P2 at once (the player's start is next), nothing after it. Only on
 * the race's first lap with the player in the car.
 */
export class GreenFlagWatch {
  private session: string | null = null;
  /** A car's phase read something other than 0 this session: the phases are set. */
  private moved = false;
  /** When each class went green. */
  private readonly greenAt = new Map<string, number>();
  private start: 'single' | 'staggered' | null = null;

  public calls(t: number, gamePhase: number, cars: readonly LiveFieldCar[], snapshot: LiveSnapshot | null): LiveCall[] {
    const session = snapshot?.session;
    const sessionKey = session ? `${snapshot.identity?.layoutKey ?? ''}|${session.sessionCode}` : null;
    if (sessionKey !== this.session) {
      this.session = sessionKey;
      this.moved = false;
      this.greenAt.clear();
      this.start = null;
    }
    if (!snapshot || !session || session.kind !== 'race') return [];
    const phases = classPhases(cars);
    if (Object.values(phases).some(phase => phase !== 0)) this.moved = true;
    if (gamePhase === GREEN_PHASE) {
      for (const [carClass, phase] of Object.entries(phases)) {
        if (!this.greenAt.has(carClass) && (pastGreen(phase) || !this.moved)) this.greenAt.set(carClass, t);
      }
    }
    if (gamePhase !== GREEN_PHASE || session.playerLapsCompleted !== 0 || this.greenAt.size === 0) return [];
    if (this.start === null) {
      const times = [...this.greenAt.values()];
      const first = Math.min(...times);
      const allGreen = Object.keys(phases).every(carClass => this.greenAt.has(carClass));
      if (allGreen && Math.max(...times) - first <= SINGLE_START_S) this.start = 'single';
      else if (allGreen || t - first > SINGLE_START_S) this.start = 'staggered';
      else return [];
    }
    if (snapshot.lifecycle !== 'driving' || !session.inRealtime) return [];
    const key = (event: string) => [snapshot.identity?.layoutKey, session.sessionCode, snapshot.audit?.runId, event].join('|');
    if (this.start === 'single') return [{ key: key('green'), text: 'Green flag.', priority: 1, family: 'clock' }];
    const player = cars.find(car => car.isPlayer);
    const playerClass = player ? carClassOf(player) ?? player.vehicleClass : null;
    const ownGreen = playerClass !== null && this.greenAt.has(playerClass);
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
