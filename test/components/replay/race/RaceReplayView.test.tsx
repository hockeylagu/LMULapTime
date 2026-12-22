import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RaceReplayView } from '../../../../src/components/replay/race/RaceReplayView.js';
import { drivenLineLap } from '../../../../src/components/replay/race/useDrivenLine.js';
import { loadRace3DView } from '../../../../src/components/replay/race/raceModeContext.js';
import { initialRaceTime, lapAt } from '../../../../src/components/replay/race/raceLaps.js';
import { NO_LOAD_PROGRESS, type SceneLoadProgress } from '../../../../src/components/replay/view3d/scene/loadProgress.js';
import { fetchRacePoseWindow, fetchSessionReplay, fetchSessionTelemetry, raceOverview } from '../../../../src/api/replayApi.js';
import { fetchSessionRadio } from '../../../../src/api/sessionStrategyApi.js';
import { RACE_POSE_CHANNEL_COUNT, type RacePoseWindow } from '../../../../shared/domain/raceReplay/poseWindow.js';
import type { RaceReplayOverview, SessionReplay } from '../../../../shared/types/index.js';

vi.mock('../../../../src/api/replayApi.js', () => ({ fetchSessionReplay: vi.fn(), lastSessionReplay: vi.fn(() => null), raceOverview: vi.fn(),
  fetchRacePoseWindow: vi.fn(), fetchSessionTelemetry: vi.fn(() => Promise.reject(Error('No lap'))), fetchRaceDistances: vi.fn(() => Promise.reject(Error('No centreline'))),
  fetchSessionSequencePasses: vi.fn(() => Promise.resolve({ available: false, reason: 'Corner times are not built for this replay yet.' })) }));
