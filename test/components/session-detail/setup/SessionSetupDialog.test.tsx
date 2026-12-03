import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { SessionSetupRun, SessionSetups, SetupSettingDiff } from '../../../../shared/types/cars/carSetup.js';
import { runSetupPhrase, ViewSetupButton } from '../../../../src/components/session-detail/setup/SessionSetupDialog.js';
import { setupView } from '../../setups/setupViewFixture.js';

const START = Date.UTC(2026, 10, 30, 14, 0);
const change = (name: string, before: string, after: string, perRun = false): SetupSettingDiff =>
  ({ key: `VM_${name}`, groupId: 'aerodynamics', name, wheel: null, before, after, same: false, perRun });
const clock = (number: number) => new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date(START + number * 600_000));
const run = (number: number, extra: Partial<SessionSetupRun> = {}): SessionSetupRun => ({
  run: number, startTimestamp: START + number * 600_000, laps: 4, main: false, setupId: 10 + number, carSetupKey: 'k', changes: [],
  freeKeys: null, fileNames: [], savedNames: [], ...extra,
});

const answer: SessionSetups = {
  sessionId: 'sess-1', fixedSetup: false, setup: setupView(12),
  runs: [
    run(1, { changes: [change('Rear wing', '8.8 deg', '9.5 deg'), change('Virtual energy', '90%', '80%', true)] }),
    run(2, { main: true, laps: 18, changes: null }),
    run(3, { changes: [change('Fuel', '50.0L', '30.0L', true)] }),
    run(4, { changes: [] }),
    run(5, { setupId: null, carSetupKey: null, changes: null }),
  ],
};

/** A fixed session that left the tyres and the TC map free: the wing, ride height, camber and mixture are locked. */
const FREE = ['VM_TRACTIONCONTROLMAP', ...['FL', 'FR', 'RL', 'RR'].flatMap(wheel => [`WM_COMPOUND-W_${wheel}`, `WM_PRESSURE-W_${wheel}`])];
const fixed: SessionSetups = { ...answer, fixedSetup: true, runs: [run(1, { main: true, laps: 15, changes: null, freeKeys: FREE })] };

const rowNames = (scope: HTMLElement) => within(scope).getAllByTestId('setup-row').map(row => within(row).getByRole('rowheader').textContent);

const CAR = 'gt3-bmw-m4-lmgt3';
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

/**
 * The car's definition: a rear wing the default setups put at 10 to 14 across the car's tracks, a pressure always at
 * 136 kPa; on a layout, at `here` there (the wing at 12).
 */
const definition = (here: number | null) => ({ carId: CAR, unmapped: [], settings: [
  { key: 'VM_REAR_WING', count: 30, defaultPosition: 12, labels: Array.from({ length: 30 }, (_, n) => `W${n}`), sources: [], gameTracks: { min: 10, max: 14, here } },
  ...['FL', 'FR', 'RL', 'RR'].map(wheel => ({ key: `WM_PRESSURE-W_${wheel}`, count: 75, defaultPosition: 1, labels: Array.from({ length: 75 }, (_, n) => `${135 + n} kPa`),
    sources: [], gameTracks: { min: 1, max: 1, here: here === null ? null : 1 } })),
] });

