import { describe, expect, it } from 'vitest';
import { cornerNumbering, drivingHabits } from '../../../../src/components/session-detail/debrief/drivingHabits.js';
import { habitGapText } from '../../../../src/components/session-detail/debrief/habitText.js';
import type { LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';
import type { PaceGoal } from '../../../../shared/types/corners/habitFocus.js';
import { analysis, layout, ME } from './debriefFixtures.js';

const numbers = cornerNumbering(layout as unknown as LayoutCorners);
const params = (link: string | null | undefined) => Object.fromEntries(new URLSearchParams((link ?? '').split('?')[1]));
const habitsOf = (changes: Partial<typeof analysis> = {}) => drivingHabits({ ...analysis, ...changes }, ME, numbers);

describe('drivingHabits', () => {
  it('numbers corners from the start of the lap like the lap view', () => {
    expect([3, 5, 9, 7].map(numbers)).toEqual([1, 2, 3, null]);
    expect(cornerNumbering(null)(5)).toBeNull();
  });

  it("shows the 2 focus corners as the engine picked them, each opening against its corner's reference", () => {
    const fallback = { ...analysis.corners[0].reference!, name: 'Dee Reference', sessionId: 'D1' };
    const habits = habitsOf({ corners: [{ ...analysis.corners[0], reference: fallback }, ...analysis.corners.slice(1)] });
    expect(habits.focus.map(row => [row.line, row.rule, row.costSec, row.share, row.pinned, row.slipping])).toEqual([
      ['Carry 4 km/h more through T2', 'overSlowing', 0.2, 1, false, false],
      ['Brake 10 m later into T4', 'brakeEarly', 0.1, 0.75, true, true],
    ]);
    // The speeds to hit and the kind of loss, the one thing to try, and what else was measured.
    expect(habits.focus[0]).toMatchObject({
      name: 'T1–T2', turnId: 2, speedLine: 'Min 96 → 100 km/h', diagnosis: 'tighter arc (80 m radius against 87 m)',
      detail: 'Min 96 km/h, target 100 km/h · tighter arc (80 m radius against 87 m)', doLine: 'Get closer to the inside at the apex of T2',
      tryTitle: 'The target is 1.2 m closer to the inside at the apex than you', pinTurnId: 1,
    });
    expect(habits.focus[0].causes.map(cause => cause.line)).toEqual(['braking 0.4 s longer', '0.2 s more coasting']);
    expect(habits.focus[0].causes[0].explanation).toContain('brake pedal');
    expect(habits.focus[0].causes[1].explanation).toContain('off both pedals');
    // A brake point is its own advice: not said twice.
    expect(habits.focus[1]).toMatchObject({ doLine: 'Brake 10 m later into T4', tryTitle: undefined, causes: [], pinTurnId: 4 });
    // The title is the corner as measured; the map pins the turn the advice is at, and the advice says that turn.
    expect(habits.focus.map(row => [row.name, row.turnId, row.line, row.doLine, row.speedTarget])).toEqual([
      ['T1–T2', 2, 'Carry 4 km/h more through T2', 'Get closer to the inside at the apex of T2', { measure: 'min', kmh: 100, ownKmh: 96 }],
      ['T4', 4, 'Brake 10 m later into T4', 'Brake 10 m later into T4', { measure: 'min', kmh: 100, ownKmh: 96 }],
    ]);
    expect(params(habits.focus[0].link)).toEqual({
      sessionId: 'R1', driverOrdinal: '0', lapOrdinal: '2', baselineSessionId: 'D1', baselineDriverOrdinal: '2', baselineLapOrdinal: '6',
      compareDriver: 'Dee Reference', corner: '2', turnId: '2', view: '2d',
    });
    expect(habits.pinScope).toEqual({ layoutKey: 'test_gp', carClass: 'Hyper' });
    expect(habitsOf({ car: null }).pinScope).toEqual({ layoutKey: 'test_gp', carClass: 'Hyper' });
  });

  it('says so for a pinned corner without a habit, and has no link without a usual lap or a reference', () => {
    const [corner] = analysis.focus.corners;
    const habits = habitsOf({
      corners: [{ ...analysis.corners[0], reference: null }],
      focus: { ...analysis.focus, corners: [{ ...corner, pinned: true, habit: null, costSec: null }, { ...corner, cornerId: 77 }] },
    });
    expect(habits.focus[0]).toMatchObject({ line: 'T1–T2', rule: null, detail: 'No habit named here this session.', doLine: null, speedTarget: null, causes: [], share: null, costSec: null, link: null });
    expect(habits.focus[1]).toMatchObject({ link: null });
    expect(habits.hasReference).toBe(false);
  });

  it.each([[91, 89], [89.1, 89.4]])('keeps the braking advice without a redundant speed target (%s vs %s)', (minKmh, targetMinKmh) => {
    const brake = analysis.focus.corners[1];
    const habit = { ...brake.habit!, speeds: { ...brake.habit!.speeds, minKmh, targetMinKmh } };
    const { focus } = habitsOf({ focus: { ...analysis.focus, corners: [{ ...brake, habit }] } });
    expect(focus[0]).toMatchObject({ doLine: 'Brake 10 m later into T4', speedTarget: null });
  });

  it('keeps speed targets on actionless speed habits and words brakeShorter with "for"', () => {
    const [first] = analysis.focus.corners;
    const noAction = { ...first, habit: { ...first.habit!, action: null } };
    const shorter = { ...first, cornerId: 4, habit: { ...first.habit!, action: { type: 'brakeShorter' as const, gap: 0.4, line: 'Come off the brake 0.4 s sooner' } } };
    const habits = habitsOf({ focus: { ...analysis.focus, corners: [noAction, shorter] } });
    expect(habits.focus[0]).toMatchObject({ doLine: 'Carry 4 km/h more through T2', speedTarget: { measure: 'min', kmh: 100, ownKmh: 96 } });
    expect(habits.focus[1]).toMatchObject({ doLine: 'Come off the brake 0.4 s sooner for T2', speedTarget: { measure: 'min', kmh: 100, ownKmh: 96 } });
  });

  it('shows the gap and the cost then against now, and whether the last try worked', () => {
    const habits = habitsOf();
    expect(habits.earlierSessions).toBe(3);
    expect(habits.progress.map(row => [row.name, row.state, row.costThenSec, row.costNowSec, row.gap, row.tried?.line ?? null])).toEqual([
      ['T1–T2', 'focus', 0.31, 0.2, 'Minimum speed at T2: 7 km/h under → 4 km/h under', 'Last try: you got a little closer to the inside at the apex at T2 · the corner is 0.06 s quicker'],
      ['T7', 'left', 0.15, 0.16, 'Brake point at T7: 12 m early → 2 m early', null],
    ]);
    expect(habits.progress[0].sinceLabel).toBe('Oct 21 Practice');
    // It opens this session's usual lap through the corner against that session's.
    expect(params(habits.progress[0].link)).toEqual({
      sessionId: 'R1', driverOrdinal: '0', lapOrdinal: '2', baselineSessionId: 'P1', baselineDriverOrdinal: '1', baselineLapOrdinal: '5',
      compareDriver: ME, corner: '2', view: '2d',
    });
    expect(habits.progress[1].link).toBeNull();
    // A try the cost did not follow is said as plainly.
    const [row] = analysis.focus.progress;
    const missed = habitsOf({ focus: { ...analysis.focus, progress: [{ ...row, tried: { ...row.tried!, costChangeSec: 0.01, worked: false } }] } });
    expect(missed.progress[0].tried).toEqual({
      worked: false, title: 'Your usual moved 0.8 m closer to the inside at the apex',
      line: 'Last try: you got a little closer to the inside at the apex at T2 · no gain in the corner yet',
    });
    // A try counted in metres or seconds says its number in the line: no tooltip.
    const braked = habitsOf({ focus: { ...analysis.focus, progress: [{ ...row, tried: { ...row.tried!, action: 'brakeLater', did: 'braked 8 m later', moved: 8 } }] } });
    expect(braked.progress[0].tried).toMatchObject({ title: undefined, line: 'Last try: you braked 8 m later at T2 · the corner is 0.06 s quicker' });
  });

  it('words a gap on either side of the target', () => {
    expect(habitGapText('overSlowing', 'km/h', 3)).toBe('3 km/h under');
    expect(habitGapText('exitSpeed', 'km/h', -2)).toBe('2 km/h over');
    expect(habitGapText('brakeEarly', 'm', 11)).toBe('11 m early');
    expect(habitGapText('brakeEarly', 'm', -4)).toBe('4 m late');
    expect(habitGapText('brakesWhereLift', 'points', 40)).toBe('40 points more');
    expect(habitGapText('overSlowing', 'km/h', 0.3)).toBe('level');
  });

  it('puts the session against the next pace level in one line', () => {
    const goal = analysis.goal as PaceGoal;
    expect(habitsOf().goal).toEqual({
      level: 'Good', next: { level: 'Competitive', toFindSec: 0.76 },
      title: 'Your true pace (the average of your 3 fastest clean dry laps) is 102.3% of the benchmark target of this layout and class, 1:35.000: Good. Competitive starts at 101.5%, 1:36.425',
    });
    // Nothing above the top level.
    expect(habitsOf({ goal: { ...goal, percent: 100.3, level: 'Alien', next: null } }).goal).toMatchObject({ level: 'Alien', next: null });
    expect(habitsOf({ goal: null }).goal).toBeNull();
  });

  it('lists the 3 biggest one-offs with what the game logged, each lap against the usual through its corner', () => {
    const { oneOffs } = habitsOf();
    expect(oneOffs.map(item => [item.lapNumber, item.turnLabel, item.lossSec, item.cause?.label ?? null])).toEqual([
      [20, 'T1–T2', 11.14, 'hit the wall'], [9, 'T4', 4.2, 'contact with Dan Other'], [15, 'T2', 3.1, null],
    ]);
    expect(oneOffs[0].cause?.explanation).toBe('A wall hit of at least 300 N.');
    expect(params(oneOffs[0].link)).toMatchObject({ lapOrdinal: '3', baselineDriverOrdinal: '0', baselineLapOrdinal: '2', compareDriver: ME, corner: '2' });
    expect(params(oneOffs[1].link)).toMatchObject({ lapOrdinal: '0', baselineLapOrdinal: '1', corner: '3' });
    // Lap 15 is the usual lap through T1–T2 itself: nothing to compare it with.
    expect(oneOffs[2].link).toBeNull();
  });

  it('lists no one-off when the session had none', () => {
    expect(habitsOf({ oneOffs: [] }).oneOffs).toEqual([]);
  });
});