// The 3D view needs WebGL: a stand-in shows which car it follows and switches back.
const waitFor3D = vi.hoisted(() => vi.fn<() => Promise<void>>());
function MockRace3DView({ followSlot, onToggleView, onInitialSettled, onInitialProgress }: {
  followSlot: number | null; onToggleView: () => void; onInitialSettled?: () => void; onInitialProgress?: (progress: SceneLoadProgress) => void;
}) {
  useEffect(() => {
    if (!onInitialSettled) return;
    onInitialProgress?.({ ...NO_LOAD_PROGRESS, track: 1 });
    let mounted = true;
    void waitFor3D().then(() => { if (mounted) onInitialSettled(); });
    return () => { mounted = false; };
  }, [onInitialSettled, onInitialProgress]);
  return <button type="button" data-testid="race-3d" onClick={onToggleView}>3D following {followSlot}</button>;
}
vi.mock('../../../../src/components/replay/race/Race3DView.js', () => ({ default: MockRace3DView }));
vi.mock('../../../../src/api/trackGeometryApi.js', () => ({ loadTrackBoundaryGeometry: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../../../src/api/sessionStrategyApi.js', () => ({ fetchSessionRadio: vi.fn() }));

const overview: RaceReplayOverview = {
  replayName: 'R1.Vcr', sessionType: 'Race', daylight: { sessionStartMinute: null, cloudCover: null, cloudField: null, cloudVariants: null }, startSec: 0, endSec: 200, windowSec: 60, trackVenue: 'Nowhere',
  cars: [
    { slot: 1, name: 'Ann', carClass: 'Hyper', carNumber: '7', isPlayer: true, sessionDriverOrdinal: 3, sessionLapOrdinals: { '1': 0, '2': 1 } },
    { slot: 2, name: 'Bea', carClass: 'GT3' },
  ],
  laps: [
    { slot: 1, lapNumber: 1, startSec: 0, endSec: 100, lapTimeSec: 100, isValid: true },
    { slot: 1, lapNumber: 2, startSec: 100, endSec: 200, lapTimeSec: 100, isValid: true },
    { slot: 2, lapNumber: 1, startSec: 0, endSec: 110, lapTimeSec: 110, isValid: true },
  ],
  runningOrder: [{ timeSec: 0, order: [1, 2] }],
  events: [{ kind: 'pit', timeSec: 30, slot: 1, pitLaneSec: 30, serviceSec: 20 }, { kind: 'contact', timeSec: 50, slot: 2, otherSlot: 1, impact: 4 }],
};

const replay = { filename: 'R1.Vcr', drivers: [] } as unknown as SessionReplay;

/** Both cars drive +X at 10 m/s, car 2 100 m behind. */
function poseWindow(index: number): RacePoseWindow {
  const count = 601;
  const data = new Float32Array(2 * count * RACE_POSE_CHANNEL_COUNT);
  for (let car = 0; car < 2; car++) for (let i = 0; i < count; i++) {
    const t = index * 60 + i / 10;
    // Ann is in the pit lane from 30 to 60 s.
    const inPit = car === 0 && t >= 30 && t < 60 ? 1 : 0;
    data.set([10 * t - car * 100, 0, car * 50, 0, Math.PI / 2, 0, 36, inPit], (car * count + i) * RACE_POSE_CHANNEL_COUNT);
  }
  return { fromSec: index * 60, hz: 10, count, slots: [1, 2], data };
}

/** The race view with its 2D/3D view held as the page holds it (the URL's `view`). */
function Held(props: Partial<React.ComponentProps<typeof RaceReplayView>>) {
  const [shown, setShown] = useState<'2d' | '3d'>(props.view ?? '2d');
  return <RaceReplayView sessionId="s1" onClose={vi.fn()} onOpenLap={vi.fn()} onStateChange={vi.fn()} initialTimeSec={30} {...props}
    view={shown} onViewChange={next => { setShown(next); props.onViewChange?.(next); }} />;
}

const view = (props: Partial<React.ComponentProps<typeof RaceReplayView>> = {}) => render(<Held {...props} />);

describe('RaceReplayView', () => {
  // The 3D view's code loaded first, as the lap view loads it ahead: imported lazily, its stand-in took over a second when other
  // test files ran beside this one.
  beforeAll(async () => { await loadRace3DView(); });
  beforeEach(() => {
    // The session replay as the race reads it: its overview (the header's drivers are none here).
    vi.mocked(fetchSessionReplay).mockResolvedValue(replay);
    vi.mocked(raceOverview).mockReturnValue(overview);
    vi.mocked(fetchRacePoseWindow).mockImplementation((_session, index) => Promise.resolve(poseWindow(index)));
    vi.mocked(fetchSessionRadio).mockResolvedValue([]);
    waitFor3D.mockResolvedValue(undefined);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('times radio captions on the shared clock across seeks and both views', async () => {
    const call = { id: 1, gameTime: 25, replayTimeSec: 32, lap: 1, priority: 1, family: 'clock', text: 'I-C green flag.', outcome: 'spoken' } as const;
    vi.mocked(fetchSessionRadio).mockResolvedValue([
      call, { ...call, id: 2, replayTimeSec: 33, text: 'Missed call.', outcome: 'expired' },
    ]);
    view();
    const slider = await screen.findByRole('slider', { name: 'Session time' });
    const caption = screen.getByRole('status', { name: 'Race radio' });
    expect(caption).toBeEmptyDOMElement();
    fireEvent.change(slider, { target: { value: '33' } });
    const radioText = await within(caption).findByText('I-C green flag.');
    expect(radioText).toBeVisible();
    expect(radioText.parentElement).toHaveClass('rounded-xl', 'border-lmu-border', 'bg-lmu-strip/95');
    fireEvent.keyDown(window, { key: 'r' });
    expect(await screen.findByTestId('race-3d')).toBeVisible();
    expect(screen.getByRole('status', { name: 'Race radio' })).toBe(caption);
    expect(caption).toHaveTextContent('I-C green flag.');
    fireEvent.change(slider, { target: { value: '36' } });
    expect(caption).toBeEmptyDOMElement();
    fireEvent.change(slider, { target: { value: '32' } });
    expect(caption).toHaveTextContent('I-C green flag.');
    fireEvent.change(slider, { target: { value: '31.9' } });
    expect(caption).toBeEmptyDOMElement();
  });

  it('shares the 3D module load between preloading and opening the view', () => {
    expect(loadRace3DView()).toBe(loadRace3DView());
  });

  it('skips the wait on the grid to the frame the followed car starts from', async () => {
    // Bea pulls away at 70 s, Ann (the player, followed) at 75 s, in the second window.
    vi.mocked(fetchRacePoseWindow).mockImplementation((_session, index) => {
      const window = poseWindow(index);
      for (let i = 0; i < window.count; i++) {
        const t = index * 60 + i / 10;
        if (t < 75) window.data[i * RACE_POSE_CHANNEL_COUNT + 6] = 0;
        if (t < 70) window.data[(window.count + i) * RACE_POSE_CHANNEL_COUNT + 6] = 0;
      }
      return Promise.resolve(window);
    });
    view({ initialTimeSec: 0 });
    fireEvent.click(await screen.findByRole('button', { name: /Skip to start/ }));
    expect(screen.getAllByLabelText('Session time')[0]).toHaveTextContent('1:14.9');
    expect(screen.queryByRole('button', { name: /Skip to start/ })).toBeNull();
    // Following Bea from the start, the skip lands on her start.
    cleanup();
    view({ initialTimeSec: 0, initialSlot: 2 });
    fireEvent.click(await screen.findByRole('button', { name: /Skip to start/ }));
    expect(screen.getAllByLabelText('Session time')[0]).toHaveTextContent('1:09.9');
  });

  it('has nothing to skip when the cars move from the start', async () => {
    view({ initialTimeSec: 0 });
    await screen.findAllByTestId('race-lap-ticks');
    await waitFor(() => expect(fetchRacePoseWindow).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Skip to start/ })).toBeNull();
  });


  it('shows every car on the map and in the standings, following the player', async () => {
    view();
    await waitFor(() => expect(document.querySelectorAll('[data-race-car]')).toHaveLength(2));
    const rows = screen.getAllByRole('button', { pressed: true });
    expect(rows.some(row => row.textContent?.includes('Ann'))).toBe(true);
    expect(screen.getByTestId('race-standings').textContent).toContain('Leader');
    expect(within(screen.getByTestId('race-standings')).getByText('You')).toBeTruthy();
    // The followed car's laps on the timeline; following Bea shows her one lap.
    expect(screen.getByTestId('race-lap-ticks').textContent).toBe('12');
    // The followed car's timing on the map: session time, its lap of the race's, the lap so far.
    const timing = screen.getByRole('complementary', { name: 'Lap and sector timing' });
    expect(screen.getByTestId('race-lap-heading').textContent).toMatch(/Session.*0:30.*Lap 1 \/ 2/);
    expect(within(timing).queryByRole('button', { name: 'Timing' })).toBeNull();
    fireEvent.click(within(screen.getByTestId('race-standings')).getByRole('button', { name: /Bea/ }));
    expect(screen.getByTestId('race-lap-ticks').textContent).toBe('1');
    // The gap column switches between the class leader and the car ahead.
    const gapMode = screen.getByRole('button', { name: 'Gap' });
    fireEvent.click(gapMode);
    expect(screen.getByRole('button', { name: 'Interval' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('fades a car in the pits on the map and in the standings', async () => {
    view({ initialTimeSec: 40 });
    await waitFor(() => expect(document.querySelectorAll('[data-race-car]')).toHaveLength(2));
    expect(document.querySelector('[data-race-car="1"]')!.getAttribute('opacity')).toBeNull();
    fireEvent.click(within(screen.getByTestId('race-standings')).getByRole('button', { name: /Bea/ }));
    expect(document.querySelector('[data-race-car="1"]')!.getAttribute('opacity')).toBe('0.4');
    expect(document.querySelector('[data-race-car="2"]')!.getAttribute('opacity')).toBeNull();
    expect(within(screen.getByTestId('race-standings')).getByRole('button', { name: /Ann/ }).className).toContain('text-lmu-faint');
  });

  it('follows a car on the map after a double click in the standings', async () => {
    view();
    await waitFor(() => expect(document.querySelectorAll('[data-race-car]')).toHaveLength(2));
    const toolbar = screen.getByTestId('map-controls-overlay');
    const followButton = () => within(toolbar).getAllByRole('button').find(button => /follow/i.test(button.getAttribute('aria-label') ?? button.title))!;
    expect(followButton().getAttribute('aria-pressed')).not.toBe('true');
    fireEvent.doubleClick(within(screen.getByTestId('race-standings')).getByRole('button', { name: /Bea/ }));
    expect(screen.getAllByRole('button', { pressed: true }).some(row => row.textContent?.includes('Bea'))).toBe(true);
    expect(followButton().getAttribute('aria-pressed')).toBe('true');
  });

  it('goes back through the page, not the browser history', async () => {
    const onClose = vi.fn();
    view({ onClose });
    await waitFor(() => expect(document.querySelectorAll('[data-race-car]')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('follows the car picked in the standings and opens its lap in the lap view', async () => {
    const onOpenLap = vi.fn();
    const onStateChange = vi.fn();
    view({ onOpenLap, onStateChange, initialTimeSec: 130 });
    await waitFor(() => expect(document.querySelectorAll('[data-race-car]')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: /Lap view/ }));
    expect(onOpenLap).toHaveBeenCalledWith(3, 1, 30); // 30 s into the lap, which starts at 100 s.
    // L does the same from anywhere on the page.
    fireEvent.keyDown(document.body, { key: 'l' });
    expect(onOpenLap).toHaveBeenCalledTimes(2);

    fireEvent.click(within(screen.getByTestId('race-standings')).getByRole('button', { name: /Bea/ }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Lap view/ }).disabled).toBe(true);
    // Nor with a car whose lap the view cannot open.
    fireEvent.keyDown(document.body, { key: 'l' });
    expect(onOpenLap).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(onStateChange).toHaveBeenLastCalledWith(130, 2));
  });

  it('seeks with the timeline and the arrow keys, and plays with Space', async () => {
    view();
    await waitFor(() => expect(document.querySelectorAll('[data-race-car]')).toHaveLength(2));
    const slider = screen.getAllByLabelText('Session time').find(element => element.tagName === 'INPUT')!;
    fireEvent.change(slider, { target: { value: '95' } });
    expect((slider as HTMLInputElement).value).toBe('95');
    act(() => { fireEvent.keyDown(window, { key: 'ArrowRight' }); });
    expect((slider as HTMLInputElement).value).toBe('100');
    // Ctrl steps 1 s; Ctrl with another key stays the browser's.
    act(() => { fireEvent.keyDown(window, { key: 'ArrowLeft', ctrlKey: true }); });
    expect((slider as HTMLInputElement).value).toBe('99');
    act(() => { fireEvent.keyDown(window, { key: 'End', ctrlKey: true }); });
    expect((slider as HTMLInputElement).value).toBe('99');
    act(() => { fireEvent.keyDown(window, { key: ' ' }); });
    expect(screen.getByRole('button', { name: 'Pause (Space)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '4x' }));
    expect(screen.getByRole('button', { name: '4x' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Pause (Space)' }));
  });

  it('takes the lap map toolbar and its keys from anywhere on the page', async () => {
    view();
    const toolbar = await screen.findByTestId('map-controls-overlay');
    expect(within(toolbar).queryByRole('button', { name: 'Full screen map' })).toBeNull();
    const zoom = () => toolbar.textContent;
    const before = zoom();
    act(() => { fireEvent.keyDown(window, { key: '+' }); });
    expect(zoom()).not.toBe(before);
    act(() => { fireEvent.keyDown(window, { key: '0' }); });
    expect(zoom()).toBe(before);
    const slider = screen.getAllByLabelText('Session time').find(element => element.tagName === 'INPUT') as HTMLInputElement;
    act(() => { fireEvent.keyDown(window, { key: 'End' }); });
    expect(slider.value).toBe('200');
    act(() => { fireEvent.keyDown(window, { key: 'Home' }); });
    expect(slider.value).toBe('0');
    act(() => { fireEvent.keyDown(window, { key: '.' }); });
    expect(screen.getByRole('button', { name: '2x' }).getAttribute('aria-pressed')).toBe('true');
    act(() => { fireEvent.keyDown(window, { key: '?' }); });
    expect(screen.getByRole('dialog', { name: 'Race replay shortcuts' })).toBeTruthy();
    expect(screen.getByRole('dialog')).toHaveTextContent('Switch to the 3D view');
  });

  it('switches to the 3D view with R', async () => {
    view();
    await screen.findByTestId('map-controls-overlay');
    act(() => { fireEvent.keyDown(window, { key: 'r' }); });
    expect((await screen.findByTestId('race-3d')).closest('[hidden]')).toBeNull();
  });

  it('lists the followed car incidents and jumps to just before one', async () => {
    view();
    const incidents = await screen.findByRole('combobox', { name: 'Incidents of the followed car' });
    expect(incidents.textContent).toContain('Incidents (2)');
    incidents.focus();
    fireEvent.click(incidents);
    const options = screen.getAllByRole('option');
    expect(options.map(option => option.textContent)).toEqual(['Pit stop20.0 s stopped0:30.0', 'ContactBea0:50.0']);
    fireEvent.click(options[1]);
    const slider = screen.getAllByLabelText('Session time').find(element => element.tagName === 'INPUT')!;
    expect((slider as HTMLInputElement).value).toBe('45');
    // The picker lets focus go: the replay's arrows step the clock at once.
    expect(document.activeElement).not.toBe(incidents);
    act(() => { fireEvent.keyDown(document.activeElement ?? window, { key: 'ArrowRight' }); });
    expect((slider as HTMLInputElement).value).toBe('50');
  });

  it('shows the tooltip of a car on the map while its car or standings row is under the pointer', async () => {
    view({ initialTimeSec: 150 });
    await waitFor(() => expect(document.querySelectorAll('[data-race-car]')).toHaveLength(2));
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerEnter(within(screen.getByTestId('race-standings')).getByRole('button', { name: /Bea/ }));
    expect(screen.getByRole('tooltip').textContent).toContain('Bea');
    expect(screen.getByRole('tooltip').textContent).toContain('P2GT3P1· Lap 1');
    fireEvent.pointerLeave(within(screen.getByTestId('race-standings')).getByRole('button', { name: /Bea/ }));
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerEnter(document.querySelector('[data-race-car="1"]')!);
    expect(screen.getByRole('tooltip').textContent).toContain('#7Ann (You)');
  });

  it('keeps the hovered driver as the map moves and the standings change under a stationary pointer', async () => {
    view({ initialTimeSec: 150 });
    await waitFor(() => expect(document.querySelectorAll('[data-race-car]')).toHaveLength(2));
    const list = screen.getByTestId('race-standings');
    const standings = within(list);
    const bea = standings.getByRole('button', { name: /Bea/ });
    const ann = standings.getByRole('button', { name: /Ann/ });
    fireEvent.pointerEnter(bea, { clientX: 1200, clientY: 180 });
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.closest('svg')).toBeNull();
    const position = tooltip.parentElement?.style.transform;
    fireEvent.change(screen.getByRole('slider', { name: 'Session time' }), { target: { value: '151' } });
    expect(screen.getByRole('tooltip')).toBe(tooltip);
    expect(tooltip.parentElement?.style.transform).not.toBe(position);
    fireEvent.pointerLeave(bea, { relatedTarget: ann, clientX: 1200, clientY: 180 });
    fireEvent.pointerEnter(ann, { relatedTarget: bea, clientX: 1200, clientY: 180 });
    expect(tooltip).toHaveTextContent('Bea');
    fireEvent.pointerMove(ann, { clientX: 1200, clientY: 181 });
    expect(tooltip).toHaveTextContent('Ann');
    fireEvent.pointerMove(list, { clientX: 1200, clientY: 650 });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('switches the race between the 2D map and the 3D view, keeping the followed car', async () => {
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Switch to 3D view' }));
    const scene = await screen.findByTestId('race-3d');
    expect(scene.textContent).toBe('3D following 1');
    expect(screen.queryByTestId('race-map-scene')).toBeNull();
    fireEvent.click(scene);
    await waitFor(() => expect(screen.getByTestId('race-map-scene')).toBeTruthy());
    // Kept loaded behind the 2D map, hidden: opening it again does not rebuild it.
    expect(document.querySelector('[data-testid="race-3d"]')?.closest('[hidden]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to 3D view' }));
    expect(screen.getByTestId('race-3d').closest('[hidden]')).toBeNull();
    expect(screen.queryByTestId('race-map-scene')).toBeNull();
  });

  it('renders the app loading indicator while the session replay overview is loading', () => {
    vi.mocked(fetchSessionReplay).mockReturnValueOnce(new Promise(() => {}));
    view();
    expect(screen.getByTestId('race-replay-loading')).toBeInTheDocument();
    expect(screen.getByText('Loading Session Replay')).toBeInTheDocument();
  });

  it('keeps the same loading indicator through the overview and the first map window', async () => {
    let resolveReplay!: (value: SessionReplay) => void;
    let resolveWindow!: (window: RacePoseWindow) => void;
    vi.mocked(fetchSessionReplay).mockReturnValueOnce(new Promise(resolve => { resolveReplay = resolve; }));
    vi.mocked(fetchRacePoseWindow).mockReturnValueOnce(new Promise(resolve => { resolveWindow = resolve; }));
    view();
    const loading = screen.getByTestId('race-replay-loading');
    const quote = within(loading).getByTestId('loading-quote-badge');
    resolveReplay(replay);
    await within(loading).findByText('Preparing the circuit and car positions…');
    expect(screen.getByTestId('race-replay-loading')).toBe(loading);
    expect(within(loading).getByTestId('loading-quote-badge')).toBe(quote);
    expect(screen.queryByTestId('race-map-loading')).toBeNull();
    resolveWindow(poseWindow(0));
    expect(await screen.findByTestId('race-map-scene')).toBeVisible();
    // The map reports readiness after mounting. The parent then removes its loading overlay.
    await waitFor(() => expect(screen.queryByTestId('race-replay-loading')).toBeNull());
  });

  it('keeps the 3D loader in the same place as it goes from overview to scenery progress', async () => {
    let resolveReplay!: (value: SessionReplay) => void;
    let resolveScene!: () => void;
    vi.mocked(fetchSessionReplay).mockReturnValueOnce(new Promise(resolve => { resolveReplay = resolve; }));
    waitFor3D.mockReturnValueOnce(new Promise(resolve => { resolveScene = resolve; }));
    view({ view: '3d' });
    const loading = screen.getByTestId('race-replay-loading');
    const quote = within(loading).getByTestId('loading-quote-badge');
    expect(loading).toHaveTextContent('Preparing the session overview…');
    resolveReplay(replay);
    await within(loading).findByText('Loading scenery');
    expect(screen.getByTestId('race-replay-loading')).toBe(loading);
    expect(within(loading).getByTestId('loading-quote-badge')).toBe(quote);
    expect(within(loading).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10');
    expect(screen.queryByRole('button', { name: '3D following 1' })).toBeNull();
    resolveScene();
    expect(await screen.findByRole('button', { name: '3D following 1' })).toBeVisible();
    expect(screen.queryByTestId('race-replay-loading')).toBeNull();
  });

  it('anchors the first 3D switch loader to the same page position as the 2D startup loader', async () => {
    let resolveScene!: () => void;
    waitFor3D.mockReturnValueOnce(new Promise(resolve => { resolveScene = resolve; }));
    view();
    const startup = screen.getByTestId('race-replay-loading');
    expect(startup).toHaveClass('absolute', 'top-1/2', '-translate-y-6');
    expect(within(startup).queryByRole('progressbar')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Switch to 3D view' }));
    const switching = screen.getByTestId('race-replay-loading');
    expect(switching.className).toBe(startup.className);
    expect(switching).toHaveTextContent('Loading 3D replay');
    expect(within(switching).getByRole('progressbar')).toBeVisible();
    resolveScene();
    await waitFor(() => expect(screen.queryByTestId('race-replay-loading')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '3D following 1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Switch to 3D view' }));
    expect(screen.queryByTestId('race-replay-loading')).toBeNull();
  });

  it('offers a retry when the race replay cannot load', async () => {
    vi.mocked(fetchSessionReplay).mockRejectedValueOnce(new Error('No replay'));
    view();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('No replay'));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});

describe('race replay locators', () => {
  it('opens on the URL time, else the start of the asked lap, else the session start', () => {
    expect(initialRaceTime(overview, 42, 1, 2)).toBe(42);
    expect(initialRaceTime(overview, null, 1, 2)).toBe(100);
    expect(initialRaceTime(overview, null, 9, 9)).toBe(0);
    // The lap view's cursor: seconds into the lap, kept within it.
    expect(initialRaceTime(overview, null, 1, 2, 12.5)).toBe(112.5);
    expect(initialRaceTime(overview, null, 1, 2, -0.01)).toBe(100);
  });

  it('finds the lap a session driver is on', () => {
    expect(lapAt(overview, 1, 150)).toEqual({ driverOrdinal: 3, lapOrdinal: 1, lapNumber: 2, startSec: 100 });
    expect(lapAt(overview, 1, 500)).toEqual({ driverOrdinal: 3, lapOrdinal: 1, lapNumber: 2, startSec: 100 });
    expect(lapAt(overview, 2, 50)).toBeNull();
  });

  it('draws the fastest lap as the road where the layout has no track geometry', async () => {
    const corners = [[0, 0], [400, 0], [400, 200], [0, 200]].map(([x, z]) => ({ x, z }));
    vi.mocked(fetchSessionTelemetry).mockResolvedValueOnce({ points: corners } as never);
    view();
    const road = (await screen.findByTestId('gps-map-background')).querySelector('path');
    expect(road?.getAttribute('d')).toMatch(/^M .* L .* L .* L .* Z$/);
    expect(fetchSessionTelemetry).toHaveBeenCalledTimes(1);
    expect(fetchSessionTelemetry).toHaveBeenCalledWith('s1', expect.objectContaining({ driverOrdinal: 3, lapOrdinal: 0, source: 'vcr' }), expect.anything());
  });
});

const lap = (slot: number, lapNumber: number, lapTimeSec: number | null, isValid = true) => ({ slot, lapNumber, startSec: 0, endSec: 0, lapTimeSec, isValid });

describe('drivenLineLap', () => {
  it('takes the fastest valid lap of a session driver, an invalid one only when there is no other', () => {
    expect(drivenLineLap({ cars: overview.cars, laps: [lap(1, 1, 100), lap(1, 2, 95), lap(2, 1, 80)] })).toEqual({ driverOrdinal: 3, lapOrdinal: 1 });
    expect(drivenLineLap({ cars: overview.cars, laps: [lap(1, 1, 100), lap(1, 2, 90, false)] })).toEqual({ driverOrdinal: 3, lapOrdinal: 0 });
    expect(drivenLineLap({ cars: overview.cars, laps: [lap(1, 1, null), lap(1, 2, 90, false)] })).toEqual({ driverOrdinal: 3, lapOrdinal: 1 });
    expect(drivenLineLap({ cars: overview.cars, laps: [lap(2, 1, 80)] })).toBeNull();
  });
});
