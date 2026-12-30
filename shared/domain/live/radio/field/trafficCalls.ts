import type { LiveFieldCar } from '../../../../types/liveField.js';
import type { LiveCall } from '../liveCalls.js';
import { aheadOf, type CarMotion, type FieldTrack } from './fieldTrack.js';
import { classRank } from '../../../vehicleMapping.js';
import { carClassOf, classPlural, countWord, spokenCar } from './spokenCar.js';

/**
 * Seconds to the pass said only up to this: further out the guess misses by seconds (Daytona 2026-11-05), at 6 s the
 * call came too soon (Sebring race 2026-11-25, driver), and at 4 s the car was still far back (driver, same day): at 3 s
 * the call (1.1-1.7 s) still ends before the pass. The seconds are `predictPass`'s; at the constant speeds of the moment
 * most calls came 6-20 s before the pass (Watkins Glen race 2026-12-08), though the threshold was right.
 */
const PASS_S = 3;
/** A car this many seconds behind or more is not traffic yet. */
const GAP_S = 4;
/** A car further than this behind or ahead, in seconds at the player's speed, is out of reach. */
const REACH_S = GAP_S * 2.5;
/** Closing slower than this is no pass. */
const CLOSING_MS = 1;
/** A pass where the player is below this share of their top speed lands in a braking zone or corner (0.9-1.3 a lap). */
const CORNER_SHARE = 0.75;
/** Two faster cars or more within this many seconds are one group, said as one call. */
const GROUP_S = 6;
/**
 * Below this share of the field's usual speed at the spot the player is crawling (a puncture, damage, to the pits):
 * being caught is expected, so nothing behind is said (Sebring race 2026-11-25: punctured on lap 3, 20 calls in 23 s
 * as the P2s lapped the player on the way to the pits).
 */
const CRAWL_SHARE = 0.5;

interface Approach { motion: CarMotion; seconds: number; passAt: number }

/** The pass prediction's time step and how far ahead it looks: a pass further out is not said anyway. */
const STEP_S = 0.1;
const HORIZON_S = 10;
/**
 * The other car's class profile scaled to its pace now, within this share: one car runs faster than its class. The
 * player's own profile is theirs already; scaling it too, or neither, put more calls under 2 s from the pass (Watkins
 * Glen race 2026-12-08 replayed).
 */
const SCALE_MIN = 0.8;
const SCALE_MAX = 1.2;

/** A car's speed by lap distance (m/s) as the prediction moves it. */
type SpeedAt = (lapDist: number) => number;

/**
 * When the chaser, at `from`, reaches the car `metres` ahead of it, and where: both stepped along the lap at their
 * usual speed there, for 10 s at most; null when it does not get there in time. The constant speeds of the moment
 * called the pass too soon: a P2 caught the GT3 on the straight before a braking zone at 60-80 km/h more, both braked,
 * the P2 followed through the corner and went by on the next straight. Watkins Glen race 2026-12-08, its 44 calls
 * behind replayed against the real pass: 5 came under 3 s before it, 32 over 6 s and 13 over 10 s (median 7.1 s); on
 * the profiles 17 under 3 s, 17 at 3-6 s, 9 over 6 s and 2 over 10 s (median 3.4 s), still 44 calls.
 */
function predictPass(from: number, metres: number, chaser: SpeedAt, leader: SpeedAt): { seconds: number; passAt: number } | null {
  let behind = 0;
  let ahead = metres;
  for (let seconds = STEP_S; seconds <= HORIZON_S + 1e-9; seconds += STEP_S) {
    behind += chaser(from + behind) * STEP_S;
    ahead += leader(from + ahead) * STEP_S;
    if (behind >= ahead) return { seconds, passAt: from + behind };
  }
  return null;
}

/** LMU `mFlag` for a blue flag (online, 2026-10-28/29; the game shows only 0 green or 6 blue). */
const BLUE_FLAG = 6;
/** A faster car this close behind that is next seen this close ahead went by. */
const PASSED_M = 50;
/** The readings a missed pass keeps: one each half second over the last four. */
const READING_S = 0.5;
const READINGS = 8;

