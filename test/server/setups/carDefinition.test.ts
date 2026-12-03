import { describe, expect, it } from 'vitest';
import type { SetupDefinition, SetupSetting } from '../../../shared/packageContract/index.js';
import { buildCarDefinition, pickCarDefinitions } from '../../../server/setups/carDefinition.js';
import { definitionSettingKey } from '../../../server/setups/svmNames.js';

const PEUGEOT = 'hyper-peugeot-9x8';
const LEXUS = 'gt3-lexus-rcf-lmgt3';

const setting = (section: string, name: string, count: number | null, def: number | null = 0, labels: SetupSetting['labels'] = []): SetupSetting =>
  ({ section, name, first: count === null ? null : 0, step: count === null ? null : 1, count, default: def, labels });

const definition = (car: string, vehicleIds: string[], settings: SetupSetting[] = [], upgradeLevels: SetupDefinition['upgradeLevels'] = []): SetupDefinition =>
  ({ car, physics: `${car}.hdv`, upgrades: null, vehicleIds, settings, upgradeLevels, trackDefaults: [] });

/** The four ride heights of a track setup: front and rear positions. */
const heightPositions = (front: number, rear: number) => ({ 'FRONTLEFT.RideHeight': front, 'FRONTRIGHT.RideHeight': front, 'REARLEFT.RideHeight': rear, 'REARRIGHT.RideHeight': rear });
const builtOn = (on: SetupDefinition) => buildCarDefinition(LEXUS, { definition: on, otherVehicleIds: 0 }, new Map());

const labelled = (...texts: string[]) => texts.map((text, position) => ({ position, text }));
/** A track-picked level's overrides: both axle compound lists. */
const compounds = (texts: string[]): SetupDefinition['upgradeLevels'][number]['overrides'] => ['FrontTireCompound', 'RearTireCompound']
  .map(name => ({ section: 'GENERAL', name, range: [0, 1, texts.length] as [number, number, number], labels: labelled(...texts) }));

