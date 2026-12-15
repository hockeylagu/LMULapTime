import { describe, it, expect } from 'vitest';
import { markNonRepresentativeLaps } from '../../shared/domain/lapRepresentativeness.js';
import { selectCleanLapCandidates } from '../../shared/domain/lapComparison.js';
import type { LapIncident, LapTraffic, NonRepresentativeReason, TrafficCar } from '../../shared/types/index.js';

interface TestLap {
  lapNumber: number;
  lapTime: number | null;
  isValid: boolean;
  isPitStop: boolean;
  isOutLap?: boolean;
  traffic?: LapTraffic;
  nonRepresentativeReason?: NonRepresentativeReason;
}

const contact: LapIncident = { type: 'contact', description: 'Contact with another car (326N)' };
const damage: LapIncident = { type: 'damage', description: 'New front wing damage reported' };
/** An event of the driver's log on a lap. */
const on = (lapNumber: number, event: LapIncident): LapIncident => ({ ...event, lapNumber });
const gt3: TrafficCar = { name: 'Rafael Mendes', carClass: 'GT3', sameClass: false };

const trafficWith = (traffic: Partial<LapTraffic>): LapTraffic => ({
  ahead: null, behind: null, following: false, passed: [], passedBy: [], ...traffic,
});

// Lap times from a 25-lap Hypercar race at Daytona: lap 9 and lap 15 had contact.
const daytonaTimes = [
  106.028, 97.81, 96.222, 96.524, 96.659, 96.168, 96.868, 97.131, 100.358, 97.027, 96.964, 97.126, 96.174,
  96.734, 97.552, 95.961, 96.478, 96.088, 96.061, 95.894, 96.381, 96.155, 96.189, 96.011, 96.134,
];

function lapsFrom(times: Array<number | null>): TestLap[] {
  return times.map((lapTime, i) => ({ lapNumber: i + 1, lapTime, isValid: true, isPitStop: false }));
}