/** What the traffic rule read of a faster car behind, at one moment (speeds in m/s). */
interface TrafficReading {
  t: number;
  gapM: number;
  closingMs: number;
  playerMs: number;
  /** The player's usual speed at the predicted pass point; null without a prediction or a profile. */
  passAtMs: number | null;
  /** The car froze and jumped on before (its connection). */
  lagging: boolean;
}

/**
 * A faster car that went by in a corner or braking zone with no call behind: the call it should have had and the
 * rule's last readings of it, so the review can tell why (Spa race 2026-11-30: two corner passes unsaid live, both
 * said when the rule ran on the replay's positions). Passes on a straight are silent by design and not kept.
 */
export interface TrafficMiss {
  t: number;
  text: string;
  detail: string;
}

const kmh = (ms: number) => `${Math.round(ms * 3.6)} km/h`;

/** The readings in words: "Top 251 km/h, corner below 188 km/h. 1561.0 s: 29 m behind, closing 11.5 m/s, …". */
function describe(readings: readonly TrafficReading[], top: number): string {
  const lines = readings.map(reading => `${reading.t.toFixed(1)} s: ${Math.round(reading.gapM)} m behind, closing ${reading.closingMs.toFixed(1)} m/s, `
    + `you ${kmh(reading.playerMs)}, ${reading.passAtMs === null ? 'no pass point' : `${kmh(reading.passAtMs)} at the pass`}${reading.lagging ? ', lagging' : ''}`);
  return [`Top ${kmh(top)}, corner below ${kmh(top * CORNER_SHARE)}.`, ...lines].join(' ');
}

/** Seconds to a pass, whole and at least one: "1 second", "4 seconds". */
export function passSeconds(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds));
  return whole === 1 ? '1 second' : `${whole} seconds`;
}

/**
 * Multiclass traffic (plan step 4): a faster-class car catching the player, said when the pass lands in a braking zone
 * or a corner, a group of them as one call, and a slower-class car the player reaches in a corner (P3). Each approach
 * is said once: its key carries when the car came within reach. Said at once, not in a slot: the pass comes first.
 * The call behind is the car alone ("P2 behind.", about 1 s): the call is the timing, and "catching. Passes in
 * 6 seconds." ran 3.5 s, past the pass (Sebring race 2026-11-25, driver). A train behind is one call: the cars it
 * named keep its key until they pass, so a car joining or the leader passing says nothing new (the same race: 7 calls
 * in 23 s for one train of P2s).
 */
export class TrafficWatch {
  private readonly since = new Map<number, number>();
  /** The key of the call behind that named each car, until it leaves reach. */
  private readonly told = new Map<number, string>();
  /** The last call behind: its key, its words before "Another", what it said and when it came. */
  private last: { key: string; words: string; said: string; at: number } | null = null;

  /** Each faster car's last readings while it is in reach behind. */
  private readonly readings = new Map<number, TrafficReading[]>();
  private misses: TrafficMiss[] = [];
  /** The player's last flag and the blue flag trigger's call while the flag stays up. */
  private flag = 0;
  private blueCall: LiveCall | null = null;

  public reset(): void {
    this.since.clear(); this.told.clear(); this.last = null; this.readings.clear(); this.misses = [];
    this.flag = 0; this.blueCall = null;
  }

  /**
   * The game's blue flag (`mFlag` 6) as one more trigger for the call behind (driver, 2026-12-08: "no need to call blue
   * flag only that there's a car behind the trigger can be the blue flag with our other detection for a car behind"):
   * when it rises, the nearest car behind that is lapping the player, "Ferrari behind." or "Hyper Porsche behind." (P2,
   * at once), unless a call behind already named it; nothing when none is seen. It shares the call behind's key and
   * `told`, so a car is never said twice: the corner rule's next call for it keeps this key. It is the only call for a
   * same-class car lapping the player, keyed by the player's lap so a flickering flag does not repeat it. Run after
   * `calls`. Proposed while the flag stays up.
   */
  public blue(track: FieldTrack, flag: number | null, key: (event: string) => string): LiveCall | null {
    const raised = flag === BLUE_FLAG && this.flag !== BLUE_FLAG;
    this.flag = flag ?? 0;
    if (flag !== BLUE_FLAG) { this.blueCall = null; return null; }
    const player = track.player;
    const lapper = raised && player ? lapperBehind(track, player.car) : null;
    if (lapper && player && !this.told.has(lapper.id)) {
      const since = this.since.get(lapper.id);
      const event = `traffic-behind-${lapper.id}-${since ?? `lap${player.car.totalLaps}`}`;
      this.told.set(lapper.id, event);
      const car = spokenCar(lapper, carClassOf(player.car));
      this.blueCall = {
        key: key(event), priority: 2, family: 'traffic', immediate: true, waitSeconds: 5,
        text: `${car.charAt(0).toUpperCase()}${car.slice(1)} behind.`,
      };
    }
    return this.blueCall;
  }

