import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render as renderComponent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import type { CarClassCircuit, CarClassPace, CarClassShare } from '../../../shared/types/cars/carsOverview.js';
import { CarsCircuitStrengths } from '../../../src/components/cars/CarsCircuitStrengths.js';
import { CarsClassSplit } from '../../../src/components/cars/CarsClassSplit.js';
import { PANEL_BODY, PANEL_HEADER } from '../../../src/components/cars/carsPanelRows.js';

const render = (ui: ReactNode) => renderComponent(ui, { wrapper: MemoryRouter });

const share = (carClass: string, laps: number, cars = 4, carsDriven = 1): CarClassShare => ({ carClass, cars, carsDriven, sessions: laps / 10, laps, km: laps * 5.5 });
const split = [share('GT3', 1200, 9, 3), share('LMP2_ELMS', 300, 1, 1), share('Hyper', 60), share('LMP3', 0, 1, 0), share('GTE', 0, 5, 0)];

/** The fixtures' circuits by their layout keys; a letter stands for a track the definitions do not know. */
const LAYOUT_KEYS: Record<string, string> = { Spa: 'spa_gp', Monza: 'monza_gp', Imola: 'imola_gp', Portimao: 'portimao_wec' };
const circuit = (track: string, percentage: number, sessions = 3): CarClassCircuit => ({ sessions, trackVenue: track, trackCourse: '',
  best: { sessionId: `${track}-best`, percentage, lapTime: 137.25, track, layoutKey: LAYOUT_KEYS[track] ?? 'unknown', car: 'Oreca 07' } });
const pace = (carClass: string, circuits: CarClassCircuit[]): CarClassPace => ({ carClass, level: null, circuits, days: [] });

