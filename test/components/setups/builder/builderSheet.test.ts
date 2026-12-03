import { describe, expect, it } from 'vitest';
import { setBuilderCompound, setBuilderPosition, startBuilder } from '../../../../shared/domain/setups/setupBuilder.js';
import { buildBuilderSheet, builderStartOf, visibleBuilderGroups } from '../../../../src/components/setups/builder/builderSheet.js';
import { carRow, setupView } from '../setupViewFixture.js';

const DEFINITION = { settings: [
  { key: 'VM_REAR_WING', count: 30, defaultPosition: 0, labels: Array.from({ length: 30 }, (_, n) => `W${n}`), sources: [] },
  { key: 'VM_REAR_3RD_SPRING', count: 4, defaultPosition: 1, labels: ['A', 'B', 'C', 'D'], sources: [] },
] };

describe('builder sheet', () => {
  it("reads the start's rows in garage order, adds the definition's settings the start lacks, and keeps the rest as readouts", () => {
    const view = setupView(1, { fuel: [carRow('VM_FUEL_LEVEL', 'Fuel', '50.0L', 50, 120, { perRun: true })] });
    const start = builderStartOf(view);
    const groups = buildBuilderSheet(DEFINITION, view, start, startBuilder(DEFINITION, start));
    const rows = groups.flatMap(group => group.rows);
    expect(groups.map(group => group.id)).toEqual(['tyres', 'aerodynamics', 'suspension', 'electronics', 'engine', 'fuel']);
    expect(rows.find(row => row.id === 'VM_REAR_3RD_SPRING')).toMatchObject({ name: 'Rear third spring', editable: true, fromDefault: true, layout: 'single' });
    expect(rows.find(row => row.id === 'VM_FRONT_WING')).toMatchObject({ editable: false, fixed: true, cells: [{ title: 'not adjustable on this car; not changed here' }] });
    expect(rows.find(row => row.id === 'VM_TRACTIONCONTROLMAP')).toMatchObject({ editable: false, fixed: false, perRun: false });
    expect(rows.find(row => row.id === 'VM_FUEL_LEVEL')).toMatchObject({ editable: false, fixed: false, perRun: true });
    expect(rows.find(row => row.id === 'WM_RIDEHEIGHT')).toMatchObject({ layout: 'axles', editable: false });
    const shown = visibleBuilderGroups(groups, { allSettings: false, changesOnly: false }).flatMap(group => group.rows.map(row => row.id));
    expect(shown).not.toContain('VM_FRONT_WING');
    const changed = buildBuilderSheet(DEFINITION, view, start, setBuilderPosition(startBuilder(DEFINITION, start), DEFINITION, 'VM_REAR_WING', 25));
    const wing = changed.flatMap(group => group.rows).find(row => row.id === 'VM_REAR_WING');
    expect(wing?.cells[0]).toMatchObject({ startLabel: '8.8 deg', label: 'W25', steps: 2, changed: true, meter: { index: 25, count: 30, start: 23 } });
    expect(visibleBuilderGroups(changed, { allSettings: true, changesOnly: true }).flatMap(group => group.rows.map(row => row.id))).toEqual(['VM_REAR_WING']);
    // No compound list on the car: the start's square, no wheel editable.
    expect(rows.find(row => row.id === 'WM_COMPOUND')).toMatchObject({ editable: false, keys: [], compound: { editable: [], now: { FL: 'Medium' } } });
  });

  it("makes the compound row a pick per tyre where the car's axle has a compound list", () => {
    const definition = { settings: [{ key: 'VM_REAR_TIRE_COMPOUND', count: 2, defaultPosition: 0, labels: ['Soft', 'Medium'], sources: ['package' as const, 'package' as const] }] };
    const view = setupView(1);
    const start = builderStartOf(view);
    const state = setBuilderCompound(startBuilder(definition, start), definition, 'RL', 0);
    const compound = buildBuilderSheet(definition, view, start, state).flatMap(group => group.rows).find(row => row.id === 'WM_COMPOUND');
    expect(compound).toMatchObject({ editable: true, changed: true, perRun: false, keys: ['WM_COMPOUND-W_RL', 'WM_COMPOUND-W_RR'],
      compound: { editable: ['RL', 'RR'], start: { RL: 'Medium' }, now: { FL: 'Medium', RL: 'Soft', RR: 'Medium' },
        choices: { RL: { names: ['Soft', 'Medium'], chosen: 0 }, RR: { names: ['Soft', 'Medium'], chosen: 1 } } } });
  });

  it("names a row the start lacks by the definition's game caption, marks a bare position, and names the rows the switches hide", () => {
    const definition = { settings: [
      { key: 'VM_BRAKE_PRESSURE', count: 3, defaultPosition: 0, labels: ['1 of 3', '2 of 3', '3 of 3'], sources: ['position' as const, 'position' as const, 'position' as const], caption: 'Max Pedal Force' },
      { key: 'VM_GEAR_2', count: 1, defaultPosition: 0, labels: ['Fixed'], sources: ['package' as const] },
    ] };
    const view = setupView(1);
    const start = builderStartOf(view);
    const groups = buildBuilderSheet(definition, view, start, startBuilder(definition, start));
    const pressure = groups.flatMap(group => group.rows).find(row => row.id === 'VM_BRAKE_PRESSURE');
    expect(pressure).toMatchObject({ name: 'Max pedal force', cells: [{ label: '1 of 3', unlabeled: true }] });
    expect(pressure?.cells[0].title).toMatch(/the game's text for this position is not known yet$/);
    const wing = groups.flatMap(group => group.rows).find(row => row.id === 'VM_REAR_WING');
    expect(wing?.cells[0].unlabeled).toBe(false);
    const visible = visibleBuilderGroups(groups, { allSettings: false, changesOnly: false });
    expect(visible.find(group => group.id === 'aerodynamics')?.hidden).toEqual(['Splitter']);
    expect(visibleBuilderGroups(groups, { allSettings: true, changesOnly: false }).find(group => group.id === 'aerodynamics')?.hidden).toBeUndefined();
  });
});
