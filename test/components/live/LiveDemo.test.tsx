import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, cleanup, waitFor, within } from '@testing-library/react';
import { LivePage } from '../../../src/components/live/LivePage.js';
import LiveDemoPage from '../../../src/components/live/demo/LiveDemoPage.js';
import { createDemoState } from '../../../src/components/live/demo/demoScenarios.js';
import { FakeEventSource } from '../../helpers/fakeEventSource.js';
import { currentUrl } from '../../helpers/location.js';

const picker = (name: RegExp | string) => screen.getByRole('combobox', { name });
/** Opens the shared dropdown and clicks the option with that value. */
function pick(name: RegExp | string, value: string): void {
  fireEvent.click(picker(name));
  const option = document.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`);
  if (!option) throw new Error(`No option ${value}`);
  fireEvent.click(option);
}

const strategyPanel = () => screen.getByTestId('live-race-strategy');

describe('offline live dashboard demo', () => {
  beforeEach(() => {
    FakeEventSource.install();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.mocked(global.fetch).mockClear();
    window.history.replaceState(null, '', '/live?demo=1');
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('opts into the production route without opening a game stream or fetching data', async () => {
    render(<LivePage />);
    expect(await screen.findByRole('complementary', { name: 'Offline demo controls' })).toBeInTheDocument();
    expect(screen.getByTestId('live-race-plan')).toHaveAttribute('data-mode', 'stint');
    expect(FakeEventSource.instances).toHaveLength(0);
    expect(vi.mocked(global.fetch).mock.calls.every(([url]) => url === '/api/live/settings')).toBe(true);
  });

  it.each(['garage-qualifying', 'garage-sprint', 'garage-race'])('keeps the fuel ratio visible in %s', id => {
    window.history.replaceState(null, '', `/live?demo=1&scenario=${id}`);
    render(<LiveDemoPage />);
    expect(screen.getByText('FUEL RATIO')).toBeInTheDocument();
    expect(screen.getByText('0.95')).toBeInTheDocument();
    expect(screen.getByText('0.90')).toBeInTheDocument();
    expect(createDemoState(id).snapshot?.strategy?.fuelRatio).toMatchObject({ source: 'game', pairedLaps: 0 });
    expect(createDemoState('race', 'LMP2').snapshot?.strategy?.fuelRatio).toBeNull();
  });

  it('selects, deep-links, wraps and preserves unrelated query parameters', () => {
    window.history.replaceState(null, '', '/live?demo=1&keep=yes');
    render(<LiveDemoPage />);
    pick(/Scenario/, 'damage-flat');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('PIT NOW');
    expect(currentUrl()).toContain('scenario=damage-flat');
    expect(currentUrl()).toContain('keep=yes');
    pick(/Scenario/, 'disconnected');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('DATA LOST');
    pick(/Scenario/, 'corners');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(picker(/Scenario/)).toHaveAttribute('data-value', 'connecting');
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(picker(/Scenario/)).toHaveAttribute('data-value', 'corners');
  });

  it('steps through the scenarios with the left and right arrows, but not while a list has the keys', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=corners');
    render(<LiveDemoPage />);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(picker(/Scenario/)).toHaveAttribute('data-value', 'connecting');
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(picker(/Scenario/)).toHaveAttribute('data-value', 'corners');
    fireEvent.keyDown(window, { key: 'ArrowRight', ctrlKey: true });
    fireEvent.keyDown(picker(/Scenario/), { key: 'ArrowRight' });
    expect(picker(/Scenario/)).toHaveAttribute('data-value', 'corners');
  });

  it('tours scenarios until stopped and cleans timers on exit', () => {
    vi.useFakeTimers();
    const view = render(<LiveDemoPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Tour all · 5 s each' }));
    expect(picker(/Scenario/)).toHaveAttribute('data-value', 'connecting');
    act(() => { vi.advanceTimersByTime(5000); });
    expect(picker(/Scenario/)).toHaveAttribute('data-value', 'offline');
    fireEvent.click(screen.getByRole('button', { name: 'Stop tour' }));
    act(() => { vi.advanceTimersByTime(10000); });
    expect(picker(/Scenario/)).toHaveAttribute('data-value', 'offline');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Animate pedals' }));
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('animates the pedals on track until turned off', () => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/live?demo=1&scenario=race');
    render(<LiveDemoPage />);
    const before = vi.getTimerCount();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Animate pedals' }));
    expect(vi.getTimerCount()).toBe(before + 1);
    act(() => { vi.advanceTimersByTime(200); });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Animate pedals' }));
    expect(screen.getByRole('checkbox', { name: 'Animate pedals' })).not.toBeChecked();
  });

  it('falls back for an unknown scenario and keeps a visible demo label when controls are hidden', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=invalid');
    render(<LiveDemoPage />);
    expect(screen.getByRole('status')).toHaveTextContent('Unknown scenario');
    fireEvent.click(screen.getByRole('button', { name: 'Hide controls' }));
    expect(screen.getByText('DEMO · SAMPLE DATA')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show controls' }));
    expect(screen.getByRole('link', { name: 'Exit demo' })).toHaveAttribute('href', '/live');
  });

  it('steps through session preparation, out laps, practice and qualifying results and race start in weekend order', () => {
    render(<LiveDemoPage />);
    for (const [from, next] of [
      ['garage-practice', 'garage-practice-light'], ['garage-practice-light', 'practice-out-lap'], ['invalid-lap', 'result-practice'], ['result-practice', 'garage-practice-qualifying'], ['garage-practice-qualifying', 'garage-qualifying'],
      ['garage-qualifying', 'garage-qualifying-sprint'], ['garage-qualifying-sprint', 'qualifying-out-lap'], ['positive-delta', 'result-qualifying'],
      ['result-qualifying', 'result-qualifying-settled'], ['garage-race', 'pit-lane-start'], ['pit-lane-start', 'start-0'], ['start-0', 'start-3'],
      ['start-3', 'start-4'], ['pit-entering', 'pit-stopped'], ['pit-stopped', 'pit-exiting'],
      ['last-lap', 'finished'], ['finished', 'result-race'],
    ]) {
      pick(/Scenario/, from);
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(picker(/Scenario/)).toHaveAttribute('data-value', next);
    }
  });

  it('opens the tentative corner speed preview from the picker and returns to race scenarios', () => {
    render(<LiveDemoPage />);
    pick(/Scenario/, 'corners');
    expect(screen.getByLabelText('Minimum speed 84 kilometres per hour')).toHaveTextContent('84');
    expect(screen.getByLabelText('Reference speed 92 kilometres per hour')).toHaveTextContent('92');
    expect(screen.getByLabelText('Lost 0.24 seconds')).toBeInTheDocument();
    expect(screen.getAllByTestId('live-frame')).toHaveLength(1);
    expect(currentUrl()).toContain('scenario=corners');
    expect(document.title).toBe('LMU Live · Demo');
    pick(/Scenario/, 'race');
    expect(screen.getByTestId('live-race-plan')).toBeInTheDocument();
    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it('plans the race before qualifying (stops, VE, race tyres), qualifying on soft only for a car that has it', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=tyre-strategy-quali&carClass=Hyper');
    render(<LiveDemoPage />);
    expect(strategyPanel()).toHaveTextContent('RACE STRATEGY · NO TYRE CHANGE60 MIN · ~38 LAPS');
    expect(strategyPanel()).toHaveTextContent('STOPS1· LAP 24VE START100%VE TO FINISH58%');
    expect(strategyPanel()).toHaveTextContent('TYRES STARTNEW MEDTYRES AT STOPNO CHANGETREAD AT FLAG~70%');
    expect(strategyPanel()).toHaveTextContent('NEXT BEST · NEW TYRES AT THE STOP · +12.0 s · AT STOP NEW MED');
    expect(screen.getByText('FIT SOFT')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('QUALIFYING · 10 MIN · ~7 LAPS');
    cleanup();
    window.history.replaceState(null, '', '/live?demo=1&scenario=tyre-strategy-quali');
    render(<LiveDemoPage />);
    expect(screen.queryByText('FIT SOFT')).toBeNull();
    expect(strategyPanel()).toHaveTextContent('TYRES STARTNEW MED');
  });

  it('plans a sprint with no stop: only the VE to load, no next best', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=garage-qualifying-sprint&carClass=Hyper');
    render(<LiveDemoPage />);
    const strategy = screen.getByTestId('live-race-strategy');
    expect(strategy).toHaveTextContent('RACE STRATEGY20 MIN · ~13 LAPS · FROM YOUR LAST 3 RACES');
    expect(strategy).not.toHaveTextContent('NO STOP');
    expect(strategy).toHaveTextContent('STOPSNONEVE START54%TYRES STARTNEW MEDTREAD AT FLAG~90%');
    expect(strategy).not.toHaveTextContent('TYRES AT STOP');
    expect(strategy).not.toHaveTextContent('NEXT BEST');
  });

  it('shows the race strategy in the real garage before the race too', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=garage-race&carClass=Hyper');
    render(<LiveDemoPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('RACE · 60 MIN · ~39 LAPS');
    expect(screen.getByTestId('live-race-strategy')).toHaveTextContent('RACE STRATEGY · NO TYRE CHANGE');
    expect(screen.queryByTestId('live-preparation-laps')).toBeNull();
  });

  it('carries the call for the next stop on the MFD tyre cell, and says when the plan changed and why', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=strategy-changed&carClass=Hyper');
    render(<LiveDemoPage />);
    expect(screen.getByTestId('live-race-cell-2')).toHaveTextContent('TYRES · MFDNEW MEDIUMPLAN CHANGED');
    // The demo stops on the straight after the line: the strip has the pedal trace's place.
    expect(screen.getByTestId('demo-tyre-plan')).toHaveTextContent('PLAN CHANGEDTYRES WEARING FASTLAP 19 · VE 72% · NEW MED');
    expect(screen.queryByTestId('pedal-trace')).toBeNull();
  });

  it('shows the next MFD setup in full from the start of the stint, in the same place to the stop, quiet once set', () => {
    render(<LiveDemoPage />);
    for (const [id, mode] of [['race', 'stint'], ['pit-three', 'stint'], ['pit-exiting', 'stint'], ['overuse', 'pit'], ['multi-stop', 'stint'],
      ['rain', 'stint'], ['pit-soon', 'pit'], ['pit-one', 'pit'], ['pit-this-lap', 'pit']] as const) {
      pick(/Scenario/, id);
      const resource = createDemoState(id).snapshot!.strategy!.resource!;
      expect(screen.getByTestId('live-race-plan')).toHaveAttribute('data-mode', mode);
      expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent(`VE · MFD${resource.race!.neededAfterStop}%`);
      expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('AT PIT ~');
      expect(screen.getByTestId('live-race-cell-2')).toHaveTextContent('TYRES · MFDNO CHANGE');
    }
    // The usual stint: the MFD already holds the stop's VE and no tyre change, so nothing asks to be changed.
    pick(/Scenario/, 'race');
    expect(screen.getByTestId('live-race-cell-1')).not.toHaveTextContent('SET');
    expect(screen.getByTestId('live-race-cell-2')).not.toHaveTextContent('SET');
    // Short on the MFD, it asks for the raise.
    pick(/Scenario/, 'pit-this-lap');
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('SET 50% · RAISE');
    pick('Car class', 'LMP2');
    pick(/Scenario/, 'race');
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('FUEL · MFD');
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('L');
    expect(screen.queryByText('FUEL RATIO')).not.toBeInTheDocument();
  });

  it('calls the whole stop when the VE plan changes, the tyres standing', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=strategy-changed-ve&carClass=Hyper');
    render(<LiveDemoPage />);
    expect(screen.getByTestId('live-race-action')).toHaveTextContent('PIT IN8LAPS');
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('VE · MFD58%');
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('PLAN CHANGED');
    expect(screen.getByTestId('live-race-cell-2')).toHaveTextContent('TYRES · MFDNO CHANGE');
    expect(screen.getByTestId('demo-tyre-plan')).toHaveTextContent('PLAN CHANGEDUSING LESS VELAP 21 · VE 58% · NO CHANGE');
  });

  it('plans the race in the practice garage, no practice lap needed', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=garage-practice&carClass=Hyper');
    render(<LiveDemoPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('PRACTICE · 60 MIN');
    expect(screen.getByTestId('live-race-strategy')).toHaveTextContent('RACE STRATEGY · NO TYRE CHANGE');
    expect(screen.getByTestId('live-race-strategy')).toHaveTextContent('STOPS1· LAP 24VE START100%VE TO FINISH58%');
  });

  it('shows the race layout: the place in the bar, the plan over the lap history, damage in the bar place', () => {
    render(<LiveDemoPage />);
    pick(/Scenario/, 'sprint');
    expect(screen.getByTestId('live-race-plan')).toHaveAttribute('data-mode', 'sprint');
    expect(screen.getByTestId('live-bar-place')).toHaveTextContent('P3');
    expect(screen.queryByTestId('live-race-position')).toBeNull();
    expect(screen.getByTestId('live-race-action')).toHaveTextContent('ESTIMATED LAP');
    expect(screen.getByTestId('live-history-current')).toBeInTheDocument();
    // The last lap shows even when invalid, muted; no tyre temperature; the BEST row closes the table.
    expect(screen.getByTestId('live-history-latest')).toHaveClass('text-lmu-muted');
    expect(screen.getAllByTestId('live-history-row')).toHaveLength(1);
    expect(screen.queryByTestId('live-tyre-avg')).toBeNull();
    expect(screen.getByTestId('live-history-best')).toBeInTheDocument();
    pick(/Scenario/, 'no-stop');
    expect(screen.getByTestId('live-race-plan')).toHaveAttribute('data-mode', 'sprint');
    expect(screen.getAllByTestId('live-history-row')).toHaveLength(1);
    pick(/Scenario/, 'damage-body');
    expect(screen.getByTestId('live-damage-row')).toBeInTheDocument();
    expect(screen.getByTestId('live-race-plan')).toBeInTheDocument();
    expect(screen.queryByTestId('live-bar-place')).toBeNull();
    expect(within(screen.getByTestId('live-damage-row')).getByTestId('live-status')).toHaveTextContent('LIVE');
    expect(screen.queryByTestId('live-history-row')).toBeNull();
    expect(screen.getByTestId('pedal-trace')).toBeInTheDocument();
  });

  it('deep-links a class, keeps it across scenarios and switches fuel and VE preparation', () => {
    window.history.replaceState(null, '', '/live?demo=1&scenario=garage-qualifying&carClass=LMP3');
    render(<LiveDemoPage />);
    expect(picker('Car class')).toHaveAttribute('data-value', 'LMP3');
    expect(screen.getByTestId('car-class-badge')).toHaveTextContent('LMP3');
    expect(screen.getByText('FUEL')).toBeInTheDocument();
    expect(screen.queryByText('FUEL RATIO')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(currentUrl()).toContain('carClass=LMP3');
    pick(/Scenario/, 'qualifying-out-lap');
    expect(screen.getByTestId('live-estimated-lap')).toHaveTextContent('OUT LAP');
    pick(/Scenario/, 'garage-sprint');
    pick('Car class', 'GT3');
    expect(screen.getByText('VE')).toBeInTheDocument();
    expect(screen.getByText('FUEL RATIO')).toBeInTheDocument();
    expect(currentUrl()).not.toContain('carClass=');
    pick(/Scenario/, 'corners');
    expect(screen.getByTestId('car-class-badge')).toHaveTextContent('GT3');
    expect(FakeEventSource.instances).toHaveLength(0);
    expect(vi.mocked(global.fetch).mock.calls.every(([url]) => url === '/api/live/settings')).toBe(true);
  });

  it('defaults to GT3 for absent or invalid class parameters', () => {
    window.history.replaceState(null, '', '/live?demo=1&carClass=spaceship');
    render(<LiveDemoPage />);
    expect(screen.getByRole('status')).toHaveTextContent('Unknown car class');
    expect(screen.getByTestId('car-class-badge')).toHaveTextContent('GT3');
    expect(picker('Car class')).toHaveAttribute('data-value', 'GT3');
    expect(createDemoState('garage-practice').snapshot?.identity?.carClass).toBe('GT3');
    pick('Car class', 'LMP2');
    pick('Car class', 'GT3');
    expect(currentUrl()).not.toContain('carClass=');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('uses the saved trace duration in the corner demo and refreshes settings on focus', async () => {
    let seconds = 60;
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ autoOpen: true, reserveSeconds: 90, pedalTraceSeconds: seconds }) })));
    window.history.replaceState(null, '', '/live?demo=1&scenario=corners');
    render(<LiveDemoPage />);
    await waitFor(() => expect(screen.getByTestId('pedal-trace')).toHaveAttribute('data-window-seconds', '60'));
    seconds = 10;
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(screen.getByTestId('pedal-trace')).toHaveAttribute('data-window-seconds', '10'));
    pick(/Scenario/, 'garage-qualifying');
    // The saved 90 s reserve, not the default 45 s: 28 % to set.
    expect(screen.getByRole('region', { name: 'Session state' })).toHaveTextContent('TO SETIN GARAGEVEFROM YOUR RACES HERE28%');
    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it('keeps working with default duration when settings are unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('Offline'))));
    render(<LiveDemoPage />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByTestId('pedal-trace')).toHaveAttribute('data-window-seconds', '30');
  });

  it('keeps the normal live stream when demo is explicitly disabled', () => {
    window.history.replaceState(null, '', '/live?demo=false');
    render(<LivePage />);
    expect(FakeEventSource.instances.map(s => s.url)).toEqual(['/api/live/stream']);
    expect(screen.queryByText('DEMO · SAMPLE DATA')).not.toBeInTheDocument();
  });
});
