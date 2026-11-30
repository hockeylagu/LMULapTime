import type { LiveLapsLeft, LiveSessionInfo } from '../../types/live.js';
import type { LiveVehicleReading } from './liveLifecycle.js';
import { classRank, knownCarClass } from '../vehicleMapping.js';

const FINISHED = 1;
const GREEN = 5;
const SESSION_OVER = 8;
/** rF2's paused phase; LMU also reports it in a race garage before the start (seen 2026-10-17, clock at 0). */
const PAUSED = 9;

/**
 * Whether a race's clock runs, so its end time is the race end. Before the green flag the end time is the countdown
 * to the start (64 s on the grid, 2026-10-16) or a few seconds (5 s at phase 9 then 0 in the garage, 2026-10-17).
 */
export function raceClockRunning(gamePhase: number, elapsedSeconds: number): boolean {
  return (gamePhase >= GREEN && gamePhase <= SESSION_OVER) || (gamePhase === PAUSED && elapsedSeconds > 0);
}

const positive = (value: number): boolean => Number.isFinite(value) && value > 0;

/** A lap more than this much off the estimate is a pit, incident or start lap, not the leader's pace. */
const LEADER_LAST_LAP_MAX_RATIO = 1.1;

/**
 * The leader's lap time for the flag: the median of its last three laps from its second (`laps`, oldest first), slower
 * or faster than the game's estimate, which does not follow its pace (Barcelona race 2026-11-12: estimate about 88.6 s,
 * last laps 89.6 s, laps left one short all race; Le Mans race 2026-11-24: estimate about 241-244 s, last laps
 * 236.5-238.3 s, laps left one short to lap 4, then switching 5 <-> 6). A lap off the estimate by more than
 * `LEADER_LAST_LAP_MAX_RATIO` (of the estimate, or of the pole when faster) is not its pace, nor is its start lap (Sebring School races 2026-11-17: 69-70.7 s against
 * about 64 s, inside the ratio; it moved the flag a lap later and laps left read one too many until its second lap).
 * The median, not the last lap: one 133.3 s lap among 131.6-131.8 s moved the flag 7.5 s, past the clock's end by 0.6 s,
 * and laps left read 9 for the 10 run (Spa race 2026-11-26, second event). Before its second lap the faster of the
 * estimate and the event's qualifying pole lap, as the garage: online, the estimate is the same for every car and never
 * moves (Spa races 2026-11-25 and -26: 133.81 s all race against laps of 130.4-131.9 s and poles of 130.4-131.4 s;
 * laps left one short until its second lap).
 */
