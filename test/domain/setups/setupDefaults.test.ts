import { describe, expect, it } from 'vitest';
import type { CarSetupDefinition, SetupDefinitionSetting } from '../../../shared/types/cars/setupDefinition.js';
import { defaultSetupRecord, startPositions, trackStartKind, type SetupStartKind } from '../../../shared/domain/setups/setupDefaults.js';
import { rebaseBuilder, setBuilderPosition, startBuilder, type BuilderStart } from '../../../shared/domain/setups/setupBuilder.js';

/** A synthetic setting whose labels read "<prefix><position>". */
const setting = (key: string, count: number, defaultPosition: number | null, prefix = 'P'): SetupDefinitionSetting => ({
  key, count, defaultPosition, labels: Array.from({ length: count }, (_, i) => `${prefix}${i}`), sources: Array.from({ length: count }, () => 'package' as const),
});

const compounds = (key: string) => ({ ...setting(key, 3, 1), labels: ['Soft', 'Medium', 'Hard'] });

describe('defaultSetupRecord', () => {
  it("puts every garage setting at its default (the first without one), never the planned stops or their fuel, symmetric", () => {
    const record = defaultSetupRecord({ settings: [
      setting('VM_REAR_WING', 10, 4, 'W'), setting('VM_FRONT_WING', 1, null, 'F'), setting('VM_NUM_PITSTOPS', 4, 1), setting('VM_PITSTOP_1', 20, 5),
      { ...setting('VM_GEAR_1', 3, 9), labels: ['Short'] },
    ] });
    expect(record).toEqual({ symmetric: true, gears: [], settings: [
      { key: 'VM_FRONT_WING', position: 0, firstPosition: 0, lastPosition: 0, label: 'F0', caption: null },
      // A default past the range is clamped; a position without a text reads its place.
      { key: 'VM_GEAR_1', position: 2, firstPosition: 0, lastPosition: 2, label: '3 of 3', caption: null },
      { key: 'VM_REAR_WING', position: 4, firstPosition: 0, lastPosition: 9, label: 'W4', caption: null },
    ] });
  });

  it("gives each wheel its axle's default compound where the package lists them, as a place in the list", () => {
    const record = defaultSetupRecord({ settings: [compounds('VM_FRONT_TIRE_COMPOUND'), compounds('VM_REAR_TIRE_COMPOUND')] });
    expect(record.settings.filter(entry => entry.key.startsWith('WM_COMPOUND')).map(entry => [entry.key, entry.position, entry.label])).toEqual([
      ['WM_COMPOUND-W_FL', 1, 'Medium'], ['WM_COMPOUND-W_FR', 1, 'Medium'], ['WM_COMPOUND-W_RL', 1, 'Medium'], ['WM_COMPOUND-W_RR', 1, 'Medium'],
    ]);
    // Without the package's list (a label from elsewhere), no wheel compound.
    const seen = { ...compounds('VM_FRONT_TIRE_COMPOUND'), sources: ['seen' as const, 'seen' as const, 'seen' as const] };
    expect(defaultSetupRecord({ settings: [seen] }).settings.map(entry => entry.key)).toEqual(['VM_FRONT_TIRE_COMPOUND']);
  });

  it("names each setting by the game's caption the definition carries, as a driven setup names it", () => {
    const pressure: SetupDefinitionSetting = { key: 'VM_BRAKE_PRESSURE', count: 3, defaultPosition: 1, labels: ['a', 'b', 'c'], sources: ['package', 'package', 'package'], caption: 'Max Pedal Force' };
    expect(defaultSetupRecord({ settings: [pressure] }).settings).toEqual([
      { key: 'VM_BRAKE_PRESSURE', position: 1, firstPosition: 0, lastPosition: 2, label: 'b', caption: 'Max Pedal Force' },
    ]);
  });
});

/** A start as the builder takes it: the record's positions by key. */
const startOf = (definition: Pick<CarSetupDefinition, 'settings' | 'trackDefaults'>, kind: SetupStartKind): BuilderStart => {
  const record = defaultSetupRecord(definition, startPositions(definition, kind));
  return { symmetric: record.symmetric, values: new Map(record.settings.map(entry => [entry.key, { position: entry.position, label: entry.label }])) };
};
const positions = (record: ReturnType<typeof defaultSetupRecord>) => Object.fromEntries(record.settings.map(entry => [entry.key, entry.position]));

describe('a new setup from the track', () => {
  const settings = [setting('VM_REAR_WING', 10, 4, 'W'), setting('VM_FRONT_3RD_SPRING', 5, 2, 'S'), ...['FL', 'FR'].map(wheel => setting(`WM_CAMBER-W_${wheel}`, 20, 10, 'C'))];
  const spa: Pick<CarSetupDefinition, 'settings' | 'trackDefaults'> = { settings, trackDefaults: {
    game: { setup: 'Spa', positions: { VM_REAR_WING: 6 } },
    coachDave: { setup: 'CDA Spa', positions: { VM_REAR_WING: 8, VM_FRONT_3RD_SPRING: 4, 'WM_CAMBER-W_FL': 12 } },
  } };
  const bahrain: Pick<CarSetupDefinition, 'settings' | 'trackDefaults'> = { settings, trackDefaults: { game: { setup: 'Bahrain', positions: { VM_REAR_WING: 2 } }, coachDave: null } };

  it("takes the pick the track has, else the game's setup, else the defaults; the game's until the driver picks", () => {
    expect(trackStartKind(spa, null)).toBe('game');
    expect(trackStartKind(spa, 'coachDave')).toBe('coachDave');
    expect(trackStartKind(spa, 'defaults')).toBe('defaults');
    expect(trackStartKind(bahrain, 'coachDave')).toBe('game');
    expect(trackStartKind({}, 'coachDave')).toBe('defaults');
    expect(trackStartKind({ trackDefaults: { game: null, coachDave: null } }, null)).toBe('defaults');
  });

  it("puts the settings the track setup gives at its positions, the others at their defaults, symmetric only while both sides agree", () => {
    const coachDave = defaultSetupRecord(spa, startPositions(spa, 'coachDave'));
    expect(positions(coachDave)).toEqual({ VM_REAR_WING: 8, VM_FRONT_3RD_SPRING: 4, 'WM_CAMBER-W_FL': 12, 'WM_CAMBER-W_FR': 10 });
    expect(coachDave.symmetric).toBe(false);
    expect(defaultSetupRecord(spa, startPositions(spa, 'game')).symmetric).toBe(true);
    expect(startPositions(spa, 'defaults')).toEqual({});
    expect(startPositions(bahrain, 'coachDave')).toEqual({});
  });

  it('moves the untouched values to another start (another pick, another track) and keeps the ones the driver set', () => {
    const game = startOf(spa, 'game');
    const set = setBuilderPosition(startBuilder(spa, game), spa, 'VM_FRONT_3RD_SPRING', 0);
    expect(rebaseBuilder(set, spa, spa, startOf(spa, 'coachDave')).positions).toMatchObject({ VM_REAR_WING: 8, VM_FRONT_3RD_SPRING: 0, 'WM_CAMBER-W_FL': 12 });
    // On Bahrain the Coach Dave pick falls back to the game's setup there.
    const onBahrain = rebaseBuilder(set, spa, bahrain, startOf(bahrain, trackStartKind(bahrain, 'coachDave')));
    expect(onBahrain.positions).toMatchObject({ VM_REAR_WING: 2, VM_FRONT_3RD_SPRING: 0, 'WM_CAMBER-W_FL': 10 });
  });
});
