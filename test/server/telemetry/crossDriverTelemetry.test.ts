import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  computeLapComparisons,
} from '../../../src/utils/replayComparison.js';
import {
  computeStartFinishOffset,
} from '../../../src/utils/lapAlignment.js';
import { ReplayTrajectoryData, ReplayTrajectoryPoint } from '../../../shared/types/index.js';
import { extractReplayTrajectory } from '../../../server/replay/decode/replayTrajectory.js';
import { enrichTrajectoryWithTrackGeometry } from '../../../server/tracks/serverTrackSync.js';
import { cutLapAtLine } from '../../../server/tracks/lapLineCut.js';
import { LAP_PAIRS, loadLapPair } from '../../utils/lapAlignment/lapPairFixture.js';

const runRealReplayTests = process.env.RUN_REAL_REPLAY_TESTS === '1';
const steamReplaysDir = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Le Mans Ultimate\\UserData\\Replays';

function extractAndEnrichLap(
  filePath: string,
  options: { playerName?: string; driverSlot?: number; lapNumber: number }
): ReplayTrajectoryData {
  const traj = extractReplayTrajectory(filePath, options);
  return enrichTrajectoryWithTrackGeometry(traj, null, null, path.basename(filePath));
}


describe('Cross-Driver Telemetry & Canonical Reference Matching', () => {

  describe('Synthetic Bullet-Proof Cross-Driver Scenarios', () => {
    const trackLengthM = 5000;

    // A lap recorded from `startStationOffsetM` around a circuit, served as the server serves it:
    // put on the start/finish line (server/tracks/lapLineCut.ts), distances measured from there.
    function generateSyntheticLap(
      _driverName: string,
      startStationOffsetM: number, // positive = trimmed after line, negative = trimmed before line
      speedFactor: number, // 1.0 = baseline, 1.02 = 2% faster
      baseTimeSec = 0
    ): ReplayTrajectoryPoint[] {
      const points: ReplayTrajectoryPoint[] = [];
      const numPoints = 500;
      const baseSpeedKmh = 180 * speedFactor;
      const speedMs = (baseSpeedKmh * 1000) / 3600;

      let currentStation = startStationOffsetM;
      let currentTime = baseTimeSec;

      for (let i = 0; i < numPoints; i++) {
        // Wrap station within [0, trackLengthM)
        let st = currentStation;
        while (st < 0) st += trackLengthM;
        while (st >= trackLengthM) st -= trackLengthM;

        points.push({
          x: currentStation,
          y: 0,
          z: 0,
          speedKmh: Math.round(baseSpeedKmh),
          throttle: 100,
          brake: 0,
          steerYaw: 0,
          timeSec: Number(currentTime.toFixed(4)),
          distM: i * 10,
          stationM: Math.round(st * 10) / 10,
        });

        currentStation += 10;
        currentTime += 10 / speedMs;
      }

      const cut = cutLapAtLine(points, points.map(p => p.stationM ?? 0), points.map(() => 0), trackLengthM, 0, points.length - 1);
      return cut.points.map((p, i) => ({ ...p, distM: Number((i === 0 ? 0 : (p.x - cut.points[0].x)).toFixed(2)) }));
    }

    it('Scenario 1: Same session, same driver (Jordan Taylor Lap A vs Lap B with identical pace)', () => {
      // Both laps start near line with slight sample offset (e.g. -2m vs +1m)
      const lapA = generateSyntheticLap('Jordan Taylor', -2, 1.0, 100.0);
      const lapB = generateSyntheticLap('Jordan Taylor', 1, 1.0, 250.0);

      const comparisons = computeLapComparisons(lapA, lapB, trackLengthM);
      expect(comparisons.length).toBe(lapA.length);

      // Both laps are served from the line, where elapsed time is 0 for both: delta must be 0.000s
      const nearSfComp = comparisons.find(c => Math.abs((c.primary.stationM ?? 0)) < 15);
      expect(nearSfComp).toBeDefined();
      expect(Math.abs(nearSfComp!.deltaTimeSec)).toBeLessThanOrEqual(0.005);
    });

    it('Scenario 2: Different session, same driver (Jordan Taylor Session 1 vs Session 2)', () => {
      // Session 1 starts at t=500.0s, Session 2 starts at t=5400.0s (e.g. 1.5h later)
      // Driver was 1% faster in Session 2
      const lapS1 = generateSyntheticLap('Jordan Taylor', -3, 1.0, 500.0);
      const lapS2 = generateSyntheticLap('Jordan Taylor', 2, 1.01, 5400.0);

      const comparisons = computeLapComparisons(lapS2, lapS1, trackLengthM);
      expect(comparisons.length).toBe(lapS2.length);

      // Start/Finish line crossing delta must be 0.000s (no multi-thousand second session offset!)
      expect(comparisons[0].deltaTimeSec).toBeCloseTo(0.0, 2);

      // By mid-lap, the faster driver (lapS2) should show a negative delta (time gain)
      const midComp = comparisons[Math.floor(comparisons.length / 2)];
      expect(midComp.deltaTimeSec).toBeLessThan(0);
    });

    it('Scenario 3: Same session, different driver (Jordan Taylor vs Opponent with different trims)', () => {
      // Jordan Taylor started recording 4m before line (station = -4m)
      // Opponent started recording 6m after line (station = +6m)
      const primaryLap = generateSyntheticLap('Jordan Taylor', -4, 1.0, 10.0);
      const opponentLap = generateSyntheticLap('Opponent Slot 0', 6, 1.0, 8.5);

      const comparisons = computeLapComparisons(primaryLap, opponentLap, trackLengthM);
      expect(comparisons.length).toBe(primaryLap.length);

      // Find node closest to the physical Start/Finish line (station ≈ 0)
      const sfIndex = primaryLap.findIndex(p => (p.stationM ?? 0) >= 0 && (p.stationM ?? 0) < 15);
      expect(sfIndex).toBeGreaterThanOrEqual(0);

      // Delta at Start/Finish line MUST be 0.000s without any initial step/jump
      expect(Math.abs(comparisons[sfIndex].deltaTimeSec)).toBeLessThanOrEqual(0.005);

      // All points should have delta ≈ 0 since both travel at equal speed
      for (let i = sfIndex; i < comparisons.length - 10; i++) {
        expect(Math.abs(comparisons[i].deltaTimeSec)).toBeLessThanOrEqual(0.01);
      }
    });

    it('Scenario 4: Different session, different driver (Jordan Taylor Session A vs Opponent Session B)', () => {
      // Player in Session A (t=2000s), Opponent in Session B (t=7500s)
      const primaryLap = generateSyntheticLap('Jordan Taylor', 1.5, 1.0, 2000.0);
      const opponentLap = generateSyntheticLap('Opponent Slot 3', -5.0, 1.0, 7500.0);

      const comparisons = computeLapComparisons(primaryLap, opponentLap, trackLengthM);
      expect(comparisons.length).toBe(primaryLap.length);

      // At Start/Finish line: delta must be 0.000s
      expect(Math.abs(comparisons[0].deltaTimeSec)).toBeLessThanOrEqual(0.005);
    });
  });

  // Real laps as the server serves them (cut at the line), captured into test/fixtures/replays/
  // so the suite never opens the live cache. Each pair is two drivers of one class in one session.
  describe.skipIf(!process.env.LMU_PERSONAL_FIXTURES)('Private replay lap pairs cross-tests', () => {
    for (const name of LAP_PAIRS) {
      it(`Same session, different driver: ${name} starts both laps on the line with no delta jump`, () => {
        const { primary, baseline, trackLengthM } = loadLapPair(name);
        expect(primary.driverName).not.toBe(baseline.driverName);

        expect(computeStartFinishOffset(primary.points, trackLengthM)).not.toBeNull();
        expect(computeStartFinishOffset(baseline.points, trackLengthM)).not.toBeNull();

        const comparisons = computeLapComparisons(primary.points, baseline.points, trackLengthM);
        expect(comparisons.length).toBe(primary.points.length);
        expect(Math.abs(comparisons[0].deltaTimeSec)).toBeLessThanOrEqual(0.005);
      });
    }
  });

  describe.skipIf(!runRealReplayTests)('Real Binary VCR File Extraction & Cross-Driver Matching (RUN_REAL_REPLAY_TESTS=1)', () => {
    const realPlayerName = process.env.LMU_TEST_PLAYER_NAME ?? 'Jordan Taylor';
    const daytonaR1_4 = path.join(steamReplaysDir, 'Daytona International Speedway Road Course R1 4.Vcr');
    const daytonaR1_5 = path.join(steamReplaysDir, 'Daytona International Speedway Road Course R1 5.Vcr');
    const lagunaR1_4 = path.join(steamReplaysDir, 'WeatherTech Raceway Laguna Seca R1 4.Vcr');
    const lagunaR1_2 = path.join(steamReplaysDir, 'WeatherTech Raceway Laguna Seca R1 2.Vcr');

    it('Scenario 1 (Binary VCR): Same session, same driver (Lap 2 vs Lap 3 from raw Daytona R1 4 .Vcr)', () => {
      if (!fs.existsSync(daytonaR1_4)) return;

      const lap2 = extractAndEnrichLap(daytonaR1_4, { playerName: realPlayerName, lapNumber: 2 });
      const lap3 = extractAndEnrichLap(daytonaR1_4, { playerName: realPlayerName, lapNumber: 3 });

      expect(lap2.pointsCount).toBeGreaterThan(50);
      expect(lap3.pointsCount).toBeGreaterThan(50);
      expect(lap2.trackLengthM).toBeGreaterThan(1000);

      const comparisons = computeLapComparisons(lap3.points, lap2.points, lap3.trackLengthM);
      expect(comparisons.length).toBe(lap3.points.length);

      // Start/Finish line crossing delta must be within ±0.005s (0.000s)
      expect(Math.abs(comparisons[0].deltaTimeSec)).toBeLessThanOrEqual(0.005);
    });

    it('Scenario 2 (Binary VCR): Different session, same driver (raw Daytona R1 4 vs R1 5 .Vcr)', () => {
      if (!fs.existsSync(daytonaR1_4) || !fs.existsSync(daytonaR1_5)) return;

      const r1_4 = extractAndEnrichLap(daytonaR1_4, { playerName: realPlayerName, lapNumber: 2 });
      const r1_5 = extractAndEnrichLap(daytonaR1_5, { playerName: realPlayerName, lapNumber: 2 });

      const comparisons = computeLapComparisons(r1_5.points, r1_4.points, r1_5.trackLengthM);
      expect(comparisons.length).toBe(r1_5.points.length);

      // Start/Finish line crossing delta must be <= 0.005s
      expect(Math.abs(comparisons[0].deltaTimeSec)).toBeLessThanOrEqual(0.005);
    });

    it('Scenario 3 (Binary VCR): Same session, different driver (Player vs Opponent slot 0 in Daytona R1 4 .Vcr)', () => {
      if (!fs.existsSync(daytonaR1_4)) return;

      const primary = extractAndEnrichLap(daytonaR1_4, { playerName: realPlayerName, lapNumber: 2 });
      const opponent = extractAndEnrichLap(daytonaR1_4, { driverSlot: 0, lapNumber: 2 });

      expect(primary.pointsCount).toBeGreaterThan(50);
      expect(opponent.pointsCount).toBeGreaterThan(50);

      const comparisons = computeLapComparisons(primary.points, opponent.points, primary.trackLengthM);
      expect(comparisons.length).toBe(primary.points.length);

      // Eliminates the previously observed +82ms jump at Start/Finish crossing
      expect(Math.abs(comparisons[0].deltaTimeSec)).toBeLessThanOrEqual(0.005);
    });

    it('Scenario 4 (Binary VCR): Different session, different driver (Player R1 4 vs Opponent R1 5)', () => {
      if (!fs.existsSync(daytonaR1_4) || !fs.existsSync(daytonaR1_5)) return;

      const primary = extractAndEnrichLap(daytonaR1_4, { playerName: realPlayerName, lapNumber: 2 });
      const opponent = extractAndEnrichLap(daytonaR1_5, { driverSlot: 0, lapNumber: 2 });

      const comparisons = computeLapComparisons(primary.points, opponent.points, primary.trackLengthM);
      expect(comparisons.length).toBe(primary.points.length);

      // Eliminates the previously observed +111ms jump at Start/Finish crossing
      expect(Math.abs(comparisons[0].deltaTimeSec)).toBeLessThanOrEqual(0.005);
    });

    it('Scenario 5 (Binary VCR Laguna Seca): Real multi-session comparison across Laguna Seca R1 4 vs R1 2', () => {
      if (!fs.existsSync(lagunaR1_4) || !fs.existsSync(lagunaR1_2)) return;

      const lapA = extractAndEnrichLap(lagunaR1_4, { playerName: realPlayerName, lapNumber: 2 });
      const lapB = extractAndEnrichLap(lagunaR1_2, { playerName: realPlayerName, lapNumber: 2 });

      expect(lapA.pointsCount).toBeGreaterThan(50);
      expect(lapB.pointsCount).toBeGreaterThan(50);

      const comparisons = computeLapComparisons(lapA.points, lapB.points, lapA.trackLengthM);
      expect(comparisons.length).toBe(lapA.points.length);

      // S/F line crossing delta must be aligned (<= 0.005s)
      expect(Math.abs(comparisons[0].deltaTimeSec)).toBeLessThanOrEqual(0.005);
    });
  });
});