/** The server: the car's definition (on Spa too) when `known`, else 404 for all. */
function serve(known: boolean) {
  const fetchMock = vi.fn((input: string) => {
    if (known && input === `/api/car/${CAR}/setup-definition`) return json(definition(null));
    if (known && input === `/api/car/${CAR}/setup-definition?layout=spa_gp`) return json(definition(12));
    return json({ error: 'Not found' }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function openDialog(setups: SessionSetups) {
  render(<ViewSetupButton setups={setups} carId={CAR} layoutKey="spa_gp" />);
  const button = screen.getByRole('button', { name: 'View setup' });
  expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  button.focus();
  fireEvent.click(button);
  return { button, dialog: screen.getByRole('dialog', { name: 'Setup' }) };
}

describe('SessionSetupDialog', () => {
  beforeEach(() => { serve(false); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("reads how the setup drives above the sheet, its hovers with the layout's default setup, loading only when opened", async () => {
    const fetchMock = serve(true);
    render(<ViewSetupButton setups={answer} carId={CAR} layoutKey="spa_gp" />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'View setup' }));
    const dialog = screen.getByRole('dialog', { name: 'Setup' });
    const reading = await within(dialog).findByTestId('setup-reading');
    expect(reading.compareDocumentPosition(within(dialog).getByTestId('setup-sheet')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The bars alone, no text under them; the wing's hover names Spa's default beside the band across tracks.
    expect(within(reading).queryByRole('list')).toBeNull();
    const fast = () => within(reading).getAllByTestId('setup-phase').find(phase => phase.getAttribute('data-phase') === 'fast');
    await waitFor(() => expect(fast()).toHaveAttribute('title', expect.stringContaining('Rear wing W23 (default here W12; defaults W10 to W14): safer')));
  });

  it('reads the hovers without a default here for a session of no known layout', async () => {
    const fetchMock = serve(true);
    render(<ViewSetupButton setups={answer} carId={CAR} layoutKey="unknown" />);
    fireEvent.click(screen.getByRole('button', { name: 'View setup' }));
    const reading = await within(screen.getByRole('dialog', { name: 'Setup' })).findByTestId('setup-reading');
    const fast = within(reading).getAllByTestId('setup-phase').find(phase => phase.getAttribute('data-phase') === 'fast');
    expect(fast).toHaveAttribute('title', expect.stringContaining('Rear wing W23 (defaults: W10 to W14): safer'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows no reading for a car without a setup definition', async () => {
    const fetchMock = serve(false);
    const { dialog } = openDialog(answer);
    // The definition, and the one built for the session's layout.
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(within(dialog).queryByTestId('setup-reading')).toBeNull();
  });

  it('opens on "View setup" to the facts, the link, the sheet and how every other run differed', () => {
    const { button, dialog } = openDialog(answer);
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByTestId('session-setup-facts')).toHaveTextContent('Run 2 of 5, the most laps · 18 laps·Open setup·setup changed in run 1');
    expect(within(dialog).getByText('Open setup')).toHaveAttribute('title', 'The event left the setup open: the driver could change it.');
    expect(within(dialog).getByRole('link', { name: 'Car setups' })).toHaveAttribute('href', `/car/${CAR}/setups?a=12`);
    expect(within(dialog).getByRole('button', { name: 'All settings' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(dialog).getByRole('region', { name: 'Setup details' })).toContainElement(within(dialog).getByTestId('setup-sheet'));

    const lines = within(dialog).getAllByTestId('setup-run');
    expect(lines.map(line => line.textContent)).toEqual([
      `Run 1${clock(1)}4 lapsRear wing 8.8 deg → 9.5 deg Per run: Virtual energy 90% → 80%`,
      `Run 3${clock(3)}4 lapsSame setup Per run: Fuel 50.0L → 30.0L`,
      `Run 4${clock(4)}4 lapsSame setup`,
      `Run 5${clock(5)}4 lapsNo setup recorded`,
    ]);
    // A setup change and a per-run one in the same text, the per-run ones led in by words; each change one unit.
    expect(within(lines[0]).getByTestId('run-setup-change')).toHaveClass('text-lmu-text');
    expect(within(lines[0]).getByTestId('run-per-run-change')).toHaveClass('text-lmu-text');
    expect(within(lines[0]).getByTestId('run-per-run-lead')).toHaveTextContent('Per run:');
    for (const unit of within(lines[0]).getAllByTestId(/run-(setup|per-run)-change/)) expect(unit).toHaveClass('whitespace-nowrap');

    // Escape closes it and gives focus back to the button; so does the close control.
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Close setup' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names the saved setups and setup files of the main run after the rule', () => {
    const { dialog } = openDialog({ ...answer, runs: answer.runs.map(item => (item.main ? { ...item, savedNames: ['Bahrain race'], fileNames: ['GT3_M4_Balanced_Bahrain', 'Other'] } : item)) });
    expect(within(dialog).getByTestId('session-setup-facts')).toHaveTextContent(/18 laps·Open setup·Saved setup: Bahrain race\. Setup files: GT3_M4_Balanced_Bahrain, Other.*\+1·setup changed in run 1/);
  });

  it('trims a fixed setup to what the session left free; "All settings" shows the whole setup', () => {
    const { dialog } = openDialog(fixed);
    expect(within(dialog).getByTestId('session-setup-facts')).toHaveTextContent('15 laps·Fixed setup');
    expect(within(dialog).getByText('Fixed setup')).toHaveAttribute('title', 'The event fixed the setup: fuel, tyres and cockpit adjustments stay free.');
    expect(within(dialog).queryByTestId('setup-run-phrase')).toBeNull();
    expect(within(dialog).queryByRole('list', { name: 'Other runs' })).toBeNull();
    expect(rowNames(dialog)).toEqual(['Compound', 'Pressure', 'TC map']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'All settings' }));
    expect(rowNames(dialog)).toEqual(['Compound', 'Pressure', 'Splitter', 'Rear wing', 'Ride height', 'Camber', 'TC map', 'Engine mixture']);
    const wing = within(dialog).getAllByTestId('setup-row').find(row => row.textContent?.includes('Rear wing')) as HTMLElement;
    expect(wing).toHaveAttribute('data-locked', 'true');
    expect(within(wing).getByText('Rear wing')).toHaveAttribute('title', 'Rear wing: locked by the fixed setup session');
    expect(within(wing).getByText('8.8 deg')).toHaveClass('text-lmu-faint');
  });

  it('shows the whole setup when the free settings of a fixed session are not known', () => {
    const { dialog } = openDialog({ ...fixed, runs: [{ ...fixed.runs[0], freeKeys: null }] });
    expect(rowNames(dialog)).toContain('Rear wing');
  });

  it('says in a few words whether the setup itself changed between runs', () => {
    const mainRun = run(1, { main: true, changes: null });
    expect(runSetupPhrase([mainRun])).toBeNull();
    expect(runSetupPhrase([mainRun, run(2, { changes: [change('Fuel', '50.0L', '30.0L', true)] }), run(3)])).toBe('same setup in every run');
    // The TC map is the setup: a run that changed it changed the setup.
    expect(runSetupPhrase([mainRun, run(2, { changes: [change('TC map', '6', '5')] }), run(3)])).toBe('setup changed in run 2');
    expect(runSetupPhrase([mainRun, run(2, { changes: [change('Rear wing', '8.8 deg', '9.5 deg')] }), run(3),
      run(4, { changes: [change('Rear wing', '8.8 deg', '9.0 deg')] })])).toBe('setup changed in runs 2 and 4');
    expect(runSetupPhrase([mainRun, run(2, { setupId: null, carSetupKey: null, changes: null })])).toBeNull();
  });
});
