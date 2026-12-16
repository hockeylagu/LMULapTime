import { describe, it, expect } from 'vitest';
import {
  comparisonConfidence,
  describeCornerEvidence,
  rankDebriefCorners,
} from '../../src/utils/sessionDebrief.js';
import type { CornerSegmentComparison, LapSegmentComparison } from '../../src/utils/cornerAnalysis/types.js';
import type { CornerConsistencyStat } from '../../src/utils/cornerConsistency.js';
import type { ReplayTrajectoryData } from '../../shared/types/index.js';

function corner(cornerNumber: number, primaryTimeSec: number, timeDeltaSec: number, extra: Partial<CornerSegmentComparison> = {}): CornerSegmentComparison {
  return {
    type: 'corner',
    segmentIndex: cornerNumber,
    cornerNumber,
    entryDistM: cornerNumber * 1000,
    exitDistM: cornerNumber * 1000 + 200,
    minDistM: cornerNumber * 1000 + 100,
    lengthM: 200,
    primaryTimeSec,
    timeDeltaSec,
    primaryEntrySpeedKmh: 300,
    baselineEntrySpeedKmh: 300,
    entrySpeedDeltaKmh: 0,
    primaryMinSpeedKmh: 100,
    baselineMinSpeedKmh: 100,
    minSpeedDeltaKmh: 0,
    primaryExitSpeedKmh: 200,
    baselineExitSpeedKmh: 200,
    exitSpeedDeltaKmh: 0,
    primaryBrakingDistM: null,
    baselineBrakingDistM: null,
    brakingPointDeltaM: null,
    primaryThrottleOnDistM: null,
    baselineThrottleOnDistM: null,
    throttleOnDeltaM: null,
    ...extra,
  };
}

/** An official turn's stat timing each of the session's laps (2, 3, ...) through it, placed on the corner's slowest point. */
function lapTimes(cornerNumber: number, times: number[]): CornerConsistencyStat {
  const samples = times.map((value, i) => ({ lapNumber: i + 2, value }));
  return {
    turnId: cornerNumber,
    label: `T${cornerNumber}`,
    title: '',
    apexM: 0,
    lapDistM: cornerNumber * 1000 + 100,
    cornerNumber,
    lapsSampled: samples.length,
    turnInDistM: null,
    time: { count: samples.length, min: 0, max: 0, avg: 0, stdDev: 0, consistencyPct: 0, samples },
    brakingDistM: null,
    throttleOnDistM: null,
    entrySpeedKmh: null,
    apexSpeedKmh: null,
    exitSpeedKmh: null,
  };
}

