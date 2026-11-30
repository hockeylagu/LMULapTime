import { describe, expect, it } from 'vitest';
import { computeLapsLeft, lappingFactor, leaderLapSeconds } from '../../../shared/domain/live/liveLapsLeft.js';
import type { LiveOwnPace } from '../../../shared/domain/live/liveLapsLeft.js';
import { vehicleReading } from '../../helpers/liveReadings.js';
import { VEHICLE_CLASS_OPTIONS } from '../../../shared/domain/vehicleMapping.js';

const race = { kind: 'race' as const, endSeconds: null, elapsedSeconds: 500, gamePhase: 5 };
const timedRace = { ...race, endSeconds: 1200 };

const ownPace = (patch: Partial<LiveOwnPace>): LiveOwnPace => ({ lapSeconds: null, stopSeconds: 0, stopCostSeconds: 0, stopsMade: 0, lapFraction: null, ...patch });

const leaderAt = (lapStartEt: number, estimatedLapTime = 100, extra = {}) =>
  vehicleReading({ id: 1, place: 1, totalLaps: 5, lapStartEt, estimatedLapTime, ...extra });

describe('laps left', () => {
  it.each(VEHICLE_CLASS_OPTIONS.filter(option => option.id !== 'All'))('uses the current player canonical class: $id', ({ id }) => {
    const overallClass = id === 'Hyper' ? 'LMP2' : 'Hyper';
    const overall = vehicleReading({ id: 1, vehicleClass: overallClass, lapStartEt: 2400, estimatedLapTime: 100 });
    const player = vehicleReading({ id: 7, vehicleClass: id, lapStartEt: 2460, estimatedLapTime: 150 });
    const classLeader = vehicleReading({ id: 9, vehicleClass: id, lapStartEt: 2460, estimatedLapTime: 120 });
    expect(computeLapsLeft({ kind: 'race', endSeconds: 3600, elapsedSeconds: 2500, gamePhase: 5 }, player, overall, classLeader)).toEqual({ laps: 10, estimated: true });
  });
  it('times the player by its own pace, the lap in progress by its position and a planned stop by its cost', () => {
    // Le Mans race 2026-10-22 after lap 11: the flag at 2900 + 5 x 213 = 3965 s, the class leader at 210 s a lap.
    const session = { kind: 'race' as const, endSeconds: 3783, elapsedSeconds: 2914, gamePhase: 5 };
    const overall = vehicleReading({ id: 1, vehicleClass: 'Hyper', lapStartEt: 2900, estimatedLapTime: 213 });
    const player = vehicleReading({ id: 7, vehicleClass: 'Hyper', lapStartEt: 2914, estimatedLapTime: 216 });
    const classLeader = vehicleReading({ id: 9, vehicleClass: 'Hyper', lapStartEt: 2800, estimatedLapTime: 210 });
    // The class leader's pace read 6, one too many; the car's own 216 s reads the 5 it ran.
    expect(computeLapsLeft(session, player, overall, classLeader)).toEqual({ laps: 6, estimated: true });
    expect(computeLapsLeft(session, player, overall, classLeader, ownPace({ lapSeconds: 216 }))).toEqual({ laps: 5, estimated: true });
    // At the class leader's pace a planned 27 s stop takes the extra lap off: 1 + ceil((3965 - 3124 - 27) / 210).
    expect(computeLapsLeft(session, player, overall, classLeader, ownPace({ lapSeconds: 210, stopSeconds: 27 }))).toEqual({ laps: 5, estimated: true });
    // Stopped in the lane at 3100 s, 10% round: the next line is at 3289, not 3124.
    expect(computeLapsLeft({ ...session, elapsedSeconds: 3100 }, player, overall, classLeader, ownPace({ lapSeconds: 210, lapFraction: 0.1 })))
      .toEqual({ laps: 5, estimated: true });
    expect(computeLapsLeft({ ...session, elapsedSeconds: 3100 }, player, overall, classLeader, ownPace({ lapSeconds: 210 }))).toEqual({ laps: 6, estimated: true });
  });
  it('times the leader by its last lap when slower than its estimate', () => {
    // Barcelona race 2026-11-12 at 1930.4 s, the player's lap 19 from 1930.35 at 97.6 s; the LMP2 leader on its lap 21
    // from 1850.3 s, estimate 88.6 s, last lap 89.6 s. The clock ended at 1944, the flag fell at 2029.4 and the player
    // crossed at 2028.3: 2 laps left. The estimate put the flag at 2027.5, before the crossing, and read 1.
    const session = { kind: 'race' as const, endSeconds: 1944, elapsedSeconds: 1930.4, gamePhase: 5 };
    const leader = vehicleReading({ id: 1, vehicleClass: 'LMP2', lapStartEt: 1850.3, estimatedLapTime: 88.6, lastLapTime: 89.6 });
    const player = vehicleReading({ id: 7, vehicleClass: 'LMP3', lapStartEt: 1930.35, estimatedLapTime: 96 });
    const own: LiveOwnPace = { lapSeconds: 97.6, stopSeconds: 0, stopCostSeconds: 0, stopsMade: 0, lapFraction: 0 };
    expect(computeLapsLeft(session, player, leader, null, own)).toEqual({ laps: 2, estimated: true });
    // A slow last lap (start, pit or incident) is not its pace: the estimate stands, slowed for lapping the LMP3s (89.9 s,
    // the flag at 2030.2: the 2 run; the 120 s lap would read 1).
    expect(computeLapsLeft(session, player, { ...leader, lastLapTime: 120 }, null, own)).toEqual({ laps: 2, estimated: true });
  });
  it('keeps the leader on its estimate after its start lap', () => {
    // Sebring School race 2026-11-17 (19 laps run) at 201.7 s, just after the player's lap 1: the leader's lap 2 from
    // 195.8 s after a 69.15 s start lap, estimate 64 s, clock end 1327. Its start lap as its pace read 19 left, one too many.
    const session = { kind: 'race' as const, endSeconds: 1327, elapsedSeconds: 201.7, gamePhase: 5 };
    const leader = vehicleReading({ id: 1, vehicleClass: 'GT3', lapStartEt: 195.8, estimatedLapTime: 64, lastLapTime: 69.15, totalLaps: 1 });
    const player = vehicleReading({ id: 7, vehicleClass: 'GT3', lapStartEt: 201.6, estimatedLapTime: 65.5, totalLaps: 1 });
    const own: LiveOwnPace = { lapSeconds: null, stopSeconds: 0, stopCostSeconds: 0, stopsMade: 0, lapFraction: 0.002 };
    expect(computeLapsLeft(session, player, leader, leader, own)).toEqual({ laps: 18, estimated: true });
  });
  it('takes the leader at its last lap when faster than its estimate (Le Mans 2026-11-24: 6 laps run)', () => {
    // On lap 5 from 1165 s: the leader on its lap 5 from 1144.2 s after a 236.84 s lap, its estimate near 243.9 s, clock
    // end 1388. At the estimate it crosses 0.1 s after the clock: one lap left; at its pace it starts another, as it did.
    const session = { kind: 'race' as const, endSeconds: 1388, elapsedSeconds: 1170, gamePhase: 5 };
    const leader = vehicleReading({ id: 1, vehicleClass: 'GT3', lapStartEt: 1144.2, estimatedLapTime: 243.9, lastLapTime: 236.84, totalLaps: 4 });
    const player = vehicleReading({ id: 7, vehicleClass: 'GT3', lapStartEt: 1165, estimatedLapTime: 241.2, totalLaps: 4 });
    const own: LiveOwnPace = { lapSeconds: 241.6, stopSeconds: 0, stopCostSeconds: 0, stopsMade: 0, lapFraction: 0.02 };
    expect(computeLapsLeft(session, player, leader, leader, own)).toEqual({ laps: 2, estimated: true });
  });
  it('delays the flag by the stop the leader still makes', () => {
    // Le Mans race 2026-10-23 on lap 11: the leader on lap 12 from 2501 s at 209.4 s, no stop yet; everyone ran 17.
    const session = { kind: 'race' as const, endSeconds: 3789, elapsedSeconds: 2520, gamePhase: 5 };
    const leader = vehicleReading({ id: 1, vehicleClass: 'Hyper', lapStartEt: 2501, estimatedLapTime: 209.4, pitStops: 0 });
    const player = vehicleReading({ id: 7, vehicleClass: 'Hyper', lapStartEt: 2334, estimatedLapTime: 212, pitStops: 0 });
    const own: LiveOwnPace = { lapSeconds: 212, stopSeconds: 49, stopCostSeconds: 49, stopsMade: 0, lapFraction: 0.88 };
    // Its stop puts the flag at 2501 + 6 x 209.4 + 49 = 3806 s, not 3967 s: laps 11 to 17, not to 18.
    expect(computeLapsLeft(session, player, leader, leader, own)).toEqual({ laps: 7, estimated: true });
    expect(computeLapsLeft(session, player, leader, leader, { ...own, stopCostSeconds: 0 })).toEqual({ laps: 8, estimated: true });
    // Once the leader has stopped as often as the player will, its flag is the bare one again.
    expect(computeLapsLeft(session, player, { ...leader, pitStops: 1 }, leader, own)).toEqual({ laps: 8, estimated: true });
    // The player's stop behind it, the leader's still ahead: its cost still delays the flag.
    expect(computeLapsLeft(session, { ...player, pitStops: 1 }, leader, leader, { ...own, stopSeconds: 0, stopsMade: 1 })).toEqual({ laps: 7, estimated: true });
    // A repair stop (none planned, Sebring race 2026-11-25) is not one the leader makes: the bare flag.
    expect(computeLapsLeft(session, { ...player, pitStops: 1 }, leader, leader, { ...own, stopSeconds: 0 })).toEqual({ laps: 8, estimated: true });
  });
  it('accepts canonical aliases and keeps WEC and ELMS LMP2 separate', () => {
    const overall = vehicleReading({ id: 1, vehicleClass: 'Hyper', lapStartEt: 2400, estimatedLapTime: 100 });
    const player = vehicleReading({ id: 7, vehicleClass: 'LMP2 (ELMS)', lapStartEt: 2460, estimatedLapTime: 150 });
    const leader = vehicleReading({ id: 9, vehicleClass: 'LMP2_ELMS', lapStartEt: 2460, estimatedLapTime: 120 });
    const session = { kind: 'race' as const, endSeconds: 3600, elapsedSeconds: 2500, gamePhase: 5 };
    expect(computeLapsLeft(session, player, overall, leader)).toEqual({ laps: 10, estimated: true });
    expect(computeLapsLeft(session, player, overall, { ...leader, vehicleClass: 'LMP2' })).toEqual({ laps: 8, estimated: true });
  });
  it('uses the overall leader for the flag and GT3-class pace for GT3 laps, without adding laps already lost', () => {
    const session = { kind: 'race' as const, endSeconds: 3600, elapsedSeconds: 2500, gamePhase: 5 };
    const overall = vehicleReading({ id: 1, vehicleClass: 'Hyper', totalLaps: 24, lapStartEt: 2400, estimatedLapTime: 100 });
    const gt3Leader = vehicleReading({ id: 9, vehicleClass: 'GT3', totalLaps: 20, lapStartEt: 2460, estimatedLapTime: 120 });
    const gt3 = vehicleReading({ id: 7, vehicleClass: 'GT3', totalLaps: 18, lapsBehindLeader: 6, lapStartEt: 2460, estimatedLapTime: 150 });
    expect(computeLapsLeft(session, overall, overall)).toEqual({ laps: 12, estimated: true });
    expect(computeLapsLeft(session, gt3, overall, gt3Leader)).toEqual({ laps: 10, estimated: true });
    expect(computeLapsLeft(session, { ...gt3, lapsBehindLeader: 12 }, overall, gt3Leader)).toEqual({ laps: 10, estimated: true });
    expect(computeLapsLeft(session, gt3, overall, { ...gt3Leader, vehicleClass: 'Hyper' })).toEqual({ laps: 8, estimated: true });
    expect(computeLapsLeft(session, { ...gt3, estimatedLapTime: 0 }, overall, gt3Leader)).toEqual({ laps: 10, estimated: true });
    expect(computeLapsLeft(session, gt3, { ...overall, finishStatus: 1 }, gt3Leader)).toEqual({ laps: 1, estimated: false });
  });
  it('counts qualifying laps from the player own lap start and estimate, the lap in progress at the clock end included', () => {
    // The clock ends at 1200 s; laps of 100 s from 950 s: this lap, then the one from 1050 s, which runs past the end.
    const player = vehicleReading({ id: 7, totalLaps: 8, lapStartEt: 950, estimatedLapTime: 100 });
    expect(computeLapsLeft({ ...timedRace, kind: 'qualifying' }, player, null)).toEqual({ laps: 3, estimated: true });
    expect(computeLapsLeft({ ...timedRace, kind: 'qualifying' }, vehicleReading({ id: 7, lapStartEt: 950, estimatedLapTime: 0 }), null)).toBeNull();
  });

  it('counts qualifying laps from now while the player sits in the pits, where the lap start stands still', () => {
    // In the garage at 450 s of 1200: laps of 100 s from now, not from the lap start of 0 s.
    const player = vehicleReading({ id: 7, lapStartEt: 0, estimatedLapTime: 100, inPits: true });
    expect(computeLapsLeft({ ...timedRace, kind: 'qualifying', elapsedSeconds: 450 }, player, null)).toEqual({ laps: 8, estimated: true });
    expect(computeLapsLeft({ ...timedRace, kind: 'qualifying', elapsedSeconds: 450 }, { ...player, inPits: false }, null)).toEqual({ laps: 12, estimated: true });
  });

  it.each([
    ['in the garage at the paused phase, the clock at 0 (seen 2026-10-17)', 9, 0],
    ['in the garage before the session starts', 0, 0],
    ['on the grid during the countdown', 4, 30],
  ])('is null before the race clock runs: %s', (_case, gamePhase, elapsedSeconds) => {
    const leader = vehicleReading({ id: 1, place: 1, lapStartEt: 0, estimatedLapTime: 100 });
    expect(computeLapsLeft({ kind: 'race', endSeconds: 5, elapsedSeconds, gamePhase }, leader, leader)).toBeNull();
    expect(computeLapsLeft({ kind: 'race', endSeconds: 1200, elapsedSeconds: 600, gamePhase: 9 }, leader, leader)).toEqual({ laps: 12, estimated: true });
  });

  it('is null off a race and qualifying, without a player and after the flag', () => {
    const leader = vehicleReading({ id: 1, place: 1, lapStartEt: 0, estimatedLapTime: 100 });
    const player = vehicleReading({ id: 7, totalLaps: 21, lapStartEt: 5 });
    expect(computeLapsLeft(timedRace, player, leader)).toEqual({ laps: 12, estimated: true });
    expect(computeLapsLeft({ ...timedRace, kind: 'practice' }, player, leader)).toBeNull();
    expect(computeLapsLeft(null, player, leader)).toBeNull();
    expect(computeLapsLeft(timedRace, null, leader)).toBeNull();
    expect(computeLapsLeft(timedRace, vehicleReading({ id: 7, finishStatus: 1 }), leader)).toBeNull();
  });

  describe('timed race', () => {
    const player = vehicleReading({ id: 7, place: 3, totalLaps: 4 });

    it('counts the laps the leader still starts before the clock ends plus the one it finishes, as an estimate', () => {
      // The leader's lap began at 1050 and ends at 1150 < 1200: another starts at 1150 and is the last (ends 1250).
      expect(computeLapsLeft(timedRace, vehicleReading({ id: 1, place: 1 }), leaderAt(1050))).toEqual({ laps: 2, estimated: true });
      // 1150 -> 1250 crosses the end: this is the last lap.
      expect(computeLapsLeft(timedRace, vehicleReading({ id: 1, place: 1 }), leaderAt(1150))).toEqual({ laps: 1, estimated: true });
      // The lap ending exactly when the clock ends is the last one.
      expect(computeLapsLeft(timedRace, vehicleReading({ id: 1, place: 1 }), leaderAt(1100))).toEqual({ laps: 1, estimated: true });
      expect(computeLapsLeft(timedRace, vehicleReading({ id: 1, place: 1 }), leaderAt(0, 100))).toEqual({ laps: 12, estimated: true });
    });

    it('counts the crossings a car still makes up to the leader flag, however many laps it is down', () => {
      // The leader started its lap at 10: 12 laps left, the flag at 10 + 12 * 100 = 1210.
      // A lapped car just behind it on the road, at the same pace, still runs 12 laps.
      expect(computeLapsLeft(timedRace, { ...player, lapsBehindLeader: 1, lapStartEt: 15 }, leaderAt(10))).toEqual({ laps: 12, estimated: true });
      // A lapped car just ahead of it on the road crosses the line before the flag and runs one more.
      expect(computeLapsLeft(timedRace, { ...player, lapsBehindLeader: 1, lapStartEt: 5 }, leaderAt(10))).toEqual({ laps: 13, estimated: true });
      // A slower car runs fewer: (1210 - 10) / 120 = 10.
      expect(computeLapsLeft(timedRace, { ...player, lapsBehindLeader: 2, lapStartEt: 10, estimatedLapTime: 120 }, leaderAt(10))).toEqual({ laps: 10, estimated: true });
      // Never under the lap in progress.
      expect(computeLapsLeft(timedRace, { ...player, lapStartEt: 1250 }, leaderAt(1150))).toEqual({ laps: 1, estimated: true });
    });

    it('is null for a car behind the leader without its own lap start or estimate', () => {
      expect(computeLapsLeft(timedRace, { ...player, lapStartEt: -1 }, leaderAt(0))).toBeNull();
      expect(computeLapsLeft(timedRace, { ...player, estimatedLapTime: 0 }, leaderAt(0))).toBeNull();
    });

    it('is exactly one lap for a car still running once the leader has the flag', () => {
      expect(computeLapsLeft(timedRace, player, leaderAt(1500, 100, { finishStatus: 1 }))).toEqual({ laps: 1, estimated: false });
    });

    it('is null without a timed end, a leader, a lap start or a lap time estimate', () => {
      expect(computeLapsLeft(race, player, leaderAt(0))).toBeNull();
      expect(computeLapsLeft(timedRace, player, null)).toBeNull();
      expect(computeLapsLeft(timedRace, player, leaderAt(-1))).toBeNull();
      expect(computeLapsLeft(timedRace, player, leaderAt(0, -1))).toBeNull();
      expect(computeLapsLeft(timedRace, player, leaderAt(0, 0))).toBeNull();
      expect(computeLapsLeft(timedRace, player, leaderAt(Number.NaN))).toBeNull();
    });

    it('is null when the leader started its lap after the clock ended', () => {
      expect(computeLapsLeft(timedRace, player, leaderAt(1300))).toBeNull();
    });
  });
});

