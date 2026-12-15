import { describe, expect, it } from 'vitest';
import { oneOffMistakes } from '../../../shared/domain/cornerAnalysis/oneOffMistakes.js';
import type { OneOffIncident, OneOffLap } from '../../../shared/types/corners/cornerAnalysis.js';

const turns = [0, 1, 2, 3].map(id => ({ id, label: `T${id + 1}` }));
/** A usual lap enters T1 at 5 s, T2 at 15, T3 at 25, T4 at 35 and takes 40 s. */
const USUAL = [5, 15, 25, 35];

let start = 0;
/** A lap taking `extra` s more than usual entering each turn (null: no pass there) and `extraLap` more over the lap. */
function lap(lapNumber: number, extra: Array<number | null> = [0, 0, 0, 0], extraLap = extra.reduce<number>((max, value) => Math.max(max, value ?? 0), 0), changes: Partial<OneOffLap> = {}): OneOffLap {
  const startSec = start;
  start += 40 + extraLap;
  return {
    lapNumber, lapOrdinal: lapNumber - 1, startSec, lapSec: 40 + extraLap, isPitStop: false, isOutLap: false, nonRepresentativeReason: null,
    conditionGroup: 'dry',
    turnEntries: USUAL.flatMap((sec, turnId) => (extra[turnId] === null ? [] : [{ turnId, sec: startSec + sec + (extra[turnId] ?? 0) }])),
    ...changes,
  };
}

/** Laps 2–4 usual, then `laps`. */
function session(...laps: Array<(n: number) => OneOffLap>): OneOffLap[] {
  start = 0;
  return [lap(1, [0, 0, 0, 0], 5), lap(2), lap(3), lap(4), ...laps.map((make, index) => make(index + 5))];
}

const wet = (n: number) => lap(n, [0, 4, 8, 12], 16, { conditionGroup: 'wet' });
const at = (laps: OneOffLap[], lapNumber: number, sec: number) => laps.find(item => item.lapNumber === lapNumber)!.startSec + sec;

describe('oneOffMistakes', () => {
  it('finds a spin whose turn has no pass, from the line to the next turn measured, with the wall hit logged there', () => {
    const laps = session(n => lap(n, [null, 11, 11, 11], 11, { nonRepresentativeReason: 'contact' }));
    const incidents: OneOffIncident[] = [{ sec: at(laps, 5, 4), type: 'wall', forceN: 1246, otherDriver: null }];
    expect(oneOffMistakes(laps, incidents, turns)).toEqual([
      { lapNumber: 5, lapOrdinal: 4, turnIds: [0], turnLabel: 'T1', lossSec: 11, cause: 'wall', otherDriver: null },
    ]);
  });

  it('asks a 2–3 s loss for a logged cause, and takes a 3 s one without', () => {
    const small = session(n => lap(n, [0, 0, 2.5, 2.5]));
    expect(oneOffMistakes(small, [], turns)).toEqual([]);
    // A scrape or a touch is no cause; an off is.
    const touches: OneOffIncident[] = [{ sec: at(small, 5, 27), type: 'wall', forceN: 40, otherDriver: null }, { sec: at(small, 5, 28), type: 'contact', forceN: 90, otherDriver: 'Al' }];
    expect(oneOffMistakes(small, touches, turns)).toEqual([]);
    expect(oneOffMistakes(small, [{ sec: at(small, 5, 27), type: 'offTrack', forceN: null, otherDriver: null }], turns))
      .toMatchObject([{ turnLabel: 'T2', lossSec: 2.5, cause: 'offTrack' }]);
    expect(oneOffMistakes(session(n => lap(n, [0, 0, 3.2, 3.2])), [], turns)).toMatchObject([{ turnLabel: 'T2', cause: null }]);
  });

  it('names the other car in a contact, and the worst cause when several were logged', () => {
    const laps = session(n => lap(n, [0, 0, 0, 4]));
    const incidents: OneOffIncident[] = [
      { sec: at(laps, 5, 30), type: 'offTrack', forceN: null, otherDriver: null },
      { sec: at(laps, 5, 27), type: 'contact', forceN: 502, otherDriver: 'Laszlo' },
    ];
    expect(oneOffMistakes(laps, incidents, turns)).toMatchObject([{ turnLabel: 'T3', cause: 'contact', otherDriver: 'Laszlo' }]);
  });

  it('joins neighbouring stretches that each lost time, and keeps two losses apart on one lap', () => {
    expect(oneOffMistakes(session(n => lap(n, [0, 1.5, 3, 3])), [], turns)).toMatchObject([{ turnIds: [0, 1], turnLabel: 'T1–T2', lossSec: 3 }]);
    const two = oneOffMistakes(session(n => lap(n, [0, 3.5, 3.5, 7])), [], turns);
    expect(two.map(item => [item.turnLabel, item.lossSec])).toEqual([['T1', 3.5], ['T3', 3.5]]);
  });

  it('leaves out a lap slow everywhere, pit and out-laps, and the start', () => {
    // A caution lap: 2 s lost in every stretch, 8 s in all.
    expect(oneOffMistakes(session(n => lap(n, [0, 2, 4, 6], 8)), [], turns)).toEqual([]);
    expect(oneOffMistakes(session(n => lap(n, [0, 0, 5, 5], 5, { isPitStop: true })), [], turns)).toEqual([]);
    expect(oneOffMistakes(session(n => lap(n, [0, 0, 5, 5], 5, { isOutLap: true })), [], turns)).toEqual([]);
    start = 0;
    expect(oneOffMistakes([lap(1, [0, 0, 9, 9]), lap(2), lap(3), lap(4)], [], turns)).toEqual([]);
  });

  it('times a lap against the usual of its own conditions, which needs 3 counted laps', () => {
    // Two wet laps: no wet usual, nothing told.
    expect(oneOffMistakes(session(wet, wet), [], turns)).toEqual([]);
    // Three slow wet laps are the wet usual: none of them is a one-off, the fourth's spin is.
    const laps = session(wet, wet, wet, n => lap(n, [0, 9, 13, 17], 21, { conditionGroup: 'wet', nonRepresentativeReason: 'offPace' }));
    expect(oneOffMistakes(laps, [], turns)).toMatchObject([{ lapNumber: 8, turnLabel: 'T1', lossSec: 5 }]);
  });
});
