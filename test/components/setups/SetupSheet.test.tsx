import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CarSetupView, SetupValue } from '../../../shared/types/cars/carSetup.js';
import { SetupSheet, splitPanes } from '../../../src/components/setups/SetupSheet.js';
import { SetupSheetSwitches } from '../../../src/components/setups/SetupSheetSwitches.js';
import { setupViewValues } from '../../../shared/domain/setups/setupView.js';
import { carRow, setupView, value, wheelRow } from './setupViewFixture.js';

/** The sheet with its switches, as a card wires them. */
function Sheet({ setups, perRunApart = false, kinds, freeKeys }: {
  setups: CarSetupView[]; perRunApart?: boolean; kinds?: Array<'driven' | 'file' | 'saved'>; freeKeys?: Array<string[] | null>;
}) {
  const [showFixed, setShowFixed] = useState(false);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  return (
    <>
      <SetupSheetSwitches showFixed={showFixed} onShowFixed={setShowFixed} differencesOnly={differencesOnly}
        onDifferencesOnly={setups.length === 2 ? setDifferencesOnly : undefined} />
      <SetupSheet setups={setups} showFixed={showFixed} differencesOnly={differencesOnly} perRunApart={perRunApart} kinds={kinds} freeKeys={freeKeys} />
    </>
  );
}

/** The free settings of a session that locked the given settings of a view. */
const freeBut = (view: CarSetupView, ...locked: string[]) => [...setupViewValues(view).keys()].filter(key => !locked.includes(key));

const group = (id: string, rows: number) => ({ id, name: id, rows: Array.from({ length: rows }, (_, index) => ({ id: `${id}${index}` })) }) as never;
const ids = (panes: Array<Array<{ id: string }>>) => panes.map(pane => pane.map(entry => entry.id));
const rowNamed = (name: string) => screen.getAllByTestId('setup-row').find(row => within(row).getByRole('rowheader').textContent?.endsWith(name));
/** A value whose range is not known, as a setup file's setting no driven setup has. */
const unknown = (key: string, label: string): SetupValue => ({ key, label, position: 3, firstPosition: null, lastPosition: null });
/** A rear ride height one position under the fixture's. */
const lowerRear = (wheel: 'RL' | 'RR') => value(`WM_RIDEHEIGHT-W_${wheel}`, '7.0 cm', 0, 40);
const rowNames = () => screen.getAllByTestId('setup-row').map(row => within(row).getByRole('rowheader').textContent?.replace('Differs: ', ''));

