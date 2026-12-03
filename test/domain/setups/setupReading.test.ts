import { describe, expect, it } from 'vitest';
import type { SetupDefinitionSetting } from '../../../shared/types/cars/setupDefinition.js';
import { defaultsHere, describeSetupChange, positionDirection, readSetupPhases, setupRake } from '../../../shared/domain/setups/setupReading.js';

/** An invented setting: `count` positions labelled `prefix` + position, unless `labels` are given. */
const setting = (key: string, count: number, prefix: string, extra: Partial<SetupDefinitionSetting> = {}): SetupDefinitionSetting => ({
  key, count, defaultPosition: 0, labels: Array.from({ length: count }, (_, position) => `${prefix}${position}`),
  sources: Array.from({ length: count }, () => 'package' as const), ...extra,
});
/** Ride heights of 5.0 cm and up in 0.1 cm steps. */
const height = (wheel: string, band: { min: number; max: number }) => setting(`WM_RIDEHEIGHT-W_${wheel}`, 30, '', {
  labels: Array.from({ length: 30 }, (_, position) => `${(5 + position / 10).toFixed(1)} cm`), gameTracks: { ...band, here: null },
});

const WING = setting('VM_REAR_WING', 10, 'W', { gameTracks: { min: 2, max: 6, here: 4 } });
const TC = setting('VM_TRACTIONCONTROLMAP', 12, 'TC', { gameTracks: { min: 5, max: 5, here: 5 } });
const CUT = setting('VM_TRACTIONCONTROLPOWERCUTMAP', 12, 'P', { gameTracks: { min: 4, max: 8, here: 6 } });
const REAR_BAR = setting('VM_REAR_ANTISWAY', 5, 'R');
const FRONT_SPRING = setting('WM_SPRING-W_FL', 11, 'S', { clickPercent: 7 });
const HEIGHTS = [height('FL', { min: 0, max: 4 }), height('FR', { min: 0, max: 4 }), height('RL', { min: 10, max: 20 }), height('RR', { min: 10, max: 20 })];
const level = (phases: ReturnType<typeof readSetupPhases>, phase: string) => phases.find(entry => entry.phase === phase)!.level;

