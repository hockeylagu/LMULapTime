import { describe, it, expect } from 'vitest';
import {
  projectTrajectoryPoints,
  buildContinuousSvgPath,
  buildClosedSvgPath,
  projectBoundaryPoints,
  computeDispersedCornerMarkers,
  getHeatmapColor,
  computeTrackBoundaryPathD,
  computeGhostPosition,
  computeBaselineDeltaByIdx,
  computePedalMarkerPoints,
  parseViewBox,
  isRunInViewBox,
  isPointInViewBox,
} from '../../../../src/components/replay/map/replayMapUtils.js';
import type { ReplayTrajectoryPoint } from '../../../../shared/types/index.js';
import { getDistancesInReferenceFrame, getTrajectoryDistances } from '../../../../src/utils/lapAlignment.js';

const at = (speedKmh: number) => getHeatmapColor({ x: 0, y: 0, z: 0, speedKmh }, 'speed');

describe('replayMapUtils', () => {
  const mockPoints: ReplayTrajectoryPoint[] = [
    { x: 10, y: 0, z: 20, speedKmh: 80, throttle: 0, brake: 100 },
    { x: 20, y: 0, z: 30, speedKmh: 140, throttle: 50, brake: 0 },
    { x: 30, y: 0, z: 40, speedKmh: 200, throttle: 100, brake: 0 },
  ];

  const mockBounds = { minX: 10, maxX: 30, spanX: 20, minZ: 20, maxZ: 40, spanZ: 20 };

  it('projects 3D telemetry points to 2D SVG points within viewBox', () => {
    const projected = projectTrajectoryPoints(mockPoints, mockBounds, 800, 50);
    expect(projected).toHaveLength(3);
    expect(projected[0].sx).toBe(50);
    expect(projected[2].sx).toBe(750);
    expect(projected[0].idx).toBe(0);
    expect(projected[2].idx).toBe(2);
  });

  it('keeps boundary serialization error below a centimetre in Sarthe-sized bounds', () => {
    const points: Array<[number, number]> = Array.from({ length: 30 }, (_, i) => [123.456 + i * .27, 987.654 - i * .96]);
    const bounds = { minX: 0, minZ: 0, spanX: 2599.647, spanZ: 5451.970 };
    const projected = projectBoundaryPoints(points, bounds, 800, 60);
    const path = buildClosedSvgPath(projected);
    const encoded = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const unitsPerMetre = 680 / bounds.spanZ;
    for (let i = 0; i < points.length; i++) {
      const errorM = Math.hypot(encoded[2 * i] - projected[i].sx, encoded[2 * i + 1] - projected[i].sy) / unitsPerMetre;
      expect(errorM).toBeLessThan(.01);
    }
    expect(path.endsWith(' Z')).toBe(true);
  });

  it('builds continuous SVG path string and handles teleport points', () => {
    const closePoints = [
      { sx: 100, sy: 100, x: 10, y: 0, z: 10 },
      { sx: 110, sy: 110, x: 11, y: 0, z: 11 },
      { sx: 120, sy: 120, x: 12, y: 0, z: 12 },
    ];
    const pathD = buildContinuousSvgPath(closePoints);
    expect(pathD.startsWith('M 100.000 100.000')).toBe(true);
    expect(pathD).toContain('L 110.000 110.000');
    expect(pathD).toContain('L 120.000 120.000');

    // Teleport point creates a new 'M' move segment
    const withTeleport = [...closePoints, { sx: 400, sy: 400, x: 100, z: 100, isTeleport: true }];
    const teleportPath = buildContinuousSvgPath(withTeleport);
    expect(teleportPath.split('M').length - 1).toBe(2);
  });

  it('computes dispersed corner markers with trajectory and pedal clearance', () => {
    const projected = projectTrajectoryPoints(mockPoints, mockBounds, 800, 50);
    const primaryDists = [0, 50, 100];

    // Pedal marker near corner apex
    const pedalMarkers = [{ sx: 400, sy: 420, nx: 0, ny: 1 }];

    const markers = computeDispersedCornerMarkers(
      [{ cornerNumber: 1, minDistM: 50 }],
      primaryDists,
      projected,
      undefined,
      pedalMarkers
    );

    expect(markers).toHaveLength(1);
    expect(markers[0].cornerNumber).toBe(1);

    // Marker position maintains safe clearance from apex (actualSx, actualSy)
    const distToApex = Math.hypot(markers[0].sx - markers[0].actualSx, markers[0].sy - markers[0].actualSy);
    expect(distToApex).toBeGreaterThanOrEqual(30);

    // Marker maintains separation from pedal badge
    const distToPedal = Math.hypot(markers[0].sx - 400, markers[0].sy - (420 + 22));
    expect(distToPedal).toBeGreaterThanOrEqual(25);
  });

  it('returns appropriate heatmap colors for pedal, speed, and delta modes', () => {
    // 100% Brake -> full red rgb(239, 68, 68)
    const brakeColor = getHeatmapColor({ x: 0, y: 0, z: 0, brake: 100, throttle: 0, speedKmh: 100 }, 'pedal');
    expect(brakeColor).toBe('rgb(239, 68, 68)');

    // 100% Throttle -> full green rgb(16, 185, 129)
    const throttleColor = getHeatmapColor({ x: 0, y: 0, z: 0, brake: 0, throttle: 100, speedKmh: 150 }, 'pedal');
    expect(throttleColor).toBe('rgb(16, 185, 129)');

    // Coast point (neither pedal) -> COAST_COLOR
    const coastColor = getHeatmapColor({ x: 0, y: 0, z: 0, brake: 0, throttle: 0, speedKmh: 120 }, 'pedal');
    expect(coastColor).toBe('#475569');

    // Speed mode produces rgb gradient string
    const speedColor = getHeatmapColor({ x: 0, y: 0, z: 0, brake: 0, throttle: 100, speedKmh: 200 }, 'speed');
    expect(speedColor).toMatch(/^rgb\(\d+,\s*\d+,\s*\d+\)$/);

    // Delta mode (gaining time -> green, losing time -> red)
    const gainingColor = getHeatmapColor({ x: 0, y: 0, z: 0, brake: 0, throttle: 100, speedKmh: 200 }, 'delta', -0.6);
    expect(gainingColor).toBe('rgb(16, 185, 129)');

    const losingColor = getHeatmapColor({ x: 0, y: 0, z: 0, brake: 0, throttle: 100, speedKmh: 200 }, 'delta', 0.6);
    expect(losingColor).toBe('rgb(239, 68, 68)');
  });

  it('steps the speed gradient so nearby speeds share a colour (the racing line is drawn per colour run)', () => {
    expect(at(200)).toBe(at(202));
    expect(at(200)).not.toBe(at(215));
  });

  describe('computeTrackBoundaryPathD', () => {
    it('uses centerlineSvgPoints when available', () => {
      const centerline = [{ sx: 10, sy: 20 }, { sx: 30, sy: 40 }];
      const left = [{ sx: 8, sy: 18 }];
      const right = [{ sx: 12, sy: 22 }];
      const result = computeTrackBoundaryPathD(centerline, left, right);
      expect(result).toBe('M 10.000 20.000 L 30.000 40.000 Z');
    });

    it('derives boundary path from midpoints of left and right boundaries when centerline is absent', () => {
      const left = [{ sx: 10, sy: 10 }, { sx: 20, sy: 20 }];
      const right = [{ sx: 30, sy: 10 }, { sx: 40, sy: 20 }];
      const result = computeTrackBoundaryPathD([], left, right);
      expect(result).toBe('M 20.000 10.000 L 30.000 20.000 Z');
    });

    it('falls back to left boundary if right is absent', () => {
      const left = [{ sx: 15, sy: 25 }];
      const result = computeTrackBoundaryPathD([], left, []);
      expect(result).toBe('M 15.000 25.000 Z');
    });

    it('returns undefined if all boundary point arrays are empty', () => {
      const result = computeTrackBoundaryPathD([], [], []);
      expect(result).toBeUndefined();
    });
  });

  describe('computeGhostPosition station-domain matching', () => {
    it('moves the ghost between recorded samples at the requested distance', () => {
      const baseline = [0, 10].map(x => ({ x, y: 0, z: 0, speedKmh: 100 }));
      const ghost = computeGhostPosition([0, 10], baseline, 2.5,
        { minX: 0, minZ: 0, spanX: 10, spanZ: 10 }, 800, 60);
      expect(ghost?.point.x).toBeCloseTo(2.5);
    });
    it('aligns ghost position side-by-side using canonical station rather than divergent odometer distances', () => {
      const primary: ReplayTrajectoryPoint[] = [
        { x: -111.03, y: 0, z: -36.83, stationM: 1.36, distM: 0, timeSec: 0, speedKmh: 320 },
        { x: -113.13, y: 0, z: -39.70, stationM: 4.91, distM: 3.56, timeSec: 0.04, speedKmh: 320 },
      ];
      // Baseline sliced 8 m downstream, shifted laterally across the track width, and extended back
      // to the line by the server (its first sample, station 0).
      const baseline: ReplayTrajectoryPoint[] = [
        { x: -111.07, y: 0, z: -35.11, stationM: 0, distM: 0, timeSec: 375.12, speedKmh: 320 },
        { x: -115.95, y: 0, z: -41.52, stationM: 8.04, distM: 8.06, timeSec: 375.21, speedKmh: 320 },
        { x: -117.03, y: 0, z: -42.94, stationM: 9.82, distM: 9.84, timeSec: 375.23, speedKmh: 321 },
      ];

      const bounds = { minX: -200, maxX: 200, spanX: 400, minZ: -200, maxZ: 200, spanZ: 400 };
      const ghost = computeGhostPosition(
        getDistancesInReferenceFrame(baseline, primary, 5724.1),
        baseline,
        getTrajectoryDistances(primary, 5724.1)[0], // Primary at station 1.36
        bounds,
        800,
        60
      );

      expect(ghost).not.toBeNull();
      // At station 1.36 m the ghost sits between the line and station 8.04 m, side by side with the primary car
      const dist = Math.hypot(primary[0].x - ghost!.point.x, primary[0].z - ghost!.point.z);
      expect(dist).toBeLessThan(3.0);
    });
  });

  describe('computeBaselineDeltaByIdx', () => {
    it('colours each baseline sample with the primary delta at the same distance (primary frame)', () => {
      // Baseline samples at primary-frame distances 9, 21 and 40 m.
      expect(computeBaselineDeltaByIdx([-0.1, -0.2, -0.3], [10, 20, 30], [9, 21, 40])).toEqual([-0.1, -0.2, -0.3]);
      expect(computeBaselineDeltaByIdx(null, [10], [10])).toBeNull();
    });
  });

  describe('computePedalMarkerPoints', () => {
    it('interpolates speed and computes compare deltas for brake, minSpeed, and throttle markers', () => {
      const primaryPts = [
        { x: 0, y: 0, z: 0, speedKmh: 200, sx: 100, sy: 100, idx: 0 },
        { x: 50, y: 0, z: 0, speedKmh: 100, sx: 150, sy: 100, idx: 1 },
        { x: 100, y: 0, z: 0, speedKmh: 140, sx: 200, sy: 100, idx: 2 },
      ];
      const baselinePts = [
        { x: 0, y: 0, z: 0, speedKmh: 190, sx: 100, sy: 104, idx: 0 },
        { x: 50, y: 0, z: 0, speedKmh: 92, sx: 150, sy: 104, idx: 1 },
        { x: 100, y: 0, z: 0, speedKmh: 132, sx: 200, sy: 104, idx: 2 },
      ];
      const dists = [0, 50, 100];
      const markers = computePedalMarkerPoints(
        true,
        [
          { cornerNumber: 1, cornerLabel: 'T1', distM: 25, apexDistM: 50, kind: 'brake', isBaseline: false, isCompareMode: true },
          { cornerNumber: 1, cornerLabel: 'T1', distM: 20, apexDistM: 55, kind: 'brake', isBaseline: true, isCompareMode: true },
          { cornerNumber: 1, cornerLabel: 'T1', distM: 50, apexDistM: 50, kind: 'minSpeed', isBaseline: false, isCompareMode: true },
          { cornerNumber: 1, cornerLabel: 'T1', distM: 55, apexDistM: 55, kind: 'minSpeed', isBaseline: true, isCompareMode: true },
        ],
        dists,
        dists,
        primaryPts,
        baselinePts,
        baselinePts,
      );

      const primaryBrake = markers.find(m => m.kind === 'brake' && !m.isBaseline)!;
      const baselineBrake = markers.find(m => m.kind === 'brake' && m.isBaseline)!;
      const primaryMin = markers.find(m => m.kind === 'minSpeed' && !m.isBaseline)!;
      const baselineMin = markers.find(m => m.kind === 'minSpeed' && m.isBaseline)!;

      expect(primaryBrake.speedKmh).toBe(150);
      expect(baselineBrake.speedKmh).toBe(151);
      expect(primaryBrake.compareDistDeltaM).toBe(5);
      expect(primaryBrake.compareSpeedDeltaKmh).toBe(-1);
      expect(baselineBrake.compareDistDeltaM).toBe(-5);
      expect(baselineBrake.compareSpeedDeltaKmh).toBe(1);

      expect(primaryMin.speedKmh).toBe(100);
      expect(baselineMin.speedKmh).toBe(96);
      expect(primaryMin.compareDistDeltaM).toBe(-5);
      expect(primaryMin.compareSpeedDeltaKmh).toBe(4);
      expect(baselineMin.isStaggered).toBe(true);
    });
  });

  describe('frustum culling helpers', () => {
    it('parses SVG viewBox string with margin ratio', () => {
      const rect = parseViewBox('100 200 400 400', 0.25);
      expect(rect).not.toBeNull();
      // vw = 400 -> margin = 100
      expect(rect!.minX).toBe(0);
      expect(rect!.maxX).toBe(600);
      expect(rect!.minY).toBe(100);
      expect(rect!.maxY).toBe(700);

      // Default margin ratio is 1.2 (wide buffer for hairpins and loops)
      const defaultRect = parseViewBox('100 200 400 400');
      expect(defaultRect!.minX).toBe(-380);
      expect(defaultRect!.maxX).toBe(980);
    });

    it('returns null for invalid or missing viewBox', () => {
      expect(parseViewBox(undefined)).toBeNull();
      expect(parseViewBox('invalid')).toBeNull();
      expect(parseViewBox('100 200 400')).toBeNull();
    });

    it('tests point containment in viewBox rect', () => {
      const rect = { minX: 10, minY: 10, maxX: 100, maxY: 100 };
      expect(isPointInViewBox(50, 50, rect)).toBe(true);
      expect(isPointInViewBox(5, 50, rect)).toBe(false);
      expect(isPointInViewBox(50, 105, rect)).toBe(false);
      expect(isPointInViewBox(50, 50, null)).toBe(true);
    });

    it('tests run intersection with viewBox rect', () => {
      const rect = { minX: 100, minY: 100, maxX: 200, maxY: 200 };
      const insideRun = {
        d: 'M 110 110 L 150 150',
        color: '#fff',
        isHighlighted: false,
        from: 0,
        to: 1,
        minSx: 110,
        maxSx: 150,
        minSy: 110,
        maxSy: 150,
      };
      const outsideRun = {
        d: 'M 10 10 L 50 50',
        color: '#fff',
        isHighlighted: false,
        from: 0,
        to: 1,
        minSx: 10,
        maxSx: 50,
        minSy: 10,
        maxSy: 50,
      };

      expect(isRunInViewBox(insideRun, rect)).toBe(true);
      expect(isRunInViewBox(outsideRun, rect)).toBe(false);
      expect(isRunInViewBox(outsideRun, null)).toBe(true);
    });
  });
});