describe('markNonRepresentativeLaps', () => {
  it('marks the slow laps that had contact and leaves the rest of a race alone', () => {
    const laps = lapsFrom(daytonaTimes);
    const incidents = [on(9, contact), on(15, contact)];

    markNonRepresentativeLaps(laps, incidents);

    const marked = laps.filter(l => l.nonRepresentativeReason).map(l => [l.lapNumber, l.nonRepresentativeReason]);
    // Lap 1, the standing start, is already out of flying pace and is not marked.
    expect(marked).toEqual([[9, 'contact'], [15, 'contact']]);
  });

  it('keeps a lap with contact that was still faster than the median', () => {
    const laps = lapsFrom([96.0, 96.0, 96.4, 95.8, 96.2, 96.1]);
    markNonRepresentativeLaps(laps, [on(4, contact)]);

    expect(laps[3].nonRepresentativeReason).toBeUndefined();
  });

  it('treats reported damage like contact', () => {
    const laps = lapsFrom([96.0, 96.0, 96.4, 96.9, 96.2, 96.1]);
    markNonRepresentativeLaps(laps, [on(4, damage)]);

    expect(laps[3].nonRepresentativeReason).toBe('contact');
  });

  it('marks a lap more than 2% off the median as off pace, and one just inside it not at all', () => {
    const laps = lapsFrom([100, 100, 100, 100, 102.1, 101.9]);

    markNonRepresentativeLaps(laps);

    expect(laps[4].nonRepresentativeReason).toBe('offPace');
    expect(laps[5].nonRepresentativeReason).toBeUndefined();
  });

  it('measures the median over racing laps only, ignoring pit and out-laps', () => {
    const laps = lapsFrom([100, 100, 100, 100, 140, 150, 104]);
    laps[4].isPitStop = true;
    laps[5].isOutLap = true;

    markNonRepresentativeLaps(laps);

    expect(laps[4].nonRepresentativeReason).toBeUndefined();
    expect(laps[5].nonRepresentativeReason).toBeUndefined();
    expect(laps[6].nonRepresentativeReason).toBe('offPace');
  });

  it('marks nothing when there are too few racing laps for a median', () => {
    // Lap 1 is the start lap, so only two racing laps remain.
    const laps = lapsFrom([100, 100, 120]);

    markNonRepresentativeLaps(laps);

    expect(laps.some(l => l.nonRepresentativeReason)).toBe(false);
  });

  it('marks a lap more than 0.5% off the median in traffic, and keeps fast or barely-off traffic laps', () => {
    const laps = lapsFrom([100, 100, 100, 100, 100.6, 99.8, 100.4, 100.6]);
    laps[4].traffic = trafficWith({ passed: [gt3] });
    laps[5].traffic = trafficWith({ passed: [gt3] });
    laps[6].traffic = trafficWith({ passedBy: [gt3] });
    laps[7].traffic = trafficWith({ following: true });

    markNonRepresentativeLaps(laps);

    expect(laps[4].nonRepresentativeReason).toBe('traffic');
    expect(laps[5].nonRepresentativeReason).toBeUndefined();
    expect(laps[6].nonRepresentativeReason).toBeUndefined();
    expect(laps[7].nonRepresentativeReason).toBe('traffic');
  });

  it('calls a slow lap with contact contact even when there was traffic too', () => {
    const laps = lapsFrom([100, 100, 100, 100, 104]);
    laps[4].traffic = trafficWith({ passedBy: [gt3] });

    markNonRepresentativeLaps(laps, [on(5, contact)]);

    expect(laps[4].nonRepresentativeReason).toBe('contact');
  });

  it('does not count cars merely nearby on the road as traffic', () => {
    const laps = lapsFrom([100, 100, 100, 100, 100.6]);
    laps[4].traffic = trafficWith({ ahead: { car: gt3, gapSec: 0.4 } });

    markNonRepresentativeLaps(laps);

    expect(laps[4].nonRepresentativeReason).toBeUndefined();
  });

  it('clears a mark left from an earlier pass', () => {
    const laps = lapsFrom([100, 100, 100, 100, 101]);
    laps[4].nonRepresentativeReason = 'offPace';

    markNonRepresentativeLaps(laps);

    expect(laps[4].nonRepresentativeReason).toBeUndefined();
  });

  it('computes the reference median without contact laps so crashes do not inflate the pace baseline', () => {
    // 3 clean laps at 100.0 + 3 slow contact laps at 110.0: all-laps median would be 105.0,
    // hiding a 102.5 off-pace lap; non-contact median is 100.0, so 102.5 is caught as offPace.
    const laps = lapsFrom([115, 100, 100, 100, 110, 110, 110, 102.5]);
    const incidents = [on(5, contact), on(6, contact), on(7, contact)];

    markNonRepresentativeLaps(laps, incidents);

    expect(laps[4].nonRepresentativeReason).toBe('contact');
    expect(laps[7].nonRepresentativeReason).toBe('offPace');
  });

  it('marks the first flying lap of a cold-tyre qualifying stint as warmup when a later lap is faster', () => {
    // Short 2-flying-lap qualifying stint (L1 out-lap, L2 warmup 106.59, L3 push 103.83).
    const shortStint = lapsFrom([null, 106.59, 103.83]);
    shortStint[0].isValid = false;
    markNonRepresentativeLaps(shortStint, [], { coldTyreWarmup: true });
    expect(shortStint[1].nonRepresentativeReason).toBe('warmup');
    expect(shortStint[2].nonRepresentativeReason).toBeUndefined();

    // Multi-stint qualifying: L2 and L6 (after pit + out-lap) are both warmup laps.
    const multiStint = lapsFrom([null, 105.5, 103.8, 103.9, 120, 115, 105.2, 103.7]);
    multiStint[0].isValid = false;
    multiStint[4].isPitStop = true;
    multiStint[5].isOutLap = true;
    markNonRepresentativeLaps(multiStint, [], { coldTyreWarmup: true });
    expect(multiStint[1].nonRepresentativeReason).toBe('warmup');
    expect(multiStint[6].nonRepresentativeReason).toBe('warmup');
    expect(multiStint[2].nonRepresentativeReason).toBeUndefined();
    expect(multiStint[7].nonRepresentativeReason).toBeUndefined();
  });

  it('keeps a cold-tyre first flying lap when it is the fastest or only flying lap, and keeps contact as contact', () => {
    const fastestFirst = lapsFrom([null, 103.5, 104.2]);
    fastestFirst[0].isValid = false;
    markNonRepresentativeLaps(fastestFirst, [], { coldTyreWarmup: true });
    expect(fastestFirst[1].nonRepresentativeReason).toBeUndefined();

    const onlyLap = lapsFrom([null, 106.0]);
    onlyLap[0].isValid = false;
    markNonRepresentativeLaps(onlyLap, [], { coldTyreWarmup: true });
    expect(onlyLap[1].nonRepresentativeReason).toBeUndefined();

    const contactOnL2 = lapsFrom([null, 106.5, 103.8, 103.9, 103.7]);
    contactOnL2[0].isValid = false;
    markNonRepresentativeLaps(contactOnL2, [on(2, contact)], { coldTyreWarmup: true });
    expect(contactOnL2[1].nonRepresentativeReason).toBe('contact');
  });
});

describe('selectCleanLapCandidates with non-representative laps', () => {
  it('leaves out the laps the parser marked', () => {
    const laps = lapsFrom(daytonaTimes);
    const incidents = [on(9, contact), on(15, contact)];
    markNonRepresentativeLaps(laps, incidents);

    const clean = selectCleanLapCandidates(laps).map(l => l.lapNumber);

    expect(clean).not.toContain(9);
    expect(clean).not.toContain(15);
    expect(clean).toHaveLength(22);
  });
});
