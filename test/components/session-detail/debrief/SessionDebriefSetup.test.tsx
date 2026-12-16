import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { SessionSetups } from '../../../../shared/types/cars/carSetup.js';
import type { DetailedSession, SessionStrategy } from '../../../../shared/types/index.js';
import { SessionDebriefSection } from '../../../../src/components/session-detail/debrief/SessionDebriefSection.js';
import { setupView } from '../../setups/setupViewFixture.js';
import { me, mockWatchServer, session } from './debriefFixtures.js';

const STRATEGY: SessionStrategy = {
  kind: 'fuel', laps: 12, start: { fuel: 60, ve: null }, flag: { fuel: 4, ve: null, laps: 1.2 },
  perLap: { fuel: 3.2, ve: null, laps: 8 }, fuelRatio: { set: null, needed: null },
  tyres: { compound: 'Medium', corner: 'FL', wearPerLap: 0.01, treadAtFlag: 0.8 }, stops: [], pace: { clean: 120, first: 120, last: 120.2, laps: 8 },
};

const SETUPS: SessionSetups = {
  sessionId: 'R1', fixedSetup: true, setup: setupView(73),
  runs: [{ run: 1, startTimestamp: 0, laps: 12, main: true, setupId: 73, carSetupKey: 'key-73', changes: null, freeKeys: ['VM_TRACTIONCONTROLMAP'],
    fileNames: [], savedNames: ['Bahrain race'] }],
};

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

/** The debrief's server, with a strategy (or none) and the session's setups (or an error). */
function serve({ strategy, setups }: { strategy: SessionStrategy | null; setups: SessionSetups | 'error' }) {
  const base = mockWatchServer();
  const fetchMock = vi.fn((input: string, init?: RequestInit) => {
    if (input.startsWith('/api/sessions/R1/strategy')) return json({ strategy, plan: null });
    if (input.startsWith('/api/sessions/R1/setups')) return setups === 'error' ? json({ error: 'Telemetry file locked' }, 500) : json(setups);
    return base(input, init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const recorded = (extra: Partial<DetailedSession> = {}) => ({ ...session, duckdbFilename: 'R1.duckdb', ...extra }) as DetailedSession;

describe('SessionDebriefSection setup', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('puts "View setup" beside "View full strategy" in a race, with no Setup block', async () => {
    serve({ strategy: STRATEGY, setups: SETUPS });
    render(<SessionDebriefSection session={recorded()} selectedDriver={me} />);
    const block = await screen.findByTestId('session-strategy');
    const setup = await within(block).findByRole('button', { name: 'View setup' });
    const strategy = within(block).getByRole('button', { name: 'View full strategy' });
    expect(setup.parentElement).toBe(strategy.parentElement);
    expect(setup.className).toBe(strategy.className);
    expect(screen.queryByTestId('session-setup-block')).toBeNull();
    fireEvent.click(setup);
    const dialog = screen.getByRole('dialog', { name: 'Setup' });
    expect(within(dialog).getByRole('link', { name: 'Car setups' })).toHaveAttribute('href', '/car/hyper-car-a/setups?a=73');
  });

  it('gives a qualifying session a Setup block in the strategy heading style, with its rule and names', async () => {
    serve({ strategy: STRATEGY, setups: SETUPS });
    render(<SessionDebriefSection session={recorded({ sessionType: 'Qualifying' })} selectedDriver={me} />);
    const block = await screen.findByTestId('session-setup-block');
    expect(within(block).getByRole('heading', { name: 'Setup' })).toHaveClass('text-sm', 'font-semibold', 'text-lmu-text');
    expect(block).toHaveTextContent('Fixed setup·Saved setup: Bahrain race');
    expect(within(screen.getByRole('complementary')).queryByRole('heading', { name: 'Race strategy' })).toBeNull();
    fireEvent.click(within(block).getByRole('button', { name: 'View setup' }));
    expect(screen.getByRole('dialog', { name: 'Setup' })).toBeInTheDocument();
  });

  it('gives a race without a strategy the Setup block instead', async () => {
    serve({ strategy: null, setups: SETUPS });
    render(<SessionDebriefSection session={recorded()} selectedDriver={me} />);
    expect(await screen.findByTestId('session-setup-block')).toBeInTheDocument();
    expect(screen.queryByTestId('session-strategy')).toBeNull();
  });

  it('shows no button without a recorded setup, nor after an error, and the debrief stays', async () => {
    const fetchMock = serve({ strategy: null, setups: { ...SETUPS, setup: null, runs: [] } });
    const practice = recorded({ sessionType: 'Practice' });
    const { unmount } = render(<SessionDebriefSection session={practice} selectedDriver={me} />);
    await vi.waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/setups'))).toBe(true));
    expect(await screen.findByRole('region', { name: 'Focus next session' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View setup' })).toBeNull();
    unmount();

    serve({ strategy: STRATEGY, setups: 'error' });
    render(<SessionDebriefSection session={recorded()} selectedDriver={me} />);
    expect(await screen.findByRole('button', { name: 'View full strategy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View setup' })).toBeNull();
    expect(screen.queryByText('Telemetry file locked')).toBeNull();
  });

  it('does not ask for a setup without a native telemetry file', async () => {
    const fetchMock = serve({ strategy: STRATEGY, setups: SETUPS });
    render(<SessionDebriefSection session={session} selectedDriver={me} />);
    expect(await screen.findByRole('button', { name: 'View full strategy' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/setups'))).toBe(false);
    expect(screen.queryByRole('button', { name: 'View setup' })).toBeNull();
  });
});