describe('CarsClassSplit', () => {
  it('lists the driven classes by laps on one line each, each bar on the scale of the most driven', () => {
    render(<CarsClassSplit classSplit={split} selectedCarClass="All" onSelectClass={vi.fn()} />);
    const rows = screen.getAllByTestId('class-split-row');
    expect(rows.map(row => row.textContent)).toEqual([
      'GT3GT31,200 laps3 of 9 cars driven',
      'LMP2LMP2 (ELMS)300 laps1 of 1 cars driven',
      'HYHypercar60 laps1 of 4 cars driven',
    ]);
    // The distance and sessions stand in the hover; the bar is neutral, the badge carries the class hue.
    expect(rows.map(row => row.getAttribute('title'))).toEqual(['6,600 km in 120 sessions', '1,650 km in 30 sessions', '330 km in 6 sessions']);
    expect(rows.every(row => within(row).getByTestId('class-split-bar').classList.contains('bg-lmu-muted'))).toBe(true);
    expect(rows.map(row => within(row).getByTestId('class-split-bar').style.width)).toEqual(['100%', '25%', '5%']);
    expect(within(rows[1]).getByTestId('badge-orange-corner')).toBeInTheDocument();
    expect(screen.getAllByRole('button').every(button => button.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(screen.getByText('2 classes not driven yet').parentElement).toHaveClass(PANEL_BODY);
    expect(within(rows[0]).getByText('3 of 9').closest('span')).toHaveClass('font-mono');
    // One header line over the columns, presentational; the cell reads "3 of 9" on screen.
    expect(screen.getByText('Cars driven').parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Cars driven').parentElement).toHaveTextContent('ClassLapsCars driven');
    expect(within(rows[0]).getByText('cars driven')).toHaveClass('sr-only');
    // Header line and rows sit in a body of the shared minimum height.
    expect(screen.getByText('Cars driven').parentElement?.parentElement).toHaveClass(PANEL_BODY);
    expect(screen.getByText('Cars driven').parentElement).toHaveClass(...PANEL_HEADER.split(' '));
  });

  it('keeps every class with one selected, the others quieter', () => {
    render(<CarsClassSplit classSplit={split.slice(0, 3)} selectedCarClass="LMP2_ELMS" onSelectClass={vi.fn()} />);
    const rows = screen.getAllByTestId('class-split-row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    expect(within(rows[0]).getByRole('button')).toHaveAttribute('aria-pressed', 'false');
    expect(rows.some(row => row.hasAttribute('aria-current'))).toBe(false);
    expect(within(rows[0]).getByTestId('class-split-bar')).toHaveClass('opacity-40');
    expect(within(rows[1]).getByTestId('class-split-bar')).not.toHaveClass('opacity-40');
    expect(screen.queryByText(/not driven yet/)).not.toBeInTheDocument();
  });

  it('selects the class of a clicked row, and goes back to All from the selected one', () => {
    const onSelectClass = vi.fn();
    const view = render(<CarsClassSplit classSplit={split.slice(0, 3)} selectedCarClass="All" onSelectClass={onSelectClass} />);
    fireEvent.click(screen.getByRole('button', { name: /^LMP2 \(ELMS\)/ }));
    expect(onSelectClass).toHaveBeenLastCalledWith('LMP2_ELMS');
    view.unmount();

    render(<CarsClassSplit classSplit={split.slice(0, 3)} selectedCarClass="GT3" onSelectClass={onSelectClass} />);
    fireEvent.click(screen.getByRole('button', { name: /^GT3/ }));
    expect(onSelectClass).toHaveBeenLastCalledWith('All');
    fireEvent.click(screen.getByRole('button', { name: /^Hypercar/ }));
    expect(onSelectClass).toHaveBeenLastCalledWith('Hyper');
  });
});

const body = (element: HTMLElement) => element.closest(`.${PANEL_BODY}`);
const texts = (name: string): (string | null)[] => within(screen.getByRole('list', { name })).getAllByRole('listitem').map(item => item.textContent);

describe('CarsCircuitStrengths', () => {
  const gt3 = pace('GT3', [circuit('Spa', 101.2), circuit('Monza', 102.4), circuit('Imola', 104.1)]);
  const lmp3 = pace('LMP3', [circuit('Portimao', 103)]);

  it('gives each class with a counted circuit its strongest and weakest', () => {
    render(<CarsCircuitStrengths pace={[pace('Hyper', []), gt3, lmp3]} selectedCarClass="All" classOrder={['GT3', 'LMP3', 'Hyper']} />);
    expect(screen.getByText('Best rated lap per circuit')).toBeInTheDocument();
    const rows = screen.getAllByTestId('strengths-row');
    expect(rows.map(row => within(row).getAllByRole('cell').map(cell => cell.textContent))).toEqual([
      ['Spa101.2%', 'Imola104.1%'],
      ['Portimão103.0%', '—'],
    ]);
    const spa = within(rows[0]).getByRole('link', { name: 'Spa' });
    expect(spa).toHaveAttribute('href', '/track/Spa?carClass=GT3&track=Spa');
    expect(spa).toHaveAttribute('title', 'Best benchmark pace: 2:17.250 at Spa in the Oreca 07. 3 rated sessions');
    expect(within(rows[1]).getByRole('link', { name: 'Portimão' })).toHaveAttribute('href', '/track/Portimao?carClass=LMP3&track=Portimao');
    // The figure takes its pace band's colour.
    expect(within(rows[0]).getByText('101.2%')).toHaveClass('text-lmu-warn');
  });

  it('keeps the shared body height in the table, the lists and the empty state', () => {
    const table = render(<CarsCircuitStrengths pace={[gt3, lmp3]} selectedCarClass="All" classOrder={[]} />);
    expect(body(screen.getByRole('table'))).not.toBeNull();
    table.unmount();
    const lists = render(<CarsCircuitStrengths pace={[lmp3]} selectedCarClass="LMP3" classOrder={[]} />);
    expect(body(screen.getByRole('list', { name: 'Strongest' }))).not.toBeNull();
    lists.unmount();
    render(<CarsCircuitStrengths pace={[pace('Hyper', [])]} selectedCarClass="All" classOrder={[]} />);
    expect(body(screen.getByText(/No circuit with 3 rated sessions/))).not.toBeNull();
  });

  it('lists the classes in the order of the laps card', () => {
    render(<CarsCircuitStrengths pace={[gt3, lmp3]} selectedCarClass="All" classOrder={['LMP3', 'GT3']} />);
    expect(screen.getAllByTestId('strengths-row').map(row => within(row).getAllByRole('cell')[0].textContent)).toEqual(['Portimão103.0%', 'Spa101.2%']);
  });

  it('ranks the strongest and weakest of one class without overlap', () => {
    const five = pace('GT3', ['A', 'B', 'C', 'D', 'E'].map((track, index) => circuit(track, 101 + index)));
    const view = render(<CarsCircuitStrengths pace={[five]} selectedCarClass="GT3" classOrder={[]} />);
    expect(screen.getByRole('list', { name: 'Strongest' })).toHaveTextContent('1A101.0%2B102.0%3C103.0%');
    expect(screen.getByRole('list', { name: 'Weakest' })).toHaveTextContent('1E105.0%2D104.0%');
    view.unmount();

    // Thirteen circuits: six each at most, the middle one in neither.
    const thirteen = pace('GT3', 'ABCDEFGHIJKLM'.split('').map((track, index) => circuit(track, 101 + index)));
    const second = render(<CarsCircuitStrengths pace={[thirteen]} selectedCarClass="GT3" classOrder={[]} />);
    expect(texts('Strongest')).toEqual(['1A101.0%', '2B102.0%', '3C103.0%', '4D104.0%', '5E105.0%', '6F106.0%']);
    expect(texts('Weakest')).toEqual(['1M113.0%', '2L112.0%', '3K111.0%', '4J110.0%', '5I109.0%', '6H108.0%']);
    second.unmount();

    // A single circuit has no weakest list: the column stays and says why.
    render(<CarsCircuitStrengths pace={[lmp3]} selectedCarClass="LMP3" classOrder={[]} />);
    expect(screen.getByRole('list', { name: 'Strongest' })).toHaveTextContent('1Portimão103.0%');
    expect(screen.queryByRole('list', { name: 'Weakest' })).not.toBeInTheDocument();
    expect(screen.getByText('Weakest')).toBeInTheDocument();
    expect(screen.getByText('Needs a second circuit')).toHaveClass('h-7');
    expect(screen.getByText('Needs a second circuit')).toHaveAttribute('title', 'Needs a second circuit with 3 rated sessions');
  });

  it('names a circuit by its short name, the full name on hover', () => {
    const outer: CarClassCircuit = { sessions: 3, trackVenue: 'Bahrain International Circuit', trackCourse: 'Outer Circuit', best: {
      sessionId: 'outer', percentage: 102, lapTime: 61.5, track: 'Bahrain International Circuit (Outer Circuit)', layoutKey: 'bahrain_outer', car: 'Oreca 07' } };
    render(<CarsCircuitStrengths pace={[pace('LMP2', [outer])]} selectedCarClass="LMP2" classOrder={[]} />);
    const link = screen.getByRole('link', { name: 'Bahrain Outer' });
    expect(link.getAttribute('title')).toContain('at Bahrain International Circuit (Outer Circuit) in the Oreca 07');
  });

  it('explains the dash of a one-circuit class in the all-classes table', () => {
    render(<CarsCircuitStrengths pace={[lmp3]} selectedCarClass="All" classOrder={[]} />);
    expect(screen.getByText('—')).toHaveAttribute('title', 'Needs a second circuit with 3 rated sessions');
  });

  it('says so when no circuit counts yet', () => {
    const view = render(<CarsCircuitStrengths pace={[pace('Hyper', [])]} selectedCarClass="All" classOrder={[]} />);
    expect(screen.getByText('No circuit with 3 rated sessions yet.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    view.unmount();
    render(<CarsCircuitStrengths pace={[]} selectedCarClass="LMP2" classOrder={[]} />);
    expect(screen.getByText('No circuit with 3 rated sessions in this class yet.')).toBeInTheDocument();
  });
});
