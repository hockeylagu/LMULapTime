import { describe, expect, it } from 'vitest';
import { replayDaylightClock } from '../../../shared/domain/scenery/replayDaylightClock.js';

describe('replayDaylightClock', () => {
  it("starts every session at the replay's session start time of day", () => {
    expect(replayDaylightClock('Race', 1260, 30)).toEqual({session: 'race', startMinute: 1260, sessionTimeSec: 30});
    expect(replayDaylightClock('Qualifying', 1245, 234)).toEqual({session: 'qualify', startMinute: 1245, sessionTimeSec: 234});
    expect(replayDaylightClock('Practice', 780, 0)).toEqual({session: 'practice1', startMinute: 780, sessionTimeSec: 0});
    expect(replayDaylightClock('Unknown', 840, 10)).toEqual({session: 'race', startMinute: 840, sessionTimeSec: 10});
  });

  it("leaves the start to the track's session default without a session start (no weather packet)", () => {
    expect(replayDaylightClock('Practice', null, 407)).toEqual({session: 'practice1', startMinute: null, sessionTimeSec: 407});
    expect(replayDaylightClock('Qualifying', undefined, 10)).toEqual({session: 'qualify', startMinute: null, sessionTimeSec: 10});
  });

  it("takes the replay's cloud cover nearest the lap's session time", () => {
    const cover: Array<[number, number]> = [[0, 0.1], [60, 0.4], [120, 0.8]];
    expect(replayDaylightClock('Race', 840, 80, cover).cloudCover).toBe(0.4);
    expect(replayDaylightClock('Race', 840, 500, cover).cloudCover).toBe(0.8);
    expect(replayDaylightClock('Race', 840, 80, []).cloudCover).toBeUndefined();
  });

  it("takes the nearest cloud cells, interpolates the two drifts to the lap's session time (held outside the samples) and keeps the first sample's drifts", () => {
    const field: Array<[number, number, number, string, number]> = [[0, 1, 2, 'a', 0], [100, 2, 4, 'b', 47]], start = {startUpperDrift: 1, startLowerDrift: 2};
    expect(replayDaylightClock('Race', 840, 25, null, field).cloudField).toEqual({cells: 'a', upperDrift: 1.25, lowerDrift: 2.5, ...start});
    expect(replayDaylightClock('Race', 840, 75, null, field).cloudField).toEqual({cells: 'b', upperDrift: 1.75, lowerDrift: 3.5, ...start});
    expect(replayDaylightClock('Race', 840, 500, null, field).cloudField).toEqual({cells: 'b', upperDrift: 2, lowerDrift: 4, ...start});
    expect(replayDaylightClock('Race', 840, -5, null, field).cloudField).toEqual({cells: 'a', upperDrift: 1, lowerDrift: 2, ...start});
    expect(replayDaylightClock('Race', 840, 25, null, [field[0]]).cloudField).toEqual({cells: 'a', upperDrift: 1, lowerDrift: 2, ...start});
    expect(replayDaylightClock('Race', 840, 25, null, []).cloudField).toBeUndefined();
    expect(replayDaylightClock('Race', 840, 25, null, [field[0]], ['01', '03']).cloudField?.variants).toEqual(['01', '03']);
    expect(replayDaylightClock('Race', 840, 25, null, null, null, 'SEBRINGWEC').scene).toBe('sebringwec');
  });

  it('holds the rain of the last weather packet up to the next one', () => {
    const field: Array<[number, number, number, string, number]> = [[0, 1, 2, 'a', 0], [100, 2, 4, 'b', 47]];
    expect([25, 99.9, 100, 500, -5].map(t => replayDaylightClock('Race', 840, t, null, field).rain)).toEqual([0, 0, 47, 47, 0]);
    expect(replayDaylightClock('Race', 840, 25).rain).toBeUndefined();
  });

  it("shows the paint's drops by the mean √(rain / 255) of the last 30 s: built up in 30 s, gone 30 s after the rain stops", () => {
    // Dry from 0, full rain from 100 s, dry again from 200 s.
    const field: Array<[number, number, number, string, number]> = [[0, 0, 0, 'a', 0], [100, 0, 0, 'a', 255], [200, 0, 0, 'a', 0]];
    const drops = (t: number) => replayDaylightClock('Race', 840, t, null, field).paintDrops;
    expect([50, 100, 115, 130, 180, 215, 230, 300].map(t => drops(t))).toEqual([0, 0, 0.5, 1, 1, 0.5, 0, 0]);
    // Steady rain 47: √(47/255) = 0.43 of the map; none before the replay's first packet.
    expect(drops(0)).toBe(0);
    expect(replayDaylightClock('Race', 840, 60, null, [[0, 0, 0, 'a', 47]]).paintDrops).toBeCloseTo(Math.sqrt(47 / 255));
    expect(replayDaylightClock('Race', 840, 15, null, [[0, 0, 0, 'a', 255]]).paintDrops).toBe(0.5);
    expect(replayDaylightClock('Race', 840, 25).paintDrops).toBeUndefined();
  });
});
