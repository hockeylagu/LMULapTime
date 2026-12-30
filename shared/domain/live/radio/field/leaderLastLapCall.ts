import type { LiveSnapshot } from '../../../../types/live.js';
import type { LiveFieldCar } from '../../../../types/liveField.js';
import type { LiveCall } from '../liveCalls.js';
import { median } from '../../../numbers.js';

/** The leader's laps its pace is taken from: the median of the last three from its second, as the race distance takes them. */
const PACE_LAPS = 3;

/**
 * Whether the overall leader runs its last lap: in a timed race the lap is the last when the time left at its line crossing (`endSeconds -
 * lapStartEt`) is above 0 and no more than its lap time; in a lap race when it has completed `maxLaps - 1` laps (a
 * timed race reads a `maxLaps` no car reaches).
 */
export function leaderOnLastLap(leader: Pick<LiveFieldCar, 'totalLaps' | 'lapStartEt'>, lapSeconds: number | null,
  endSeconds: number | null, maxLaps: number): boolean {
  if (maxLaps > 1 && leader.totalLaps === maxLaps - 1) return true;
  if (endSeconds === null || lapSeconds === null || !(lapSeconds > 0) || !(leader.lapStartEt >= 0)) return false;
  const atLine = endSeconds - leader.lapStartEt;
  return atLine > 0 && atLine <= lapSeconds;
}

/** A leader this near one lap (share of its pace) from the clock's end at its line may still start another: known once the clock is out. */
const CLOSE_CALL = 0.01;
/** The lap distance can trail the lap count for a reading at the line: the leader's place on the road counts after this. */
const LINE_SETTLE_S = 5;

/**
 * Whether the player's lap in progress is known to be its last, with no pace estimate of its own: the leader has the
 * flag, or runs its last lap ahead of the player on the road and so reaches the line first. A player ahead of it has one
 * more lap unless the leader comes by (Road Atlanta race 2026-12-30: at the line 1.1 s before the leader's flag, "Last
 * lap." came a lap early from the estimate; driver: "the leader was on it but I was ahead"). Replayed over 61
 * races (2026-10-20 to 12-30): known at the player's line in 59, as the leader passed in two, never a lap early.
 */
function playerOnLastLap(player: LiveFieldCar, leader: LiveFieldCar, lapSeconds: number | null, now: number, endSeconds: number | null, maxLaps: number): boolean {
  if (player.finishStatus !== 0) return false;
  if (leader.finishStatus === 1) return true;
  if (!leaderOnLastLap(leader, lapSeconds, endSeconds, maxLaps)) return false;
  const lapRace = maxLaps > 1 && leader.totalLaps === maxLaps - 1;
  if (!lapRace && endSeconds !== null && lapSeconds !== null && now < endSeconds
    && endSeconds - leader.lapStartEt > lapSeconds * (1 - CLOSE_CALL)) return false;
  return leader.id === player.id || player.lapStartEt >= leader.lapStartEt
    || (now - leader.lapStartEt > LINE_SETTLE_S && leader.lapDist > player.lapDist);
}

/**
 * "Last lap." for the player (P2, key `last-lap`: on the next straight, never dropped for the P3 calls' budget) once it is known (`playerOnLastLap`), and
 * "Leader on the last lap." as LMU 1.5's race director says it (driver, 2026-12-09: "we dont have the call that the
 * leader has entered the last race"): race only, P3, key `leader-last-lap`, through the overall leader's (place 1, any
 * class) last lap. The leader's pace is the median of its last three laps from its second, taken as it completes each
 * (as the race distance takes them, `LiveSessionTracker`); a new leader starts from its own last lap. Nothing when the player
 * leads, nor when the player's own "Last lap." is proposed, which says it all.
 */
export class LeaderLastLapWatch {
  private session: string | null = null;
  private leaderId: number | null = null;
  /** The leader's completed laps when its last lap time was taken, and its lap times, the newest last. */
  private lapsDone = 0;
  private laps: number[] = [];

  public calls(t: number, cars: readonly LiveFieldCar[], maxLaps: number, snapshot: LiveSnapshot | null): LiveCall[] {
    const session = snapshot?.session;
    const sessionKey = session ? `${snapshot.identity?.layoutKey ?? ''}|${session.sessionCode}|${snapshot.audit?.runId ?? ''}` : null;
    if (sessionKey !== this.session) {
      this.session = sessionKey;
      this.leaderId = null;
      this.lapsDone = 0;
      this.laps = [];
    }
    const leader = cars.find(car => car.place === 1);
    if (!snapshot || !session || session.kind !== 'race' || !leader) return [];
    this.follow(leader);
    if (snapshot.lifecycle !== 'driving' || !session.inRealtime) return [];
    const call = (event: string, text: string, priority: 2 | 3): LiveCall[] => [{ key: [snapshot.identity?.layoutKey, session.sessionCode, snapshot.audit?.runId, event].join('|'),
      text, priority, family: 'clock' }];
    const player = cars.find(car => car.isPlayer);
    const pace = median(this.laps);
    if (player && playerOnLastLap(player, leader, pace, t, session.endSeconds, maxLaps)) return call('last-lap', 'Last lap.', 2);
    if (leader.isPlayer || leader.finishStatus !== 0 || !leaderOnLastLap(leader, pace, session.endSeconds, maxLaps)) return [];
    return call('leader-last-lap', 'Leader on the last lap.', 3);
  }

  /** The leader's last lap time at each lap it completes, from its second; another leader starts from its own last lap. */
  private follow(leader: LiveFieldCar): void {
    const last = leader.totalLaps >= 2 && leader.lastLapTime > 0 ? leader.lastLapTime : null;
    if (leader.id !== this.leaderId) {
      this.leaderId = leader.id;
      this.laps = last === null ? [] : [last];
    } else if (last !== null && leader.totalLaps !== this.lapsDone) {
      this.laps = [...this.laps, last].slice(-PACE_LAPS);
    }
    this.lapsDone = leader.totalLaps;
  }
}
