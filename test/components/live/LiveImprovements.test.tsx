import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LivePage } from '../../../src/components/live/LivePage.js';
import { LiveStateScreen } from '../../../src/components/live/LiveStateScreen.js';
import { racePlanView } from '../../../src/components/live/race/raceAction.js';
import { LiveDashboardView } from '../../../src/components/live/display/LiveDashboardView.js';
import { PedalBuffer } from '../../../src/components/live/pedalBuffer.js';
import { LiveTimingStore } from '../../../src/api/liveStream.js';
import { liveScreen } from '../../../src/components/live/liveScreens.js';
import { LiveSessionReview } from '../../../src/components/live/summary/LiveSessionReview.js';
import { FakeEventSource } from '../../helpers/fakeEventSource.js';
import { liveSession, liveSnapshot, liveStrategy } from '../../helpers/liveSnapshot.js';
import type { LiveSessionResult } from '../../../shared/types/liveInsights.js';
import { planGarage } from '../../../shared/domain/live/liveResourcePlan.js';

const result: LiveSessionResult = { kind: 'qualifying', settled: true, trackName: 'Bahrain', vehicleName: 'Ferrari', classPlace: 4, overallPlace: 12, finishStatus: 1,
  bestLap: 121.406, cleanAverage: 122, cleanLaps: 3, completeHistory: true, pitStops: 0, resourceKind: 've', resourceRemaining: 20,
  actualPerLap: 2.5, plannedPerLap: 2.6, tyreTread: 0.93 };

const review = (patch: Partial<LiveSessionResult>) => render(<LiveSessionReview snapshot={liveSnapshot()} result={{ ...result, ...patch }} />);

const send = (kind: 'qualifying' | 'race', settled = true) => act(() => FakeEventSource.byUrl('/api/live/stream').emit('snapshot', liveSnapshot({
  lifecycle: 'garage', session: liveSession({ kind, inRealtime: false, gamePhase: 8 }), result: { ...result, kind, completeHistory: false, settled },
  audit: { runId: 'saved-session', status: 'recording' },
  identity: { layoutKey: 'bahrain_wec', layoutName: 'Bahrain', carClass: 'GT3', vehicleModel: null, personalBestSeconds: 121 },
})));