describe('rankDebriefCorners', () => {
  it('ranks a corner lost on every lap above a bigger loss that happened once', () => {
    // T1: 0.50 s lost on the analysed lap, but only 1 of 4 laps is slower than the reference there.
    // T5: 0.30 s lost, and every lap is slower than the reference there.
    const segments: LapSegmentComparison[] = [corner(1, 12.5, 0.5), corner(5, 28.8, 0.3)];
    const stats = [lapTimes(1, [12.5, 11.95, 11.99, 12.0]), lapTimes(5, [28.8, 28.9, 28.75, 28.85])];

    const ranked = rankDebriefCorners(segments, stats, 1, undefined, { lapNumber: 2 });

    expect(ranked.map(c => c.cornerNumber)).toEqual([5, 1]);
    expect(ranked[0]).toMatchObject({ lapsLosing: 4, lapsSampled: 4, repeatability: 1, priority: 0.3 });
    expect(ranked[1]).toMatchObject({ lapsLosing: 1, lapsSampled: 4, repeatability: 0.25, priority: 0.125 });
  });

  it('leaves out corners that cost less than 0.03 s, or gained time, and keeps the top three', () => {
    const segments = [corner(1, 10, 0.02), corner(2, 10, -0.2), corner(3, 10, 0.4), corner(4, 10, 0.3), corner(6, 10, 0.2), corner(7, 10, 0.1)];

    const ranked = rankDebriefCorners(segments, null, 1);

    expect(ranked.map(c => c.cornerNumber)).toEqual([3, 4, 6]);
  });

  it("names a corner as the layout does, else by its number", () => {
    const ranked = rankDebriefCorners([corner(1, 10, 0.4, { label: 'T1–T2' }), corner(2, 10, 0.3)], null, 1);
    expect(ranked.map(c => c.label)).toEqual(['T1–T2', 'Corner 2']);
  });

  it('uses the analysed lap alone when the session laps were not timed', () => {
    const [only] = rankDebriefCorners([corner(5, 28.8, 0.766)], null, 0.8);

    expect(only).toMatchObject({ lapsLosing: null, lapsSampled: null, repeatability: 1, confidence: 0.8 });
    expect(only.priority).toBeCloseTo(0.6128, 4);
  });

  it('names the corner phase that lost the most time', () => {
    const [ranked] = rankDebriefCorners([
      corner(1, 12, 0.4, {
        phaseTiming: {
          entry: { startDistM: 0, endDistM: 50, timeDeltaSec: 0.05 },
          rotation: { startDistM: 50, endDistM: 100, timeDeltaSec: 0.1 },
          exit: { startDistM: 100, endDistM: 200, timeDeltaSec: 0.25 },
        },
      }),
    ], null, 1);

    expect(ranked.worstPhase).toBe('exit');
  });

  it('describes the corner as the technique lap drives it, and says what it costs against that lap', () => {
    const technique = [corner(1, 12.5, 0.9, { brakingPointDeltaM: -28 })];

    const [ranked] = rankDebriefCorners([corner(1, 12.5, 0.3)], null, 1, undefined, { technique });

    expect(ranked).toMatchObject({ timeLossSec: 0.3, techniqueLossSec: 0.9, evidence: ['Brake 28 m later'] });
    expect(rankDebriefCorners([corner(1, 12.5, 0.3)], null, 1)[0].techniqueLossSec).toBeNull();
  });

  it('applies the 0.030 s shortlist threshold to unrounded deltas including equality', () => {
    const segments = [
      corner(1, 10, 0.029, { rawTimeDeltaSec: 0.029 }),
      corner(2, 10, 0.03, { rawTimeDeltaSec: 0.0296 }),
      corner(3, 10, 0.03, { rawTimeDeltaSec: 0.03 }),
    ];
    const ranked = rankDebriefCorners(segments, null, 1);
    expect(ranked.map(c => c.cornerNumber)).toEqual([3]);
  });

});

describe('describeCornerEvidence', () => {
  it('says what to change for braking, apex, throttle and exit, in the order they happen', () => {
    // Daytona T5 against a faster Peugeot: braked 28 m earlier and was 12 km/h slower at the apex.
    const evidence = describeCornerEvidence(corner(5, 28.8, 0.77, {
      brakingPointDeltaM: -28,
      minSpeedDeltaKmh: -12,
      throttleOnDeltaM: 38,
      exitSpeedDeltaKmh: -2,
    }));

    expect(evidence).toEqual([
      'Brake 28 m later',
      'Carry 12 km/h more to the apex',
      'Full throttle 38 m earlier',
      'Exit 2 km/h faster',
    ]);
  });

  it('turns the other way when the driver overdid it', () => {
    expect(describeCornerEvidence(corner(5, 28.8, 0.4, {
      brakingPointDeltaM: 15,
      minSpeedDeltaKmh: 6,
      throttleOnDeltaM: -20,
      exitSpeedDeltaKmh: 4,
    }))).toEqual([
      'Brake 15 m earlier',
      'Carry 6 km/h less to the apex',
      'Full throttle 20 m later',
      'Exit 4 km/h slower',
    ]);
  });

  it('leaves out differences too small to act on', () => {
    expect(describeCornerEvidence(corner(1, 10, 0.1, { brakingPointDeltaM: 3, minSpeedDeltaKmh: 1, throttleOnDeltaM: -4 }))).toEqual([]);
  });
});

const lap = (source: 'duckdb' | 'vcr', stationSource: 'track' | 'odometer') => ({ source, stationSource }) as ReplayTrajectoryData;

describe('comparisonConfidence', () => {

  it('trusts two 100 Hz laps matched on the track map fully', () => {
    expect(comparisonConfidence(lap('duckdb', 'track'), lap('duckdb', 'track'))).toBe(1);
  });

  it('trusts a replay-only reference lap less, and laps matched by driven distance least', () => {
    expect(comparisonConfidence(lap('duckdb', 'track'), lap('vcr', 'track'))).toBe(0.8);
    expect(comparisonConfidence(lap('duckdb', 'odometer'), lap('vcr', 'track'))).toBe(0.4);
  });
});