describe('leader pace', () => {
  const own: LiveOwnPace = { lapSeconds: 133, stopSeconds: 0, stopCostSeconds: 0, stopsMade: 0, lapFraction: 0 };
  it('takes the qualifying pole before the leader\'s second lap when faster than the estimate (Spa race 2026-11-26)', () => {
    // At the green: the leader's estimate 133.81 s, the same for every car all race; pole 131.19 s, laps of 131.4-131.9 s.
    const session = { kind: 'race' as const, endSeconds: 1334, elapsedSeconds: 134, gamePhase: 5 };
    const leader = vehicleReading({ id: 1, totalLaps: 0, lapStartEt: 133.9, estimatedLapTime: 133.81 });
    const player = vehicleReading({ id: 3, totalLaps: 0, lapStartEt: 134, estimatedLapTime: 133.81 });
    const start = { ...own, lapSeconds: null };
    // The estimate: 9 laps; the pole: the flag at 133.9 + 10 x 131.19 = 1445.8 s, 10 laps, as run.
    expect(computeLapsLeft(session, player, leader, leader, start)).toEqual({ laps: 9, estimated: true });
    expect(computeLapsLeft(session, player, leader, leader, start, { laps: [], poleSeconds: 131.19 })).toEqual({ laps: 10, estimated: true });
    // A pole slower than the estimate is not taken.
    expect(computeLapsLeft(session, player, leader, leader, start, { laps: [], poleSeconds: 135 })).toEqual({ laps: 9, estimated: true });
  });

  it('takes the median of the leader\'s last three laps, not one slow lap (Spa race 2026-11-26, second event)', () => {
    // Lap 4: the leader from 662.1 s after 131.84, 131.59 and 133.3 s, the clock ending at 1328 s; it crossed at 1319.0 s.
    const session = { kind: 'race' as const, endSeconds: 1328, elapsedSeconds: 668, gamePhase: 5 };
    const leader = vehicleReading({ id: 7, totalLaps: 4, lapStartEt: 662.1, estimatedLapTime: 133.81, lastLapTime: 133.3 });
    const player = vehicleReading({ id: 3, totalLaps: 4, lapStartEt: 668, estimatedLapTime: 133.81 });
    // The last lap alone: 662.1 + 5 x 133.3 = 1328.6 s, past the clock, so 9 in all; the median: 6 left, 10 in all, as run.
    expect(computeLapsLeft(session, player, leader, null, own)).toEqual({ laps: 5, estimated: true });
    expect(computeLapsLeft(session, player, leader, null, own, { laps: [131.84, 131.59, 133.3], poleSeconds: 131.37 }))
      .toEqual({ laps: 6, estimated: true });
  });

  it('times a leader of a faster class slower than its laps, for lapping (Spa race 2026-11-30: 17 read to lap 5, 18 run)', () => {
    // At 612.8 s the player starts lap 4 (3 done) at 142.74 s a lap; the Hypercar leader on its lap 4 from 528.6 s after
    // a 121.66 s lap, the clock ending at 2558.6. Its pace alone puts the flag at 2596.8 s: 14 left. Its race ran 123.5 s.
    const session = { kind: 'race' as const, endSeconds: 2558.6, elapsedSeconds: 612.8, gamePhase: 5 };
    const leader = vehicleReading({ id: 1, vehicleClass: 'Hyper', totalLaps: 3, lapStartEt: 528.6, estimatedLapTime: 141.8, lastLapTime: 121.66 });
    const player = vehicleReading({ id: 7, vehicleClass: 'GT3', totalLaps: 3, lapStartEt: 612.8, estimatedLapTime: 141.8 });
    const gt3: LiveOwnPace = { lapSeconds: 142.74, stopSeconds: 0, stopCostSeconds: 0, stopsMade: 0, lapFraction: 0 };
    const pace = { laps: [121.66], poleSeconds: 120.47 };
    // x 1.015, 123.48 s: the flag at 2627.8 s, 15 left: the 18 run.
    expect(computeLapsLeft(session, player, leader, null, gt3, pace)).toEqual({ laps: 15, estimated: true });
    expect(lappingFactor(player, leader)).toBe(1.015);
    // A leader of the player's class laps nobody: its pace alone.
    expect(computeLapsLeft(session, player, { ...leader, vehicleClass: 'GT3' }, null, gt3, pace)).toEqual({ laps: 14, estimated: true });
  });

  it("reads the leader's laps against the pole when the estimate is far slower (Spa race 2026-11-28, Hypercar leader)", () => {
    // Online every car's estimate is the player's 141.75 s; the Hypercar leader lapped in 121-125 s, pole 120.36 s.
    const leader = vehicleReading({ id: 1, vehicleClass: 'Hyper', totalLaps: 11, estimatedLapTime: 141.75 });
    expect(leaderLapSeconds(leader, [121.38, 121.38, 121.58], 120.36)).toBe(121.38);
    // An in-lap or a stop lap is still set aside, and without a pole the estimate stays the reference.
    expect(leaderLapSeconds(leader, [121.38, 150.2], 120.36)).toBe(121.38);
    expect(leaderLapSeconds(leader, [121.38], null)).toBe(141.75);
  });
});