describe('SetupSheet', () => {
  it('shows the adjustable settings, and the fixed ones muted with "Show fixed"', () => {
    render(<Sheet setups={[setupView()]} />);
    expect(rowNames()).toEqual(['Compound', 'Pressure', 'Rear wing', 'Ride height', 'Camber', 'TC map', 'Engine mixture']);
    // The gears' top speeds: one strip under the sheet, the unit once, the gears across, one untagged line.
    const strip = screen.getByTestId('setup-gear-speeds');
    expect(within(strip).getByText('km/h')).toBeInTheDocument();
    expect(within(strip).getAllByRole('columnheader').map(th => th.textContent)).toEqual(['Gear 1', 'Gear 2']);
    expect(within(strip).getAllByTestId('setup-gear-line').map(line => line.textContent)).toEqual(['107138']);
    expect(within(strip).getByText('107')).toHaveClass('font-mono', 'tabular-nums');
    expect(screen.queryByRole('button', { name: 'Differences only' })).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Show fixed' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    const splitter = rowNamed('Splitter') as HTMLElement;
    expect(splitter).toHaveAttribute('data-fixed', 'true');
    expect(within(splitter).getByText('Standard')).toHaveClass('text-lmu-faint');
    expect(within(splitter).getByText('Splitter')).toHaveAttribute('title', 'Splitter: fixed on this car');
    expect(within(splitter).queryByTestId('setup-meter')).toBeNull();
    // Groups in the view's order; each pane is one table, so its value columns line up. Camber shows four wheels, so one
    // setup takes two panes instead of three: no value is ever cut. The gears are no group: a strip under the sheet.
    expect(screen.getAllByTestId('setup-group').map(tbody => tbody.querySelector('th')?.textContent))
      .toEqual(['Tyres', 'Aerodynamics', 'Suspension', 'Electronics', 'Engine and cooling']);
    expect(screen.getAllByTestId('setup-pane').map(table => table.querySelector('caption')?.textContent))
      .toEqual(['Tyres, Aerodynamics', 'Suspension, Electronics, Engine and cooling']);
  });

  it('shows a per-wheel setting as front and rear when left and right read the same, else the four wheels', () => {
    render(<Sheet setups={[setupView()]} />);
    const ride = rowNamed('Ride height') as HTMLElement;
    // The short wheel names show; screen readers hear the whole ones. An axle spans two of the four value columns.
    expect(within(ride).getAllByRole('cell').map(cell => [cell.textContent, cell.getAttribute('colspan')]))
      .toEqual([['FFront 5.0 cm', '2'], ['RRear 7.2 cm', '2']]);
    expect(within(ride).getByText('F')).toHaveAttribute('aria-hidden', 'true');
    const camber = rowNamed('Camber') as HTMLElement;
    expect(within(camber).getAllByRole('cell').map(cell => cell.textContent))
      .toEqual(['FLFront left -2.20 deg', 'FRFront right -2.10 deg', 'RLRear left -1.90 deg', 'RRRear right -1.90 deg']);
    // A whole-car value spans the four and keeps the marker's width, so every value starts on one edge; none is cut.
    const [wing] = within(rowNamed('Rear wing') as HTMLElement).getAllByRole('cell');
    expect(wing).toHaveAttribute('colspan', '4');
    expect(wing.querySelector('span > span')).toHaveClass('w-4');
    expect(wing).toHaveClass('whitespace-nowrap');
    // Neither a value nor a setting's name is ever cut: no truncation, and a name that is fully visible has no hover copy of itself.
    expect(document.querySelectorAll('td .truncate, th .truncate')).toHaveLength(0);
    const name = within(rowNamed('Ride height') as HTMLElement).getByRole('rowheader');
    expect(name).toHaveClass('whitespace-nowrap');
    expect(name).not.toHaveClass('max-w-0');
    expect(within(name).getByText('Ride height')).not.toHaveAttribute('title');
  });

  it("puts a value's place in its range on hover, with a meter from three positions", () => {
    render(<Sheet setups={[setupView()]} />);
    const wing = rowNamed('Rear wing') as HTMLElement;
    expect(within(wing).getByText('8.8 deg').closest('td')).toHaveAttribute('title', 'Position 24 of 30');
    expect(within(wing).getByTestId('setup-meter')).toBeInTheDocument();
    const ride = rowNamed('Ride height') as HTMLElement;
    expect(within(ride).getByText('7.2 cm').closest('td')).toHaveAttribute('title', 'Rear: position 2 of 41');
    // Two positions: no meter, the range still on hover.
    const mixture = rowNamed('Engine mixture') as HTMLElement;
    expect(within(mixture).queryByTestId('setup-meter')).toBeNull();
    expect(within(mixture).getByText('Race').closest('td')).toHaveAttribute('title', 'Position 2 of 2');
  });

  it('pairs A with B per position, the unit once, the steps after a differing pair; "Differences only" hides the rest', () => {
    const after = setupView(2, {
      aerodynamics: [carRow('VM_FRONT_WING', 'Splitter', 'Standard', 0, 0), carRow('VM_REAR_WING', 'Rear wing', '9.5 deg', 25, 29)],
      suspension: [
        wheelRow('WM_RIDEHEIGHT', 'Ride height', ['5.0 cm', '5.0 cm', '7.0 cm', '7.0 cm'], 40),
        wheelRow('WM_CAMBER', 'Camber', ['-2.20 deg', '-2.10 deg', '-1.90 deg', '-1.90 deg'], 40),
      ],
    });
    after.gears = [{ gear: 1, topSpeedKph: 111.2 }, { gear: 2, topSpeedKph: 144.4 }];
    // The rear moved down one position (1 to 0).
    const ride = after.groups.find(entry => entry.id === 'suspension')?.rows[0];
    if (ride?.wheels) ride.wheels = { ...ride.wheels, RL: lowerRear('RL'), RR: lowerRear('RR') };
    render(<Sheet setups={[setupView(1), after]} />);
    const wing = rowNamed('Rear wing') as HTMLElement;
    expect(wing).toHaveAttribute('data-differs', 'true');
    expect(within(wing).getByRole('rowheader')).toHaveTextContent('Differs: Rear wing');
    expect(within(wing).getByTestId('setup-difference-mark')).toHaveClass('bg-lmu-info');
    // "8.8 → 9.5 deg +2": the unit once, after B's value; the steps from the stored positions (23 to 25).
    expect(within(wing).getByTestId('setup-pair-a')).toHaveTextContent(/^A 8\.8$/);
    expect(within(wing).getByTestId('setup-pair-b')).toHaveTextContent(/^B 9\.5 deg$/);
    expect(within(wing).getByTestId('setup-pair-steps')).toHaveTextContent('+2');
    expect(within(wing).getByTestId('setup-pair-steps')).toHaveClass('text-lmu-info');
    expect(within(wing).getByText('8.8')).toHaveClass('text-lmu-text', 'font-bold');
    expect(within(wing).getByText('9.5 deg')).toHaveClass('text-lmu-text', 'font-bold');
    expect(within(wing).getByTestId('setup-change-arrow')).toHaveClass('text-lmu-info');
    // One meter per value, A's and B's.
    expect(within(wing).getAllByTestId('setup-meter')).toHaveLength(2);
    // Ride height: the front reads the same (a step down, no count), the rear moved down one position.
    const rideRow = rowNamed('Ride height') as HTMLElement;
    const [front, rear] = within(rideRow).getAllByTestId('setup-pair-steps');
    expect(front).toBeEmptyDOMElement();
    expect(rear).toHaveTextContent('−1');
    expect(within(rideRow).getAllByText('5.0 cm')[0]).toHaveClass('text-lmu-muted');
    expect(within(rideRow).getByText('7.0 cm')).toHaveClass('font-bold');
    expect(within(rideRow).getAllByTestId('setup-change-arrow')).toHaveLength(1);
    // Nothing takes a gain, loss or warn colour (the tyre indicators keep their compounds' colours: they mark nothing).
    expect([...document.querySelectorAll('[class*="lmu-gain"], [class*="lmu-loss"], [class*="lmu-warn"]')].filter(e => !e.closest('[data-testid=compound-square]'))).toEqual([]);
    // A row that reads the same is quiet: soft values, no accent, no count.
    const camber = rowNamed('Camber') as HTMLElement;
    expect(camber).not.toHaveAttribute('data-differs');
    expect(within(camber).getAllByText('-1.90')[0]).toHaveClass('text-lmu-text-soft');
    expect(within(camber).queryByTestId('setup-change-arrow')).toBeNull();
    // A gear's top speed is no row: the strip has a line per setup, tagged as its head, never marked.
    expect(rowNamed('Gear 1')).toBeUndefined();
    expect(screen.getAllByTestId('setup-gear-line').map(line => line.textContent)).toEqual(['A107138', 'B111144']);

    fireEvent.click(screen.getByRole('button', { name: 'Differences only' }));
    expect(rowNames()).toEqual(['Rear wing', 'Ride height']);
    expect(screen.queryByText('The two setups read the same: no setting differs.')).toBeNull();
    // The strip stays: information, never filtered.
    expect(screen.getByTestId('setup-gear-speeds')).toBeInTheDocument();
  });

  it('counts no steps when a range is not known or the two ranges differ, and keeps both units when they differ', () => {
    const fileWing = carRow('VM_REAR_WING', 'Rear wing', '9.5 deg', 25, 29, { fixed: false, value: unknown('VM_REAR_WING', '9.5 deg') });
    const { unmount } = render(<Sheet setups={[setupView(1), setupView(2, { aerodynamics: [fileWing] })]} />);
    expect(within(rowNamed('Rear wing') as HTMLElement).getByTestId('setup-pair-steps')).toBeEmptyDOMElement();
    unmount();
    render(<Sheet setups={[setupView(1), setupView(2, { aerodynamics: [carRow('VM_REAR_WING', 'Rear wing', 'P4', 25, 40)] })]} />);
    const wing = rowNamed('Rear wing') as HTMLElement;
    expect(wing).toHaveAttribute('data-differs', 'true');
    expect(within(wing).getByTestId('setup-pair-steps')).toBeEmptyDOMElement();
    expect(within(wing).getByTestId('setup-pair-a')).toHaveTextContent(/^A 8\.8 deg$/);
  });

  it('reads "not recorded" on a driven setup\'s side of a setting only the file beside it has, never a difference', () => {
    const third = carRow('VM_FRONT_3RD_SPRING', 'Front third spring', '1000 lbf/in', 1, 0, { fixed: false, value: unknown('VM_FRONT_3RD_SPRING', '1000 lbf/in') });
    const base = setupView(1);
    const file = { ...setupView(2, { suspension: [...base.groups[2].rows, third] }), gears: [] };
    const { unmount } = render(<Sheet setups={[base, file]} perRunApart kinds={['driven', 'file']} />);
    const row = rowNamed('Front third spring') as HTMLElement;
    expect(row).not.toHaveAttribute('data-differs');
    expect(within(row).getByTestId('setup-not-recorded')).toHaveTextContent('not recorded');
    expect(within(row).getByTestId('setup-pair-a')).toHaveAttribute('title', 'A: Not recorded: the recording does not carry this setting');
    expect(within(row).getByTestId('setup-pair-b')).toHaveTextContent('1000 lbf/in');
    expect(screen.getByText('The two setups read the same: no setting differs.')).toBeInTheDocument();
    unmount();
    // Two driven setups: a setting only one has is still a difference.
    render(<Sheet setups={[base, { ...file, gears: base.gears }]} perRunApart />);
    expect(rowNamed('Front third spring')).toHaveAttribute('data-differs', 'true');
    expect(screen.queryByTestId('setup-not-recorded')).toBeNull();
  });

  it("lines an axle's rear up with the rear left wheel in a pane that shows four wheels", () => {
    render(<Sheet setups={[setupView(1), setupView(2)]} />);
    const cells = [...(rowNamed('Ride height') as HTMLElement).querySelectorAll('td')];
    expect(cells.map(td => td.getAttribute('colspan'))).toEqual([null, null, null, null, null, '5', null, null, null, null, null, '5']);
    expect(within(rowNamed('Camber') as HTMLElement).getAllByTestId('setup-pair-a')).toHaveLength(4);
    // A whole-car value starts on the A edge and runs on in one cell, so a long label never widens the wheels' columns.
    expect([...(rowNamed('Rear wing') as HTMLElement).querySelectorAll('td')].map(td => td.getAttribute('colspan'))).toEqual([null, '19']);
  });

  it('says so when two setups read the same, and marks nothing', () => {
    render(<Sheet setups={[setupView(1), setupView(2)]} />);
    expect(screen.getByRole('status')).toHaveTextContent('The two setups read the same: no setting differs.');
    expect(screen.queryAllByTestId('setup-difference-mark')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Differences only' }));
    expect(screen.getByText('No setting differs.')).toBeInTheDocument();
  });

  it('splits the groups in order across panes of about equal height, the first group in the first pane', () => {
    expect(ids(splitPanes([group('a', 8), group('b', 2), group('c', 4), group('d', 6)], 3))).toEqual([['a'], ['b', 'c'], ['d']]);
    expect(ids(splitPanes([group('a', 1)], 2))).toEqual([['a'], []]);
  });

  it("keeps per-run rows quiet and apart on a car's setups: never a difference, with a line saying why", () => {
    const after = setupView(2, { electronics: [carRow('VM_TRACTIONCONTROLMAP', 'TC map', '4', 4, 11, { perRun: true })] });
    render(<Sheet setups={[setupView(1), after]} perRunApart />);
    const tc = rowNamed('TC map') as HTMLElement;
    expect(tc).toHaveAttribute('data-per-run', 'true');
    expect(tc).not.toHaveAttribute('data-differs');
    expect(within(tc).queryByTestId('setup-difference-mark')).toBeNull();
    expect(within(tc).getByRole('rowheader')).toHaveClass('text-lmu-muted');
    expect(within(tc).getByText('4')).toHaveClass('text-lmu-text-soft');
    expect(within(tc).getByText('4')).not.toHaveClass('font-bold');
    // Only a per-run value differs: the setups read the same.
    expect(screen.getByRole('status')).toHaveTextContent('The two setups read the same: no setting differs.');
    expect(screen.getByTestId('setup-per-run-note')).toHaveTextContent(
      "Fuel, brake balance, traction control and the like are set for each run, not in the setup: they are never marked and show each setup's latest run.");
    fireEvent.click(screen.getByRole('button', { name: 'Differences only' }));
    expect(screen.getByText('No setting differs.')).toBeInTheDocument();
    expect(screen.queryByTestId('setup-per-run-note')).toBeNull();
  });

  it('shows a value of unknown range by its label alone: no meter (its width kept), no position, never fixed', () => {
    const file = setupView(1, {
      engine: [carRow('VM_WATER_RADIATOR', 'Water radiator', 'Open 3', 3, 0, { fixed: false, value: unknown('VM_WATER_RADIATOR', 'Open 3') })],
      suspension: [wheelRow('WM_SPRING', 'Spring', ['1', '1', '2', '2'], 0, {
        fixed: false, wheels: Object.fromEntries((['FL', 'FR', 'RL', 'RR'] as const).map(wheel => [wheel, unknown(`WM_SPRING-W_${wheel}`, wheel[0] === 'F' ? '1' : '2')])),
      })],
    });
    file.gears = [];
    render(<Sheet setups={[file]} />);
    // Shown without "Show fixed": a range not known is no fixed setting.
    const radiator = rowNamed('Water radiator') as HTMLElement;
    expect(radiator).not.toHaveAttribute('data-fixed');
    expect(within(radiator).queryByTestId('setup-meter')).toBeNull();
    const cell = within(radiator).getByText('Open 3').closest('td') as HTMLElement;
    expect(cell.getAttribute('title')).not.toMatch(/Position|Fixed/);
    expect(cell.querySelector('span.w-5')).not.toBeNull();
    expect(within(radiator).getByText('Open 3')).toHaveClass('text-lmu-text');
    const spring = rowNamed('Spring') as HTMLElement;
    expect(within(spring).getAllByRole('cell').map(td => td.getAttribute('title'))).toEqual([
      'Front: range not known: no driven setup of this car has this setting', 'Rear: range not known: no driven setup of this car has this setting',
    ]);
    // A file has no gear graph: no top speed strip.
    expect(screen.queryByTestId('setup-gear-speeds')).toBeNull();
  });

  it("says whose per-run values a car's sheet shows: a driven setup's latest run, a file's or a saved setup's stored ones", () => {
    const { unmount } = render(<Sheet setups={[setupView(1)]} perRunApart kinds={['file']} />);
    expect(screen.getByTestId('setup-per-run-note')).toHaveTextContent('they show the values the file was saved with.');
    unmount();
    const saved = render(<Sheet setups={[setupView(1)]} perRunApart kinds={['saved']} />);
    expect(screen.getByTestId('setup-per-run-note')).toHaveTextContent('they show the values it was saved with.');
    saved.unmount();
    const pair = render(<Sheet setups={[setupView(1), setupView(2)]} perRunApart kinds={['driven', 'saved']} />);
    expect(screen.getByTestId('setup-per-run-note')).toHaveTextContent('show the latest run for the driven setup, the saved values for the saved setup.');
    pair.unmount();
    render(<Sheet setups={[setupView(1), { ...setupView(2), gears: [] }]} perRunApart kinds={['driven', 'file']} />);
    expect(screen.getByTestId('setup-per-run-note')).toHaveTextContent('they are never marked and show the latest run for the driven setup, the saved values for the file.');
    // The file has no top speeds: its line of the strip reads one dash, never a difference.
    expect(screen.getAllByTestId('setup-gear-line').map(line => line.textContent)).toEqual(['A107138', 'B—']);
  });

  it('hides what a fixed session locked with the fixed rows, and "Show fixed" shows the whole setup', () => {
    const view = setupView();
    render(<Sheet setups={[view]} freeKeys={[freeBut(view, 'VM_REAR_WING', 'VM_ENGINE_MIXTURE')]} />);
    expect(rowNames()).toEqual(['Compound', 'Pressure', 'Ride height', 'Camber', 'TC map']);
    fireEvent.click(screen.getByRole('button', { name: 'Show fixed' }));
    expect(rowNames()).toEqual(['Compound', 'Pressure', 'Splitter', 'Rear wing', 'Ride height', 'Camber', 'TC map', 'Engine mixture']);
    expect(rowNamed('Rear wing')).toHaveAttribute('data-locked', 'true');
    expect(within(rowNamed('Rear wing') as HTMLElement).getByTestId('setup-meter')).toBeInTheDocument();
  });

  it('still renders a fixed setup whose every row is locked', () => {
    const view = { ...setupView(), gears: [] };
    render(<Sheet setups={[view]} freeKeys={[[]]} />);
    expect(screen.getByRole('status')).toHaveTextContent('Every setting is fixed on this car or by the session: "Show fixed" lists them.');
    fireEvent.click(screen.getByRole('button', { name: 'Show fixed' }));
    expect(rowNames()).toHaveLength(8);
  });

  it('shows a row either side could change, and never says two fixed setups read the same when a locked setting differs', () => {
    const before = setupView(1);
    const after = setupView(2, { aerodynamics: [carRow('VM_FRONT_WING', 'Splitter', 'Standard', 0, 0), carRow('VM_REAR_WING', 'Rear wing', '9.5 deg', 25, 29)] });
    // Fixed beside open: the open side could change the wing, so it shows and is marked.
    const { unmount } = render(<Sheet setups={[before, after]} perRunApart freeKeys={[freeBut(before, 'VM_REAR_WING'), null]} />);
    expect(rowNamed('Rear wing')).toHaveAttribute('data-differs', 'true');
    expect(rowNamed('Rear wing')).not.toHaveAttribute('data-locked');
    expect(screen.queryByTestId('setup-hidden-differences')).toBeNull();
    unmount();

    // Two fixed setups that differ only in the locked wing.
    render(<Sheet setups={[before, after]} perRunApart freeKeys={[freeBut(before, 'VM_REAR_WING'), freeBut(after, 'VM_REAR_WING')]} />);
    expect(rowNames()).not.toContain('Rear wing');
    expect(screen.queryByText('The two setups read the same: no setting differs.')).toBeNull();
    expect(screen.getByTestId('setup-hidden-differences')).toHaveTextContent(
      'The settings either setup could change read the same, but 1 fixed setting differs: "Show fixed" lists it.');
    fireEvent.click(screen.getByRole('button', { name: 'Differences only' }));
    expect(screen.getByText('No setting either setup could change differs.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show fixed' }));
    expect(rowNames()).toEqual(['Rear wing']);
    expect(rowNamed('Rear wing')).toHaveAttribute('data-differs', 'true');
    expect(within(rowNamed('Rear wing') as HTMLElement).getByText('9.5 deg')).toHaveClass('font-bold');
    expect(within(rowNamed('Rear wing') as HTMLElement).getByTestId('setup-pair-steps')).toHaveTextContent('+2');
    expect(screen.queryByTestId('setup-hidden-differences')).toBeNull();
  });

  it('shows the compound as one square of four tyre indicators, even when the axles read the same, in the one taller row', () => {
    render(<Sheet setups={[setupView()]} />);
    const compound = rowNamed('Compound') as HTMLElement;
    expect(within(compound).getAllByRole('cell')).toHaveLength(1);
    expect(within(compound).getAllByRole('img').map(ring => ring.getAttribute('aria-label')))
      .toEqual(['Front left: Medium', 'Front right: Medium', 'Rear left: Medium', 'Rear right: Medium']);
    expect(within(compound).queryByTestId('setup-meter')).toBeNull();
    expect(compound).not.toHaveTextContent('Medium');
    expect(compound).toHaveClass('h-12');
    expect(rowNamed('Pressure')).toHaveClass('h-7');
  });

  it("gives each side of a comparison its own square, a used tyre's wear in the hover only, and keeps it per run", () => {
    const view = setupView(1, { tyres: [wheelRow('WM_COMPOUND', 'Compound', ['98% Medium', 'Medium', '99% Soft', 'Intermediate'], 3, { perRun: true })] });
    render(<Sheet setups={[view, setupView(2)]} perRunApart />);
    const compound = rowNamed('Compound') as HTMLElement;
    const [used, fresh] = within(compound).getAllByTestId('compound-square');
    expect(within(used).getAllByRole('img').map(ring => ring.getAttribute('title')))
      .toEqual(['Front left: 98% Medium', 'Front right: Medium', 'Rear left: 99% Soft', 'Rear right: Intermediate']);
    expect(within(used).getByRole('img', { name: 'Rear right: Intermediate' })).toHaveTextContent('?');
    expect(within(fresh).getAllByRole('img').map(ring => ring.textContent)).toEqual(['M', 'M', 'M', 'M']);
    expect(compound).not.toHaveTextContent('%');
    // Per run on a car's setups: quiet, never a setup difference.
    expect(compound).toHaveAttribute('data-per-run', 'true');
    expect(compound).not.toHaveAttribute('data-differs');
  });

  it('leaves out the axle compound readouts of a setup with the per-wheel compound, even with "Show fixed"', () => {
    const axles = [carRow('VM_FRONT_TIRE_COMPOUND', 'Front compound', 'Medium', 0, 0), carRow('VM_REAR_TIRE_COMPOUND', 'Rear compound', 'Medium', 0, 0)];
    const withWheels = setupView(1);
    withWheels.groups[0] = { ...withWheels.groups[0], rows: [...axles, ...withWheels.groups[0].rows] };
    const { unmount } = render(<Sheet setups={[withWheels, setupView(2)]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show fixed' }));
    expect(rowNames()).not.toContain('Front compound');
    expect(rowNames()).not.toContain('Rear compound');
    unmount();
    // Without the per-wheel compound they stay, with the fixed rows.
    render(<Sheet setups={[setupView(3, { tyres: [...axles, wheelRow('WM_PRESSURE', 'Pressure', ['136 kPa', '136 kPa', '136 kPa', '136 kPa'], 74)] })]} />);
    expect(rowNames()).not.toContain('Front compound');
    fireEvent.click(screen.getByRole('button', { name: 'Show fixed' }));
    expect(rowNames()).toEqual(expect.arrayContaining(['Front compound', 'Rear compound']));
  });

  it('keeps a one-position setting hidden by default even when the session flags it free', () => {
    const view = setupView();
    render(<Sheet setups={[view]} freeKeys={[freeBut(view, 'VM_REAR_WING')]} />);
    // The splitter has one position and is in the free keys: still a fixed row.
    expect(rowNames()).not.toContain('Splitter');
    expect(rowNames()).not.toContain('Rear wing');
  });

  it('marks the compound row when a wheel differs where per-run rows are marked (a session pair)', () => {
    const view = setupView(1, { tyres: [wheelRow('WM_COMPOUND', 'Compound', ['Medium', 'Medium', 'Soft', 'Medium'], 3, { perRun: true })] });
    render(<Sheet setups={[view, setupView(2)]} />);
    expect(rowNamed('Compound')).toHaveAttribute('data-differs', 'true');
  });

  it("shows a session's per-run values in the normal tier, without the line", () => {
    render(<Sheet setups={[setupView()]} />);
    const tc = rowNamed('TC map') as HTMLElement;
    expect(tc).not.toHaveAttribute('data-per-run');
    expect(within(tc).getByText('6')).toHaveClass('text-lmu-text');
    expect(screen.queryByTestId('setup-per-run-note')).toBeNull();
  });
});