describe('setup reading', () => {
  it('reads which way a position grows: hard-first dampers, a balance growing forward and a migration shrinking fall, others rise', () => {
    expect(positionDirection({ key: 'WM_SLOWBUMP-W_RL', labels: ['1 (hard)', '2', '3 (soft)'] })).toBe(-1);
    expect(positionDirection({ key: 'WM_SLOWBUMP-W_RL', labels: ['B41 (soft)', 'B20', 'B1 (hard)'] })).toBe(1);
    expect(positionDirection({ key: 'VM_BRAKE_BALANCE', labels: ['48.0:52.0', '50.0:50.0', '52.0:48.0'] })).toBe(-1);
    expect(positionDirection({ key: 'VM_BRAKE_BALANCE', labels: ['52.0:48.0', '50.0:50.0'] })).toBe(1);
    expect(positionDirection({ key: 'VM_BRAKE_MIGRATION', labels: ['2.5% F', '1.0% F', 'Disabled'] })).toBe(-1);
    expect(positionDirection({ key: 'VM_BRAKE_MIGRATION', labels: ['Disabled', '1.0% F', '2.5% F'] })).toBe(1);
    expect(positionDirection({ key: 'VM_REAR_WING', labels: ['W0', 'W1'] })).toBe(1);
  });

  it("reads each phase against the game's band; the TC maps are one input; a setting on the car's standard does not dilute", () => {
    const definition = { settings: [WING, TC, CUT, REAR_BAR, setting('WM_CAMBER-W_FL', 9, 'C'), setting('VM_DIFF_PRELOAD', 1, 'P')] };
    // The wing at the top of the game's band, the TC map on the car's standard, the power cut in the band's middle, the
    // rear bar at the top of its range; camber and a one-position preload read nothing.
    const phases = readSetupPhases(definition, { VM_REAR_WING: 6, VM_TRACTIONCONTROLMAP: 5, VM_TRACTIONCONTROLPOWERCUTMAP: 6, VM_REAR_ANTISWAY: 4, 'WM_CAMBER-W_FL': 8, VM_DIFF_PRELOAD: 0 });
    expect(phases.map(phase => [phase.phase, phase.level])).toEqual([['entry', 0], ['slow', 1], ['exit', 1], ['fast', -1], ['downforce', 1], ['margin', 0], ['compliance', 1]]);
    expect(phases.find(phase => phase.phase === 'exit')!.drivers).toEqual([
      { key: 'VM_REAR_ANTISWAY', name: 'Rear anti-roll bar', value: 'R4', gameBand: null, here: null, pull: 1, standard: false },
      { key: 'VM_TRACTIONCONTROLMAP', name: 'TC', value: 'TC5 / P6', gameBand: 'TC5 / P4 to P8', here: null, pull: 0, standard: false },
    ]);
    expect(phases.find(phase => phase.phase === 'fast')!.drivers).toEqual([{ key: 'VM_REAR_WING', name: 'Rear wing', value: 'W6', gameBand: 'W2 to W6', here: null, pull: -1, standard: false }]);
    // Within one control too: the TC map on its standard leaves the power cut at the top of the game's band whole.
    const cut = readSetupPhases({ settings: [TC, CUT] }, { VM_TRACTIONCONTROLMAP: 5, VM_TRACTIONCONTROLPOWERCUTMAP: 8 })[2];
    expect([cut.drivers[0].pull, cut.level]).toEqual([-1, -1]);
    // Only a setting on the car's standard: it is listed, the phase reads as the game runs it.
    const standard = readSetupPhases({ settings: [TC] }, { VM_TRACTIONCONTROLMAP: 5 })[2];
    expect([standard.level, standard.drivers[0].standard]).toEqual([0, true]);
    // Moved off the standard it counts: three clicks less TC is livelier on exit, past anything the game runs.
    expect(level(readSetupPhases({ settings: [TC] }, { VM_TRACTIONCONTROLMAP: 2 }), 'exit')).toBe(2);
    expect(readSetupPhases({ settings: [WING] }, { VM_REAR_WING: 0 })[3].drivers[0].pull).toBe(2);
  });

  it("carries the layout's default value into each input, side by side for one control; none for the rake or without a layout", () => {
    // Built for a layout: each setting's default there in words; a setting the game's setups never set has none.
    const here = defaultsHere({ settings: [WING, TC, CUT, REAR_BAR, ...HEIGHTS] });
    expect(here).toEqual({ VM_REAR_WING: 'W4', VM_TRACTIONCONTROLMAP: 'TC5', VM_TRACTIONCONTROLPOWERCUTMAP: 'P6' });
    expect(defaultsHere({ settings: [setting('VM_REAR_WING', 10, 'W', { gameTracks: { min: 2, max: 6, here: null } })] })).toEqual({});
    const phases = readSetupPhases({ settings: [WING, TC, CUT, ...HEIGHTS], gameRake: { min: 0.6, max: 2 } }, { VM_REAR_WING: 6, VM_TRACTIONCONTROLMAP: 5,
      VM_TRACTIONCONTROLPOWERCUTMAP: 6, 'WM_RIDEHEIGHT-W_FL': 2, 'WM_RIDEHEIGHT-W_FR': 2, 'WM_RIDEHEIGHT-W_RL': 15, 'WM_RIDEHEIGHT-W_RR': 15 }, here);
    expect(phases.find(phase => phase.phase === 'exit')!.drivers.map(driver => driver.here)).toEqual(['TC5 / P6']);
    expect(phases.find(phase => phase.phase === 'fast')!.drivers.map(driver => [driver.key, driver.here]))
      .toEqual(expect.arrayContaining([['VM_REAR_WING', 'W4'], ['rake', null]]));
  });

  it('reads ±2 only past the game: any setup inside every band reads at most ±1', () => {
    const definition = { settings: [WING, CUT, REAR_BAR, ...HEIGHTS], gameRake: { min: 0.6, max: 2 } };
    for (const [wing, cut, front, rear] of [[2, 4, 0, 20], [6, 8, 4, 10], [6, 4, 0, 10], [2, 8, 4, 20]]) {
      const positions = { VM_REAR_WING: wing, VM_TRACTIONCONTROLPOWERCUTMAP: cut, VM_REAR_ANTISWAY: 2,
        'WM_RIDEHEIGHT-W_FL': front, 'WM_RIDEHEIGHT-W_FR': front, 'WM_RIDEHEIGHT-W_RL': rear, 'WM_RIDEHEIGHT-W_RR': rear };
      for (const phase of readSetupPhases(definition, positions)) expect(Math.abs(phase.level), phase.phase).toBeLessThanOrEqual(1);
    }
  });

  it('reads fast corners by the rake and the ride height axis by the heights, each axle both wheels', () => {
    const definition = { settings: HEIGHTS, gameRake: { min: 0.6, max: 2 } };
    const at = (front: number, rear: number, right = { front, rear }) => readSetupPhases(definition, {
      'WM_RIDEHEIGHT-W_FL': front, 'WM_RIDEHEIGHT-W_FR': right.front, 'WM_RIDEHEIGHT-W_RL': rear, 'WM_RIDEHEIGHT-W_RR': right.rear });
    expect(setupRake(HEIGHTS, { 'WM_RIDEHEIGHT-W_FL': 2, 'WM_RIDEHEIGHT-W_FR': 4, 'WM_RIDEHEIGHT-W_RL': 15, 'WM_RIDEHEIGHT-W_RR': 15 })).toBe(1.2);
    const middle = at(2, 15);
    expect(middle.find(phase => phase.phase === 'fast')!.drivers).toEqual([{ key: 'rake', name: 'Rake', value: '1.3 cm', gameBand: '0.6 to 2 cm', here: null, pull: 0, standard: false }]);
    expect(middle.find(phase => phase.phase === 'margin')).toMatchObject({ group: 'character', ends: ['Margin', 'Low car'] });
    // Both ends up alike: the rake stays, the margin grows.
    const higher = at(12, 25);
    expect([level(higher, 'fast'), level(higher, 'margin')]).toEqual([0, -2]);
    // A lower nose: more rake, pointier in fast corners.
    expect(level(at(0, 18), 'fast')).toBe(1);
    // The right wheels count as the left do.
    expect(at(2, 15, { front: 2, rear: 20 }).find(phase => phase.phase === 'margin')!.drivers.map(driver => [driver.name, driver.value]))
      .toEqual([['Rear ride height', '6.5 cm / 7.0 cm'], ['Front ride height', '5.2 cm']]);
  });

  it("reads stiffness from springs, bars and each axle's slow dampers as one input", () => {
    const damper = (key: string) => setting(key, 12, '', { labels: Array.from({ length: 12 }, (_, n) => `${n}${n === 0 ? ' (soft)' : n === 11 ? ' (hard)' : ''}`), gameTracks: { min: 3, max: 7, here: null } });
    const settings = [setting('WM_SPRING-W_FL', 9, 'S', { gameTracks: { min: 2, max: 6, here: null } }), damper('WM_SLOWBUMP-W_FL'), damper('WM_SLOWREBOUND-W_FL')];
    const stiffness = readSetupPhases({ settings }, { 'WM_SPRING-W_FL': 4, 'WM_SLOWBUMP-W_FL': 7, 'WM_SLOWREBOUND-W_FL': 11 })
      .find(phase => phase.phase === 'compliance')!;
    // Bump at the top of the game's band, rebound past it (clamped to 2): the front slow dampers read 1.5, the spring 0.
    expect(stiffness.drivers.map(driver => [driver.name, driver.value, driver.pull])).toEqual([['Front slow dampers', '7 / 11 (hard)', 1.5], ['Front spring', 'S4', 0]]);
    expect(stiffness.level).toBe(1);
    expect(describeSetupChange(settings[2], 3, 4)).toBe('Front slow rebound 3 → 4 (stiffer). A sharper, stiffer response.');
  });

  it('says what a change does to each phase it moves, its cost, and how big the clicks are', () => {
    expect(describeSetupChange(WING, 4, 5)).toBe('Rear wing W4 → W5 (more wing). A more planted rear in fast corners; more downforce; less top speed.');
    expect(describeSetupChange(FRONT_SPRING, 3, 1))
      .toBe('Front spring S3 → S1 (softer). More rotation in slow corners; a softer, slower response. Each of the 2 clicks is about 7 % on this car.');
    expect(describeSetupChange({ ...FRONT_SPRING, clickPercent: 5 }, 1, 2)).toMatch(/More push in slow corners; a sharper, stiffer response\. One click is about 5 % on this car\.$/);
    const rearBump = setting('WM_SLOWBUMP-W_RL', 3, '', { labels: ['1 (hard)', '2', '3 (soft)'] });
    expect(describeSetupChange(rearBump, 0, 1)).toBe('Rear slow bump 1 (hard) → 2 (softer). More traction and a calmer rear on exit; a softer, slower response.');
    expect(describeSetupChange(HEIGHTS[0], 3, 1)).toBe('Front ride height 5.3 cm → 5.1 cm (lower front, more rake). More front bite in fast corners, a lighter rear; less margin over kerbs and bumps.');
    // A right wheel moved on its own is named by its wheel.
    expect(describeSetupChange({ ...HEIGHTS[3] }, 10, 11, true)).toMatch(/^Rear right ride height 6\.0 cm → 6\.1 cm \(higher rear, more rake\)\./);
    expect(describeSetupChange(setting('VM_DIFF_PRELOAD', 9, 'N'), 2, 3)).toBe('Diff preload N2 → N3 (more preload). More stable on the brakes and into the turn; more push in slow corners.');
    expect(describeSetupChange(setting('VM_BRAKE_MIGRATION', 3, '', { labels: ['2.5% F', '1.0% F', 'Disabled'] }), 0, 1))
      .toBe('Brake migration 2.5% F → 1.0% F (less migration). Turns in more on the brakes.');
    expect(describeSetupChange(setting('WM_FASTBUMP-W_FL', 9, 'F'), 2, 3)).toBe('Front fast bump F2 → F3. Not part of the setup reading.');
    const balance = setting('VM_BRAKE_BALANCE', 3, '', { labels: ['52.0:48.0', '51.0:49.0', '50.0:50.0'] });
    expect(describeSetupChange(balance, 0, 1)).toBe('Brake balance 52.0:48.0 → 51.0:49.0 (more rearward). A nervous rear when trail braking; straight-line braking stays fine.');
    expect(describeSetupChange(balance, 1, 0)).toBe('Brake balance 51.0:49.0 → 52.0:48.0 (more forward). A calmer rear when trail braking, more push on turn-in.');
    expect(describeSetupChange(WING, 4, 4)).toBeNull();
  });
});