describe('car setup definitions', () => {
  it('gives a car the definition serving most of its vehicle ids, a tie to the first, and counts the ids others serve', () => {
    const older = definition('Older', ['397_23_9X8']);
    const newer = definition('Newer', ['397_24_9X8W', '397_25_9X8W']);
    const lexus = definition('Lexus', ['397_24_LEXUS', 'NOT_A_CAR']);
    const picked = pickCarDefinitions([older, newer, lexus]);
    expect(picked.get(PEUGEOT)).toEqual({ definition: newer, otherVehicleIds: 1 });
    expect(picked.get(LEXUS)).toEqual({ definition: lexus, otherVehicleIds: 0 });
    const tie = pickCarDefinitions([older, definition('Same', ['397_24_9X8W'])]);
    expect(tie.get(PEUGEOT)?.definition.car).toBe('Older');
    expect(picked.size).toBe(2);
  });

  it('names a definition setting by its setup file line: Fender is FenderFlare, a name in another case still matches', () => {
    expect(definitionSettingKey('LEFTFENDER', 'Fender')).toBe('VM_LEFT_FENDER_FLARE');
    expect(definitionSettingKey('CONTROLS', 'HandFrontBrakePress')).toBe('VM_HANDFRONTBRAKE_PRESSURE');
    expect(definitionSettingKey('FRONTRIGHT', 'camber')).toBe('WM_CAMBER-W_FR');
    expect(definitionSettingKey('ENGINE', 'EngineMap')).toBeNull();
    expect(definitionSettingKey('NOSECTION', 'RW')).toBeNull();
  });

  it('keeps every setting with a count and a key, the first of two that share a key, lists the unmapped, clamps the default', () => {
    const built = buildCarDefinition(LEXUS, {
      definition: definition('Lexus', ['397_24_LEXUS'], [
        setting('REARWING', 'RW', 3, 7, [{ position: 0, text: 'Low' }]),
        setting('CONTROLS', 'HandFrontBrakePress', null, null),
        setting('CONTROLS', 'HandfrontBrakePress', 1),
        setting('CONTROLS', 'HandfrontbrakePress', 2),
        setting('ENGINE', 'EngineMap', 1),
        setting('DRIVELINE', 'Gear1UpshiftRPM', 45),
        setting('GENERAL', 'FrontTireCompound', null),
      ], [{ type: 'Aero', level: 'High', index: 1, circuits: null, overrides: [{ section: 'REARWING', name: 'RW', default: 1 }] }]),
      otherVehicleIds: 0,
    }, new Map([['VM_REAR_WING', [{ position: 2, label: 'High', count: 3, caption: null }, { position: 2, label: 'High', count: 3, caption: 'REAR WING' }]]]));
    expect(built.settings).toEqual([
      { key: 'VM_REAR_WING', count: 3, defaultPosition: 2, labels: ['Low', '2 of 3', 'High'], sources: ['package', 'position', 'seen'], caption: 'REAR WING' },
      { key: 'VM_HANDFRONTBRAKE_PRESSURE', count: 1, defaultPosition: 0, labels: ['1 of 1'], sources: ['position'] },
    ]);
    // No setup file writes the upshift revs and no recording carries them: not in the builder.
    expect(built.unmapped).toEqual([{ section: 'ENGINE', name: 'EngineMap' }, { section: 'DRIVELINE', name: 'Gear1UpshiftRPM' }]);
    expect(built).toMatchObject({ carId: LEXUS, source: { car: 'Lexus', physics: 'Lexus.hdv', upgrades: null }, otherVehicleIds: 0 });
    expect(built).not.toHaveProperty('upgrades');
  });

  it("places each setting among the game's own track setups (lowest, highest, here or the Default) and sizes a spring or bar click", () => {
    const bar = { ...setting('FRONTLEFT', 'Spring', 11), first: 100, step: 10 };
    const detached = { ...setting('SUSPENSION', 'FrontAntiSway', 5), first: 0, step: 20 };
    const trackDefaults: SetupDefinition['trackDefaults'] = [
      { kind: 'game', setup: 'Default_Balanced', circuits: null, positions: { 'REARWING.RW': 4 } },
      { kind: 'game', setup: 'Monza_Balanced', circuits: ['monza_gp'], positions: { 'REARWING.RW': 1, 'FRONTLEFT.Spring': 3 } },
      { kind: 'game', setup: 'Portimao_Balanced', circuits: ['portimao_gp'], positions: { 'REARWING.RW': 15 } },
      { kind: 'coachDave', setup: 'CDA_Race_Safe', circuits: ['monza_gp'], positions: { 'REARWING.RW': 0, 'CONTROLS.TractionControlMap': 5 } },
    ];
    const car = { ...definition('Lexus', ['397_24_LEXUS'], [setting('REARWING', 'RW', 10), bar, detached, setting('CONTROLS', 'TractionControlMap', 12)]), trackDefaults };
    const on = (layout: string | null) => new Map(buildCarDefinition(LEXUS, { definition: car, otherVehicleIds: 0 }, new Map(), layout)
      .settings.map(entry => [entry.key, entry]));
    // Past the range is clamped; Coach Dave's setups are not the game's.
    expect(on('monza_gp').get('VM_REAR_WING')?.gameTracks).toEqual({ min: 1, max: 9, here: 1 });
    expect(on('spa_gp').get('VM_REAR_WING')?.gameTracks).toEqual({ min: 1, max: 9, here: 4 });
    expect(on(null).get('VM_REAR_WING')?.gameTracks).toEqual({ min: 1, max: 9, here: null });
    // Set by Monza only: the Default leaves it, so Spa has no position of its own.
    expect(on('spa_gp').get('WM_SPRING-W_FL')?.gameTracks).toEqual({ min: 3, max: 3, here: null });
    expect(on(null).get('VM_TRACTIONCONTROLMAP')).not.toHaveProperty('gameTracks');
    // 10 over the middle of 100..200; a Detached first value is left out: 20 over the middle of 20..80.
    expect(on(null).get('WM_SPRING-W_FL')?.clickPercent).toBe(7);
    expect(on(null).get('VM_FRONT_ANTISWAY')?.clickPercent).toBe(40);
    expect(on(null).get('VM_REAR_WING')?.clickPercent).toBeUndefined();
  });

  it("gives the rake the game's own setups take across tracks, from the heights their labels state", () => {
    const heights = ['FRONTLEFT', 'FRONTRIGHT', 'REARLEFT', 'REARRIGHT'].map(section =>
      setting(section, 'RideHeight', 3, 0, labelled('5.0 cm', '5.5 cm', '6.0 cm')));
    const trackDefaults: SetupDefinition['trackDefaults'] = [
      { kind: 'game', setup: 'Default_Balanced', circuits: null, positions: heightPositions(0, 2) },
      { kind: 'game', setup: 'Monza_Balanced', circuits: ['monza_gp'], positions: heightPositions(1, 1) },
      { kind: 'coachDave', setup: 'CDA_Race_Safe', circuits: ['monza_gp'], positions: heightPositions(2, 0) },
    ];
    expect(builtOn({ ...definition('Lexus', ['397_24_LEXUS'], heights), trackDefaults }).gameRake).toEqual({ min: 0, max: 1 });
    // Heights without a stated unit (the bare places) give none.
    expect(builtOn({ ...definition('Lexus', ['397_24_LEXUS'], heights.map(entry => ({ ...entry, labels: [] }))), trackDefaults })).not.toHaveProperty('gameRake');
  });

  describe('upgrade levels (invented ones)', () => {
    const wing = setting('REARWING', 'RW', 10, 6, [{ position: 0, text: 'P1' }, { position: 1, text: 'P2' }]);
    const compound = setting('GENERAL', 'FrontTireCompound', 2, 0, [{ position: 0, text: 'Soft' }, { position: 1, text: 'Medium' }]);
    const levels: SetupDefinition['upgradeLevels'] = [
      { type: 'Aero', level: 'Low drag', index: 1, circuits: null, overrides: [{ section: 'REARWING', name: 'RW', range: [0, 1, 4], defaultShift: -4, labels: [{ position: 1, text: 'Flat' }] }] },
      { type: 'Aero', level: 'Flat', index: 2, circuits: null, overrides: [{ section: 'REARWING', name: 'RW', default: 0 }] },
      { type: 'Defaults', level: 'Tweak', index: 4, circuits: null, overrides: [{ section: 'REARWING', name: 'RW', default: 9 }] },
      { type: 'Engine', level: 'Map', index: 1, circuits: null, overrides: [{ section: 'ENGINE', name: 'EngineMap', labels: [{ position: 0, text: 'Eco' }] }] },
      { type: 'Tyres', level: 'Dry', index: 0, circuits: null, overrides: [{ section: 'GENERAL', name: 'FrontTireCompound', labels: [{ position: 0, text: 'Soft' }] }] },
      { type: 'Tyres', level: 'Wet', index: 1, circuits: null, overrides: [{ section: 'GENERAL', name: 'FrontTireCompound', range: [0, 1, 3], labels: [{ position: 0, text: 'Medium' }, { position: 2, text: 'Wet' }] }] },
    ];
    const car = definition('Lexus', ['397_24_LEXUS'], [wing, compound, setting('ENGINE', 'EngineMap', 3)], levels);
    const build = (upgradeLevels = levels) => buildCarDefinition(LEXUS, { definition: { ...car, upgradeLevels }, otherVehicleIds: 0 }, new Map());

    it("applies each type's first level: a level 0 the package lists; none for a type whose levels start above 0", () => {
      // Aero lists no level 0: its first level is the base rows, so the wing keeps its range, default and labels.
      expect(build().settings.find(entry => entry.key === 'VM_REAR_WING')).toMatchObject({ count: 10, defaultPosition: 6, labels: expect.arrayContaining(['P1', 'P2', '3 of 10']) as unknown });
      // Tyres' Wet level (index 1) never applies.
      expect(build().settings.find(entry => entry.key === 'VM_FRONT_TIRE_COMPOUND')).toMatchObject({ count: 2, labels: ['Soft', 'Medium'] });
    });

    it('applies a first level as the game reads it: a range replaces the count, a label its position only, a default lowered', () => {
      const aero = levels.filter(level => level.type === 'Aero').map(level => ({ ...level, index: level.index - 1 }));
      expect(build(aero).settings.find(entry => entry.key === 'VM_REAR_WING')).toEqual({ key: 'VM_REAR_WING', count: 4, defaultPosition: 2,
        labels: ['P1', 'Flat', '3 of 4', '4 of 4'], sources: ['package', 'package', 'position', 'position'] });
    });

    it('never applies a type that changes no shown range or label (defaults alone, unmapped lines)', () => {
      const quiet = levels.filter(level => level.type === 'Defaults' || level.type === 'Engine').map(level => ({ ...level, index: 0 }));
      expect(build(quiet).settings.find(entry => entry.key === 'VM_REAR_WING')?.defaultPosition).toBe(6);
    });
  });

  describe('track-picked levels (invented ones)', () => {
    const front = setting('GENERAL', 'FrontTireCompound', 4, 1, labelled('Soft', 'Medium', 'Hard', 'Wet'));
    const rear = setting('GENERAL', 'RearTireCompound', 4, 1, labelled('Soft', 'Medium', 'Hard', 'Wet'));
    const car = definition('Lexus', ['397_24_LEXUS'], [front, rear, setting('REARWING', 'RW', 10, 6)], [
      { type: 'Aero', level: 'Low drag', index: 1, circuits: null, overrides: [{ section: 'REARWING', name: 'RW', range: [0, 1, 4] }] },
      { type: 'Track tyres', level: 'Hot', index: 0, circuits: ['monza_gp', 'spa_gp'], overrides: compounds(['Medium', 'Hard', 'Wet']) },
      { type: 'Track tyres', level: 'Endurance', index: 1, circuits: ['sarthe_full'], overrides: compounds(['Hard', 'Wet']) },
    ]);
    const lists = (layout: string | null, on = car) => buildCarDefinition(LEXUS, { definition: on, otherVehicleIds: 0 }, new Map(), layout)
      .settings.filter(entry => entry.key.endsWith('_TIRE_COMPOUND')).map(entry => [entry.key, entry.labels, entry.defaultPosition]);

    it("applies the level whose circuits name the layout over the base lists; another layout and no layout keep the base", () => {
      expect(lists('spa_gp')).toEqual([['VM_FRONT_TIRE_COMPOUND', ['Medium', 'Hard', 'Wet'], 1], ['VM_REAR_TIRE_COMPOUND', ['Medium', 'Hard', 'Wet'], 1]]);
      // The base default past the track's list is clamped into it.
      expect(lists('sarthe_full')).toEqual([['VM_FRONT_TIRE_COMPOUND', ['Hard', 'Wet'], 1], ['VM_REAR_TIRE_COMPOUND', ['Hard', 'Wet'], 1]]);
      // The garage type's first level (Aero lists no level 0: the base rows) leaves the wing as it is on any layout.
      expect(buildCarDefinition(LEXUS, { definition: car, otherVehicleIds: 0 }, new Map(), 'spa_gp').settings.find(entry => entry.key === 'VM_REAR_WING')?.count).toBe(10);
      const base = [['VM_FRONT_TIRE_COMPOUND', ['Soft', 'Medium', 'Hard', 'Wet'], 1], ['VM_REAR_TIRE_COMPOUND', ['Soft', 'Medium', 'Hard', 'Wet'], 1]];
      expect(lists('sarthe_mulsanne')).toEqual(base);
      expect(lists(null)).toEqual(base);
    });

    it("applies the track's level after the garage types' first levels", () => {
      const garage = { ...car, upgradeLevels: [{ type: 'Tyres', level: 'Dry', index: 0, circuits: null, overrides: compounds(['Soft', 'Medium']) }, ...car.upgradeLevels] };
      expect(lists(null, garage)).toEqual([['VM_FRONT_TIRE_COMPOUND', ['Soft', 'Medium'], 1], ['VM_REAR_TIRE_COMPOUND', ['Soft', 'Medium'], 1]]);
      expect(lists('spa_gp', garage)).toEqual(lists('spa_gp'));
    });
  });
});