  /** The faster cars that went by unsaid since the last take. */
  public takeMisses(): TrafficMiss[] {
    const misses = this.misses;
    this.misses = [];
    return misses;
  }

  /**
   * A faster car read just behind that is now just ahead went by: a miss when no call behind named it and the player
   * was in a corner or braking zone, not crawling.
   */
  private passed(motion: CarMotion, metres: number, track: FieldTrack, playerClass: string | null, crawling: boolean): void {
    const readings = this.readings.get(motion.car.id);
    const last = readings?.at(-1);
    if (!readings || !last || last.gapM > PASSED_M || metres < track.length - PASSED_M) return;
    this.readings.delete(motion.car.id);
    const player = track.player;
    if (!player || this.told.has(motion.car.id) || crawling || player.speed >= track.playerTop * CORNER_SHARE) return;
    this.misses.push({ t: track.now, text: `${spokenCar(motion.car, playerClass)} behind.`, detail: describe(readings, track.playerTop) });
  }

  private read(motion: CarMotion, reading: TrafficReading): void {
    const list = this.readings.get(motion.car.id) ?? [];
    if (list.length > 0 && reading.t - list[list.length - 1].t < READING_S) return;
    list.push(reading);
    if (list.length > READINGS) list.shift();
    this.readings.set(motion.car.id, list);
  }

  /**
   * A second car said the same way within `GROUP_S` of the first, too late to join its train, is "Another": two
   * Genesis 0.8 s apart sounded like one call said twice (Spa race 2026-11-30; two Ferraris 1.6 s apart on 11-28).
   */
  private said(key: string, words: string, now: number): string {
    if (this.last?.key === key) return this.last.said;
    const again = this.last !== null && this.last.words === words && now - this.last.at <= GROUP_S;
    this.last = { key, words, said: again ? `Another ${words}` : words, at: now };
    return this.last.said;
  }

