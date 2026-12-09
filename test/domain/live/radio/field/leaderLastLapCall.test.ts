import { describe, expect, it } from 'vitest';
import { LeaderLastLapWatch, leaderOnLastLap } from '../../../../../shared/domain/live/radio/field/leaderLastLapCall.js';
import type { LiveFieldCar } from '../../../../../shared/types/liveField.js';
import type { LiveSnapshot } from '../../../../../shared/types/live.js';
import { liveSession, liveSnapshot } from '../../../../helpers/liveSnapshot.js';

const TIMED = 2147483647;
const LAP = 100;

const car = (id: number, patch: Partial<LiveFieldCar> = {}): LiveFieldCar => ({
  id, isPlayer: false, place: id, vehicleClass: 'Hyper', vehicleName: 'Porsche 963 Custom Team 2025 #397', vehFilename: '397_25_963',
  totalLaps: 0, lapStartEt: 0, lastLapTime: 0, sector: 1, lapDist: 0, speed: 50, pathLateral: 0, trackEdge: 6,
  inPits: false, inGarage: false, control: 2, finishStatus: 0, individualPhase: 5, ...patch,
});

const race = (patch: Partial<LiveSnapshot> = {}, session: Parameters<typeof liveSession>[0] = {}) =>
  liveSnapshot({ audit: { runId: 'run', status: 'recording' }, session: liveSession({ endSeconds: 1200, ...session }), ...patch });

/**
 * A race the leader laps in 100 s from t = 0 (the player 5 s behind), read once a second to `to`: when each new call
 * was first proposed.
 */
function run(to: number, options: { playerLeads?: boolean; maxLaps?: number; snapshot?: (t: number) => LiveSnapshot } = {}) {
  const watch = new LeaderLastLapWatch();
  const heard: Array<{ t: number; text: string; key: string; priority: number }> = [];
  for (let t = 1; t <= to; t += 1) {
    const laps = Math.floor(t / LAP);
    const leader = car(1, { isPlayer: options.playerLeads ?? false, totalLaps: laps, lapStartEt: laps * LAP, lastLapTime: laps >= 2 ? LAP : 0 });
    const player = car(2, { isPlayer: true, totalLaps: Math.floor((t - 5) / LAP) });
    const snapshot = options.snapshot?.(t) ?? race({}, { elapsedSeconds: t });
    for (const call of watch.calls([leader, player], options.maxLaps ?? TIMED, snapshot)) {
      if (!heard.some(entry => entry.key === call.key)) heard.push({ t, text: call.text, key: call.key, priority: call.priority });
    }
  }
  return heard;
}

describe("the leader's last lap call", () => {
  it('decides the last lap at the line from the time left and its lap time, or the lap count', () => {
    expect(leaderOnLastLap({ totalLaps: 11, lapStartEt: 1100 }, 100, 1200, TIMED)).toBe(true);
    expect(leaderOnLastLap({ totalLaps: 11, lapStartEt: 1100.5 }, 100, 1200, TIMED)).toBe(true);
    expect(leaderOnLastLap({ totalLaps: 10, lapStartEt: 1000 }, 100, 1200, TIMED)).toBe(false);
    // Past the clock the crossing is the flag, not a last lap.
    expect(leaderOnLastLap({ totalLaps: 12, lapStartEt: 1200 }, 100, 1200, TIMED)).toBe(false);
    expect(leaderOnLastLap({ totalLaps: 11, lapStartEt: 1100 }, null, 1200, TIMED)).toBe(false);
    expect(leaderOnLastLap({ totalLaps: 9, lapStartEt: 900 }, 100, null, 10)).toBe(true);
    expect(leaderOnLastLap({ totalLaps: 8, lapStartEt: 800 }, 100, null, 10)).toBe(false);
  });

  it('says it once as the leader crosses the line with less than a lap left in a timed race', () => {
    // The clock ends at 1200 s: the leader's crossing at 1100 s starts its last lap.
    expect(run(1250)).toEqual([{ t: 1100, text: 'Leader on the last lap.', key: '|10|run|leader-last-lap', priority: 3 }]);
  });

  it('takes the median of the last three laps: one slow lap moves nothing', () => {
    const watch = new LeaderLastLapWatch();
    const at = (laps: number, lastLapTime: number, t: number) => watch.calls([car(1, { totalLaps: laps, lapStartEt: t, lastLapTime }), car(2, { isPlayer: true })],
      TIMED, race({}, { elapsedSeconds: t, endSeconds: 1500 }));
    expect(at(10, 100, 1000)).toEqual([]);
    expect(at(11, 100, 1100)).toEqual([]);
    expect(at(12, 100, 1200)).toEqual([]);
    // A 160 s lap (a stop) to 1360 s, 140 s before the end: the median of 100, 100 and 160 s is 100 s, so not the last lap.
    expect(at(13, 160, 1360)).toEqual([]);
    expect(at(14, 100, 1460).map(call => call.text)).toEqual(['Leader on the last lap.']);
  });

  it('says it in a lap race once the leader has completed all laps but one', () => {
    expect(run(800, { maxLaps: 8, snapshot: t => race({}, { elapsedSeconds: t, endSeconds: 7200 }) }).map(call => call.t)).toEqual([700]);
  });

  it('is silent when the player leads, in qualifying, and once the player has its own last lap', () => {
    expect(run(1250, { playerLeads: true })).toEqual([]);
    expect(run(1250, { snapshot: t => race({}, { elapsedSeconds: t, kind: 'qualifying', sessionCode: 5 }) })).toEqual([]);
    expect(run(1250, { snapshot: t => race({ lapsLeft: { laps: 1, estimated: true } }, { elapsedSeconds: t }) })).toEqual([]);
  });
});