describe('live dashboard improvements', () => {
  it('shows the estimated first pit lap in the planned-stop preparation preview', () => {
    const garage = { ...planGarage({ kind: 've', formationLap: true, sessionSeconds: 2700, lapSeconds: 121.4, perLap: 4.5,
      perLapSource: 'measured', lapsMeasured: 8, reserveLaps: .5, capacity: 100, setInGarage: 100 }), tyres: null };
    const makeScreen = () => liveScreen(liveSnapshot({ lifecycle: 'garage', strategy: liveStrategy({ garage }) }));
    const { rerender } = render(<LiveStateScreen screen={makeScreen()} />);
    expect(screen.getByText('45 MIN · 1 STOP PLANNED · PIT ~LAP 21')).toBeInTheDocument();
    garage.firstPitLap = null;
    rerender(<LiveStateScreen screen={makeScreen()} />);
    expect(screen.getByText('45 MIN · 1 STOP PLANNED · PIT LAP UNKNOWN')).toBeInTheDocument();
  });
  it('keeps the stop plan on the formation lap, until the race plan takes over at the green flag', () => {
    const garage = { ...planGarage({ kind: 've', formationLap: true, sessionSeconds: 2700, lapSeconds: 121.4, perLap: 4.5,
      perLapSource: 'measured', lapsMeasured: 8, reserveLaps: .5, capacity: 100, setInGarage: 100 }), tyres: null };
    const snapshot = liveSnapshot({ lifecycle: 'starting', strategy: liveStrategy({ garage }) });
    snapshot.session!.gamePhase = 3;
    // The stop reads as it will at the green: the countdown, and the load against what the MFD holds, to set it now.
    const start = liveScreen(snapshot);
    expect(start).toMatchObject({ title: 'FORMATION LAP', note: '', checks: [] });
    expect(start.startPlan).toMatchObject({ mode: 'stint', action: { label: 'PIT IN', value: '20', unit: 'LAPS' } });
    expect(start.startPlan!.cells[0]).toMatchObject({ label: 'VE · MFD', value: `${garage.firstStop!.neededAfterStop}`, note: 'SET 50%' });
    render(<LiveDashboardView snapshot={snapshot} connection="live" timing={new LiveTimingStore()} buffer={new PedalBuffer()} />);
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('VE · MFD');
    expect(screen.getByRole('region', { name: 'Race start' })).toHaveTextContent('FORMATION LAP');
    expect(screen.getByTestId('live-setup-confirm')).toBeInTheDocument();
    // The stop's lap unknown: the text only. On the grid the garage checklist has the screen.
    garage.firstStop = null;
    expect(liveScreen(snapshot)).toMatchObject({ title: 'RACE STARTING', note: 'FORMATION LAP · 1 STOP PLANNED · PIT ~LAP 21' });
    expect(liveScreen(snapshot).startPlan).toBeUndefined();
    snapshot.session!.gamePhase = 0;
    expect(liveScreen(snapshot).startPlan).toBeUndefined();
  });
  it('omits repeated matching settings and routine counts while retaining actual mismatches and uncertainty', () => {
    const strategy = liveStrategy();
    strategy.resource!.race!.pitInLaps = 1;
    strategy.resource!.race!.neededAfterStop = 50;
    strategy.fuelRatio = { recommended: .84, source: 'measured', pairedLaps: 8, garageSetting: .84, mfdSetting: .84, excessLitres: 0, fuelBiasLaps: .3 };
    strategy.forecast = { change: 'rain', chance: 80, atSeconds: 2000, lap: 18 };
    const matching = racePlanView(liveSnapshot({ strategy }));
    expect(matching.cells[0].note).toBeUndefined();
    expect(matching.cells[0].detail).toBe('AT PIT ~5%');
    expect(matching.cells[1].note).toBeUndefined();
    // The ratio holds the car column with a stop to set it at; the forecast is in the session bar.
    expect(matching.cells[2]).toMatchObject({ label: 'FUEL RATIO', value: '0.84' });
    expect(matching.cells[2]?.note).toBeUndefined();
    strategy.pit!.mfd!.resourceValue = 40;
    expect(racePlanView(liveSnapshot({ strategy })).cells[0].note).toBe('SET 40% · RAISE');
    strategy.pit!.mfd!.resourceValue = null;
    expect(racePlanView(liveSnapshot({ strategy })).cells[0].note).toBe('MFD NOT READ');
  });
  it('keeps the finish-covered view to pace, finish resource and tread, with no unchangeable ratio or routine subtitles', () => {
    const strategy = liveStrategy();
    strategy.resource!.race = { ...strategy.resource!.race!, finishReachable: true, atFinish: 7, pitInLaps: null };
    strategy.fuelRatio = { recommended: .84, source: 'measured', pairedLaps: 8, mfdSetting: .8, garageSetting: .84, excessLitres: 0, fuelBiasLaps: .3 };
    strategy.tyres!.coverage = { target: 'finish', projectedTread: .87, setsNeeded: 0, availableSetsCover: true };
    const view = racePlanView(liveSnapshot({ strategy }));
    expect(view.mode).toBe('sprint');
    expect(view.action.note).toBeUndefined();
    expect(view.cells[2]).toBeNull();
    expect(view.cells[0].note).toBeUndefined();
    expect(view.cells[1]).toMatchObject({ label: 'TREAD AT FINISH', value: '~87' });
    expect(view.cells[1].note).toBeUndefined();
    expect(view.cells[1].detail).toBeUndefined();
    strategy.tyres!.coverage.projectedTread = .45;
    expect(racePlanView(liveSnapshot({ strategy })).cells[1]).toMatchObject({ note: 'BELOW 50% CHANGE', tone: 'warn' });
    strategy.tyres!.coverage.projectedTread = .39;
    expect(racePlanView(liveSnapshot({ strategy })).cells[1]).toMatchObject({ note: 'BELOW 40% MIN', tone: 'loss' });
  });

  it('requests a new set without inventing a compound when the fitted compound is unknown', () => {
    const strategy = liveStrategy();
    strategy.resource!.race!.pitInLaps = 0;
    strategy.pit!.mfd!.tyres = 'No Change';
    strategy.tyres = { ...strategy.tyres!, compound: null, coverage: { target: 'pit', projectedTread: .35, setsNeeded: 1, availableSetsCover: true } };
    expect(racePlanView(liveSnapshot({ strategy })).cells[1]).toMatchObject({ value: 'NEW SET', note: 'SET NO CHANGE' });
  });
  beforeEach(() => { FakeEventSource.install(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('promotes a modest measured saving scenario without claiming it is achievable, and keeps pit advice for a large deficit', () => {
    const strategy = liveStrategy();
    const resource = { ...strategy.resource!, saving: { targetPerLap: 2.4, savePerLap: 0.1, savePercent: 4, shortfall: 1, source: 'measured' as const } };
    const snapshot = liveSnapshot({ strategy: { ...strategy, resource } });
    expect(racePlanView(snapshot)).toMatchObject({ mode: 'saving', action: { label: 'SAVE TO FINISH', value: '4', unit: '%', note: 'OR PIT IN 6 LAPS' } });
    // The target is the energy column's; nothing repeats it in the car column.
    expect(racePlanView(snapshot).cells[0]).toMatchObject({ label: 'VE / LAP TARGET', value: '2.4', note: 'NOW 2.5%', detail: 'SHORT 1%' });
    expect(racePlanView(snapshot).cells[2]).toBeNull();
    resource.saving.savePercent = 30;
    expect(racePlanView(snapshot).mode).toBe('stint');
    resource.saving.savePercent = 4; resource.lapsMeasured = 1;
    expect(racePlanView(snapshot).mode).toBe('stint');
  });

  it('shows actual pit settings alongside targets and flags a tyre change when projected tread runs out', () => {
    const strategy = liveStrategy();
    const view = racePlanView(liveSnapshot({ strategy: { ...strategy,
      resource: { ...strategy.resource!, race: { ...strategy.resource!.race!, pitInLaps: 1 } },
      pit: { ...strategy.pit!, mfd: { resourceValue: 20, resourceText: '20%', tyres: 'No Change', repair: 'Repair All', fuelRatio: 0.8 } },
      tyres: { ...strategy.tyres!, coverage: { target: 'pit', projectedTread: 0.35, setsNeeded: 1, availableSetsCover: true } },
      fuelRatio: { recommended: 0.84, source: 'measured', pairedLaps: 5, mfdSetting: 0.8, garageSetting: 0.86, excessLitres: 0, fuelBiasLaps: -0.5 },
    } }));
    expect(view.cells[0]).toMatchObject({ note: 'SET 20% · RAISE', detail: 'AT PIT ~5%' });
    expect(view.cells[1]).toMatchObject({ value: 'NEW MEDIUM', note: 'SET NO CHANGE', noteTone: 'loss' });
    expect(view.cells[2]).toMatchObject({ label: 'FUEL RATIO', value: '0.84', note: 'SET 0.80', detail: 'FUEL RUNS OUT FIRST', tone: 'loss' });
    expect(view.action.detail).toBe('REPAIR: ALL');
  });

  it('includes qualifying context and the actual fuel ratio in race preparation', () => {
    const strategy = liveStrategy();
    const garageScreen = liveScreen(liveSnapshot({ lifecycle: 'garage', session: liveSession({ inRealtime: false }), qualifyingResult: result,
      strategy: { ...strategy, garage: { kind: 've', unit: '%', sessionMinutes: 20, laps: 10, lapSeconds: 120, perLap: 2.5, perLapSource: 'measured', lapsMeasured: 3,
        reserveLaps: 0.5, needed: 27, stops: 0, setInGarage: 30, tyres: null },
        fuelRatio: { recommended: 0.84, source: 'game', pairedLaps: 0, garageSetting: 0.86, mfdSetting: null, excessLitres: 0.54, fuelBiasLaps: null } },
    }));
    expect(garageScreen.note).toBe('QUALI P4 2:01.406');
    expect(garageScreen.preparation).toEqual({ laps: 9, length: '20 MIN', stopPlan: 'NO STOP PLANNED' });
    expect(garageScreen.checks[1]).toMatchObject({ label: 'FUEL RATIO', target: '0.84', current: '0.86', action: { text: 'LOWER' } });
    expect(garageScreen.checks[0].note).toBeUndefined();
    expect(garageScreen.checks[1].note).toBe('GAME ESTIMATE');
    // On the grid the clock is the countdown to the start: no length, laps or stop plan until the green flag.
    const grid = liveScreen(liveSnapshot({ lifecycle: 'garage', session: liveSession({ inRealtime: false }),
      strategy: { ...strategy, garage: { kind: 've', unit: '%', sessionMinutes: null, laps: null, lapSeconds: 120, perLap: 2.5, perLapSource: 'measured',
        lapsMeasured: 3, reserveLaps: 0.5, needed: null, stops: null, setInGarage: 30, tyres: null } } }));
    expect(grid.preparation).toEqual({ laps: null, length: 'LAPS AT THE START', stopPlan: null });
  });

  it('promotes preparation laps out of the subtitle and shows unknown laps without inventing a count', () => {
    const preparation = { title: 'RACE', note: '', muted: false, checks: [], showTrace: false,
      preparation: { laps: 11, length: '20 MIN', stopPlan: 'NO STOP PLANNED' } };
    const { rerender } = render(<LiveStateScreen screen={preparation} />);
    expect(screen.getByTestId('live-preparation-laps')).toHaveTextContent('~11LAPS');
    expect(screen.getByText('20 MIN · NO STOP PLANNED')).toBeInTheDocument();
    rerender(<LiveStateScreen screen={{ ...preparation, preparation: { ...preparation.preparation, laps: null } }} />);
    expect(screen.getByTestId('live-preparation-laps')).toHaveTextContent('—LAPS');
  });

  it('ends practice and qualifying on the fuel ratio the car really ran, against its setting', () => {
    const { unmount } = review({ kind: 'practice', fuelRatio: { ratio: 0.926, laps: 5, setting: 0.95 } });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('PRACTICE COMPLETE');
    expect(screen.queryByText('PROVISIONAL RESULT')).not.toBeInTheDocument();
    expect(screen.getByText('REAL FUEL RATIO').parentElement).toHaveTextContent('REAL FUEL RATIO0.93SET 0.95 · 5 LAPS');
    expect(screen.getByText('MEASURED USE / LAP').parentElement).toHaveTextContent('2.5 %');
    unmount();
    // Without a measured ratio (a fuel car, or no paired lap) the remaining resource keeps its place.
    review({ fuelRatio: undefined });
    expect(screen.queryByText('REAL FUEL RATIO')).not.toBeInTheDocument();
    expect(screen.getByText('VE REMAINING')).toBeInTheDocument();
  });

  it('shows passive post-qualifying and post-race summaries with partial-history labels and silent automatic saving', () => {
    render(<LivePage />);
    send('qualifying', false);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('QUALIFYING · WAITING');
    expect(screen.getByText('PROVISIONAL RESULT')).toBeInTheDocument();
    send('qualifying');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('QUALIFYING COMPLETE');
    expect(screen.queryByText('PROVISIONAL RESULT')).not.toBeInTheDocument();
    expect(screen.getByTestId('live-session-review')).toHaveTextContent('+0.406 s');
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['LMU']);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    send('race');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('RACE COMPLETE');
    expect(screen.getByText(/CAPTURED ONLY/)).toBeInTheDocument();
    expect(screen.queryByText('ESTIMATES AND SETTINGS SAVED')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['LMU']);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});


describe('garage surface tyre checks', () => {
  it.each([
    ['race', 0.125, 'Medium', 'WET', 'FIT WETS'],
    ['race', 0.4, 'Wet', 'WET', 'OK'],
    ['race', 0, 'Wet', 'SLICKS', 'FIT SLICKS'],
    ['race', 0.05, 'Medium', 'NEW', 'OK'],
    ['race', 0.05, 'Wet', 'NEW', 'OK'],
    ['practice', 0.4, 'Medium', 'ANY', undefined],
    ['qualifying', 0.4, 'Medium', 'NEW', 'OK'],
  ] as const)('%s at %s on %s', (kind, wetness, compound, target, action) => {
    const snapshot = liveSnapshot({ lifecycle: 'garage', session: liveSession({ kind }) });
    snapshot.strategy = liveStrategy({ garage: { kind: 've', unit: '%', sessionMinutes: 20, laps: 10, lapSeconds: 120,
      perLap: 2.5, perLapSource: 'measured', lapsMeasured: 3, reserveLaps: 0.5, needed: 27, stops: 0, setInGarage: 30,
      tyres: { compound, used: false, wear: 1, newSets: 0 } } });
    snapshot.weather = { ...snapshot.weather!, avgPathWetness: wetness };
    const check = liveScreen(snapshot).checks.find(row => row.label === 'TYRES');
    expect(check?.target).toBe(target);
    expect(check?.action?.text).toBe(action);
  });
});