  public calls(track: FieldTrack, key: (event: string) => string): LiveCall[] {
    const player = track.player;
    if (!player || player.car.inPits || player.car.inGarage || track.length <= 0 || track.playerTop <= 0) return [];
    const playerClass = carClassOf(player.car);
    const rank = classRank(playerClass);
    if (rank === null) return [];
    const behind: Approach[] = [];
    const ahead: Approach[] = [];
    const reach = new Set<number>();
    const usual = track.fieldSpeedAt(player.car.lapDist);
    const crawling = usual !== null && player.speed < usual * CRAWL_SHARE;
    for (const motion of track.cars.values()) {
      const car = motion.car;
      const carRank = classRank(carClassOf(car));
      if (car.isPlayer || car.inPits || car.inGarage || car.finishStatus !== 0 || carRank === null || carRank === rank) continue;
      const faster = carRank > rank;
      // A Hypercar passes GT3s all race: the call says nothing the driver does not see (Le Mans race 2026-12-29, driver).
      if (!faster && playerClass === 'Hyper' && carClassOf(car) === 'GT3') continue;
      const metres = faster ? aheadOf(car.lapDist, player.car.lapDist, track.length) : aheadOf(player.car.lapDist, car.lapDist, track.length);
      if (faster) this.passed(motion, metres, track, playerClass, crawling);
      if (metres > track.length / 2) continue;
      const closing = faster ? motion.speed - player.speed : player.speed - motion.speed;
      const gap = metres / Math.max(player.speed, 10);
      if (gap > REACH_S) continue;
      reach.add(car.id);
      if (!this.since.has(car.id)) this.since.set(car.id, Math.round(track.now));
      // The player on their own profile, the other car on its class's scaled to its pace now; each at its speed now
      // where no profile is known yet.
      const own: SpeedAt = lapDist => track.playerSpeedAt(lapDist) ?? player.speed;
      const classHere = track.classSpeedAt(car.vehicleClass, car.lapDist);
      const scale = classHere === null ? 1 : Math.min(SCALE_MAX, Math.max(SCALE_MIN, motion.speed / classHere));
      const other: SpeedAt = lapDist => {
        const there = track.classSpeedAt(car.vehicleClass, lapDist);
        return there === null ? motion.speed : there * scale;
      };
      const pass = closing < CLOSING_MS ? null
        : faster ? predictPass(car.lapDist, metres, other, own) : predictPass(player.car.lapDist, metres, own, other);
      const seconds = pass?.seconds ?? null;
      const passAt = pass?.passAt ?? null;
      const passAtMs = passAt === null ? null : track.playerSpeedAt(passAt);
      if (faster) this.read(motion, { t: track.now, gapM: metres, closingMs: closing, playerMs: player.speed, passAtMs, lagging: motion.lagging });
      if (seconds === null || passAt === null || gap > (faster ? GROUP_S : GAP_S) || seconds > PASS_S) continue;
      (faster ? behind : ahead).push({ motion, seconds, passAt });
    }
    for (const id of this.since.keys()) if (!reach.has(id)) this.since.delete(id);
    for (const id of this.told.keys()) if (!reach.has(id)) this.told.delete(id);
    for (const id of this.readings.keys()) if (!reach.has(id)) this.readings.delete(id);
    if (crawling) behind.length = 0;
    const inCorner = (approach: Approach) => (track.playerSpeedAt(approach.passAt) ?? Infinity) < track.playerTop * CORNER_SHARE;
    const calls: LiveCall[] = [];
    const event = (approach: Approach) => `${approach.motion.car.id}-${this.since.get(approach.motion.car.id)}`;
    const lead = behind.toSorted((a, b) => a.seconds - b.seconds)[0];
    if (lead && (behind.length >= 2 || inCorner(lead))) {
      const told = this.told.get(lead.motion.car.id);
      const behindEvent = told ?? `traffic-behind-${event(lead)}`;
      // A car joining the train takes its call too, so it is not said once the cars ahead of it have passed.
      for (const approach of behind) if (!this.told.has(approach.motion.car.id)) this.told.set(approach.motion.car.id, behindEvent);
      const classes = new Set(behind.map(approach => carClassOf(approach.motion.car)));
      const words = classes.size === 1 ? classPlural([...classes][0]) : 'cars';
      const count = countWord(behind.length);
      calls.push({
        key: key(behindEvent), priority: 2, family: 'traffic', immediate: true,
        text: behind.length >= 2 ? `${count.charAt(0).toUpperCase()}${count.slice(1)} ${words} behind.`
          : `${this.said(behindEvent, spokenCar(lead.motion.car, playerClass), track.now)} behind.`,
        waitSeconds: Math.max(1, lead.seconds - 1),
      });
    }
    for (const approach of ahead.filter(inCorner)) {
      calls.push({
        key: key(`traffic-ahead-${event(approach)}`), priority: 3, family: 'traffic', immediate: true,
        text: `${spokenCar(approach.motion.car, playerClass)} ahead. ${passSeconds(approach.seconds)}.`,
        waitSeconds: Math.max(1, approach.seconds - 1),
      });
    }
    return calls;
  }
}

/**
 * The nearest car behind on the track, within the call behind's reach (10 s at the player's speed), that is further on
 * in the race: it is lapping the player. Half a lap could name a car far out of sight; the game raised the flag with the
 * lapper 5-60 m behind (Daytona race 2026-12-09, four times, once as the player left the pit lane).
 */
function lapperBehind(track: FieldTrack, player: LiveFieldCar): LiveFieldCar | null {
  let nearest: LiveFieldCar | null = null;
  let nearestMetres = Math.min(track.length / 2, REACH_S * Math.max(player.speed, 10));
  const playerDistance = player.totalLaps * track.length + player.lapDist;
  for (const { car } of track.cars.values()) {
    if (car.isPlayer || car.inPits || car.inGarage || car.finishStatus !== 0) continue;
    const metres = aheadOf(car.lapDist, player.lapDist, track.length);
    if (metres > nearestMetres || car.totalLaps * track.length + car.lapDist <= playerDistance) continue;
    nearest = car;
    nearestMetres = metres;
  }
  return nearest;
}