export function leaderLapSeconds(leader: LiveVehicleReading, laps: readonly number[], poleSeconds: number | null): number {
  const estimate = leader.estimatedLapTime;
  // The laps are its pace within the ratio of this reference, not of the estimate alone: a Hypercar leader lapping in
  // 121-125 s against the player's 141.75 s estimate had every lap set aside, the pole all race (Spa race 2026-11-28).
  const reference = poleSeconds !== null && positive(poleSeconds) && (!positive(estimate) || poleSeconds < estimate) ? poleSeconds : estimate;
  const paced = positive(reference)
    ? laps.slice(-3).filter(lap => positive(lap) && lap >= reference / LEADER_LAST_LAP_MAX_RATIO && lap <= reference * LEADER_LAST_LAP_MAX_RATIO)
    : [];
  if (paced.length === 0) return reference;
  const sorted = [...paced].sort((x, y) => x - y);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Slower than its pace by this share: a leader of a faster class laps the player's class all race. Its race ran 1.5-2.5 %
 * slower than the pole and 0.4-1.35 % slower than its laps 2-4 (Barcelona 2026-11-12, Sebring 11-25, Spa 11-28 and 11-30;
 * leaders of the player's own class 0.3-1.5 % and about 0 %): at Spa 11-30 the garage planned 17 laps for 18 (16.99 of
 * the player's laps to the flag: the asked load would not have finished) and the total read 17 to lap 5.
 */
const LAPPING_ALLOWANCE = 0.015;

/** The factor on the leader's lap time for the flag: `1 + LAPPING_ALLOWANCE` when it races in a faster class than the player's, else 1. */
export function lappingFactor(player: LiveVehicleReading | null | undefined, leader: LiveVehicleReading | null | undefined): number {
  const own = classRank(knownCarClass(player?.vehicleClass));
  const theirs = classRank(knownCarClass(leader?.vehicleClass));
  return own !== null && theirs !== null && theirs > own ? 1 + LAPPING_ALLOWANCE : 1;
}

/** The class leader's estimated lap time when it races in the player's (known) class, else null. */
export function classLeaderLapSeconds(player: LiveVehicleReading | null, classLeader: LiveVehicleReading | null | undefined): number | null {
  const playerClass = knownCarClass(player?.vehicleClass);
  return playerClass && classLeader && knownCarClass(classLeader.vehicleClass) === playerClass && positive(classLeader.estimatedLapTime)
    ? classLeader.estimatedLapTime : null;
}

/**
 * Qualifying: the player's own laps to its flag, the first line crossing after the clock ends. In the pits the lap
 * start stands still, so the laps count from now (seen 2026-10-17: 9 laps held in the garage while the clock ran out).
 */
function ownLapsLeft(session: Pick<LiveSessionInfo, 'endSeconds' | 'elapsedSeconds'>, player: LiveVehicleReading): LiveLapsLeft | null {
  if (session.endSeconds === null) return null;
  const start = player.inPits ? Math.max(player.lapStartEt, session.elapsedSeconds) : player.lapStartEt;
  const flag = projectRaceFlagSeconds(session.endSeconds, start, player.estimatedLapTime);
  return flag === null ? null : { laps: Math.round((flag - start) / player.estimatedLapTime), estimated: true };
}

/**
 * Overall leader's first estimated line crossing at/after the timed end. No class sets its own race end. A stop the
 * leader still makes (`stopSeconds`) moves its crossings later, often by a lap (Le Mans race 2026-10-23: 18 laps read
 * until the leader stopped on lap 13, everyone ran 17).
 */
export function projectRaceFlagSeconds(endSeconds: number, lapStart: number, lapSeconds: number, stopSeconds = 0): number | null {
  if (!positive(endSeconds) || !Number.isFinite(lapStart) || lapStart < 0 || !positive(lapSeconds)) return null;
  if (Math.ceil((endSeconds - lapStart) / lapSeconds) < 1) return null;
  const stop = Math.max(0, stopSeconds);
  return lapStart + Math.max(1, Math.ceil((endSeconds - lapStart - stop) / lapSeconds)) * lapSeconds + stop;
}

/** The player's own side of the race distance (`LiveSessionTracker`). */
export interface LiveOwnPace {
  /** Median of the player's recent valid laps; null before one. */
  lapSeconds: number | null;
  /** Time a planned stop still costs before the flag (pit lane loss plus service); 0 without one. */
  stopSeconds: number;
  /** What one stop costs (pit lane loss plus service), also once the player's is behind: the leader's still to make. */
  stopCostSeconds: number;
  /** The player's stops made with one planned for fuel or VE (`LiveSessionTracker`): a repair stop is not the leader's. */
  stopsMade: number;
  /** Share of the lap in progress already driven, 0..1; null when unknown. */
  lapFraction: number | null;
}

/** The leader's side of the race distance (`LiveSessionTracker`): its laps from its second, oldest first, and the pole. */
export interface LiveLeaderPace {
  laps: readonly number[];
  /** The event's qualifying pole lap (`LiveStrategyTracker`); null without a qualifying session. */
  poleSeconds: number | null;
}

/**
 * Race laps left, counting the lap in progress. LMU races are always timed, so the clock is converted to laps:
 * the leader gets the flag at the first line crossing after the clock ends. With `L` its lap start
 *   time, `e` its lap time (`leaderLapSeconds`) and `E` the end time, it still has `ceil((E - L) / e)` laps counting the
 *   one in progress (the laps it still starts before the clock ends, plus the one it finishes: the lap in
 *   progress is the last when `L + e >= E`), so it takes the flag at `F = L + n * e`. Every other car gets the
 *   flag at its first line crossing from `F`. With `p` its own measured pace (else the same-class leader's, else its
 *   own estimate), its next crossing is `c = max(l + p, now + (1 - fraction) * p)` (`l` its lap start: a lap slowed by
 *   a stop or a spin crosses later), and it has `1 + ceil((F - c - s) / p)` laps, or 1 when `c >= F`, with `s` the
 *   time its planned stop still costs (Le Mans race 2026-10-22: the class leader's pace and no stop read 17 laps to
 *   lap 11, the car ran 16). The leader itself counts the same way to `E`. Laps already lost never add extra laps.
 *   The leader is taken to make the player's fuel/VE stops (`stopsMade`, not repairs): while it has made fewer than the player's done and planned, one
 *   more stop of the player's cost delays `F` (`projectRaceFlagSeconds`).
 *   Never fewer than the lap in progress. Marked `estimated`, since the lap time estimates move.
 * Null when it is not a race, the race clock does not run yet (`raceClockRunning`), the player has finished, there is no usable lap start or estimate, or the leader
 *   has no lap left to run (everyone is cooling down).
 */
export function computeLapsLeft(
  session: Pick<LiveSessionInfo, 'kind' | 'endSeconds' | 'elapsedSeconds' | 'gamePhase'> | null,
  player: LiveVehicleReading | null,
  leader: LiveVehicleReading | null,
  classLeader: LiveVehicleReading | null = null,
  own: LiveOwnPace = { lapSeconds: null, stopSeconds: 0, stopCostSeconds: 0, stopsMade: 0, lapFraction: null },
  leaderPace: LiveLeaderPace | null = null,
): LiveLapsLeft | null {
  if (!session || !player || player.finishStatus === FINISHED) return null;
  if (session.kind === 'qualifying') return ownLapsLeft(session, player);
  if (session.kind !== 'race') return null;
  if (session.endSeconds === null || !leader || !raceClockRunning(session.gamePhase, session.elapsedSeconds)) return null;
  // Once the leader has the flag, the lap in progress is the last: exact.
  if (leader.finishStatus === FINISHED) return { laps: 1, estimated: false };
  const stop = Number.isFinite(own.stopSeconds) ? Math.max(0, own.stopSeconds) : 0;
  const ownPace = own.lapSeconds !== null && positive(own.lapSeconds) ? own.lapSeconds : null;
  const fraction = own.lapFraction !== null && Number.isFinite(own.lapFraction) ? Math.min(Math.max(own.lapFraction, 0), 1) : null;
  const lapsTo = (flag: number, lapStart: number, pace: number): LiveLapsLeft => {
    const next = Math.max(lapStart + pace, fraction === null ? -Infinity : session.elapsedSeconds + (1 - fraction) * pace);
    return { laps: next >= flag ? 1 : 1 + Math.max(0, Math.ceil((flag - next - stop) / pace)), estimated: true };
  };
  if (leader.id === player.id) {
    const pace = ownPace ?? leader.estimatedLapTime;
    return projectRaceFlagSeconds(session.endSeconds, leader.lapStartEt, pace) === null ? null : lapsTo(session.endSeconds, leader.lapStartEt, pace);
  }
  const leaderStops = (leader.pitStops ?? 0) < own.stopsMade + (stop > 0 ? 1 : 0);
  const leaderStop = leaderStops && Number.isFinite(own.stopCostSeconds) ? Math.max(0, own.stopCostSeconds) : 0;
  const flag = projectRaceFlagSeconds(session.endSeconds, leader.lapStartEt, leaderLapSeconds(leader,
    leaderPace?.laps ?? (leader.totalLaps >= 2 ? [leader.lastLapTime] : []), leaderPace?.poleSeconds ?? null) * lappingFactor(player, leader), leaderStop);
  if (flag === null) return null;
  const pace = ownPace ?? classLeaderLapSeconds(player, classLeader) ?? player.estimatedLapTime;
  if (!(player.lapStartEt >= 0) || !positive(pace)) return null;
  return lapsTo(flag, player.lapStartEt, pace);
}
