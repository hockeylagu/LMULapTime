import type { LiveSnapshot } from '../../../../types/live.js';
import type { LiveFieldCar } from '../../../../types/liveField.js';
import type { LiveCall } from '../liveCalls.js';

/** The leader's laps its pace is taken from: the median of the last three from its second, as the race distance takes them. */
const PACE_LAPS = 3;

const median = (laps: readonly number[]): number | null => {
  if (laps.length === 0) return null;
  const sorted = laps.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/**
 * Whether the overall leader runs its last lap, decided as the player's race "Last lap." is (`computeLapsLeft`, the
 * player as leader): in a timed race the lap is the last when the time left at its line crossing (`endSeconds -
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

/**
 * "Leader on the last lap." as LMU 1.5's race director says it (driver, 2026-12-09: "we dont have the call that the
 * leader has entered the last race"): race only, P3, key `leader-last-lap`, through the overall leader's (place 1, any
 * class) last lap. The leader's pace is the median of its last three laps from its second, taken as it completes each
 * (as the race distance takes them, `LiveSessionTracker`); a new leader starts from its own last lap. Nothing when the player
 * leads, nor when the player's own "Last lap." is proposed (laps left 1), which says it all.
 */
export class LeaderLastLapWatch {
  private session: string | null = null;
  private leaderId: number | null = null;
  /** The leader's completed laps when its last lap time was taken, and its lap times, the newest last. */
  private lapsDone = 0;
  private laps: number[] = [];

  public calls(cars: readonly LiveFieldCar[], maxLaps: number, snapshot: LiveSnapshot | null): LiveCall[] {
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
    if (leader.isPlayer || leader.finishStatus !== 0 || snapshot.lifecycle !== 'driving' || !session.inRealtime
      || snapshot.lapsLeft?.laps === 1 || !leaderOnLastLap(leader, median(this.laps), session.endSeconds, maxLaps)) return [];
    return [{ key: [snapshot.identity?.layoutKey, session.sessionCode, snapshot.audit?.runId, 'leader-last-lap'].join('|'),
      text: 'Leader on the last lap.', priority: 3, family: 'clock' }];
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
