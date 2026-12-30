import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LivePage } from '../../../src/components/live/LivePage.js';
import { racePlanView } from '../../../src/components/live/race/raceAction.js';
import type { LiveSnapshot } from '../../../shared/types/live.js';
import type { LiveGaragePlan, LiveRacePlan, LiveStrategy } from '../../../shared/types/liveStrategy.js';
import type { LiveTyreCoverage } from '../../../shared/types/liveInsights.js';
import { FakeEventSource } from '../../helpers/fakeEventSource.js';
import { liveSession, liveSnapshot, liveStrategy, liveTiming } from '../../helpers/liveSnapshot.js';

const source = () => FakeEventSource.instances[FakeEventSource.instances.length - 1];
const send = (value: LiveSnapshot) => act(() => source().emit('snapshot', value));

const base = liveStrategy();
const withRace = (race: Partial<LiveRacePlan>, patch: Partial<LiveStrategy> = {}): LiveSnapshot => {
  const resource = base.resource;
  if (!resource?.race) throw new Error('fixture without a race plan');
  return liveSnapshot({ strategy: { ...base, ...patch, resource: { ...resource, race: { ...resource.race, ...race } } } });
};
const texts = (snapshot: LiveSnapshot) => {
  const view = racePlanView(snapshot);
  return {
    mode: view.mode,
    action: `${view.action.label}|${view.action.value}|${view.action.unit ?? ''}|${view.action.note ?? ''}`,
    cells: view.cells.map(cell => cell && `${cell.label}${cell.labelAccent ? ` · ${cell.labelAccent}` : ''}|${cell.value}|${cell.note ?? ''}|${cell.detail ?? ''}`),
  };
};

describe('racePlanView', () => {
  it('shows crossover at a nearby planned stop, with the wetness reason', () => {
    const crossover = { action: 'wets', compound: 'Wet', when: 'planned-stop', reason: 'slightly-wet', wetness: 0.125 } as const;
    expect(racePlanView(withRace({ pitInLaps: 3 }, { crossover })).cells[1]).toMatchObject({
      value: 'NEW MEDIUM', tone: 'loss', note: 'SET NEW WET', detail: 'TRACK SLIGHTLY WET · AT THE STOP' });
  });
  it('boxes this lap even with fuel to finish, and flags the MFD ahead of tread advice', () => {
    const crossover = { action: 'wets', compound: 'Wet', when: 'now', reason: 'slightly-wet', wetness: 0.125 } as const;
    const snapshot = structuredClone(withRace({ finishReachable: true, pitInLaps: null }, { crossover }));
    snapshot.strategy!.pit!.mfd!.tyres = 'No Change';
    snapshot.strategy!.tyres!.coverage = { target: 'finish', projectedTread: 0.3, setsNeeded: 1, availableSetsCover: false };
    const view = racePlanView(snapshot);
    expect(view).toMatchObject({ mode: 'pit', action: { label: 'PIT', value: 'THIS LAP' } });
    expect(view.cells[1]).toMatchObject({ tone: 'loss', note: 'SET NEW WET', noteTone: 'loss' });
    snapshot.strategy!.pit!.mfd!.tyres = 'New Wet';
    expect(racePlanView(snapshot).cells[1].note).toBeUndefined();
    snapshot.strategy!.resource = null;
    expect(racePlanView(snapshot).mode).toBe('pit');
  });
  it('checks the named dry compound, rejects No Change, and accepts unnamed slicks', () => {
    const snapshot = structuredClone(withRace({ pitInLaps: 2 }, { crossover: { action: 'slicks', compound: 'Medium', when: 'planned-stop', reason: 'dry', wetness: 0 } }));
    for (const call of ['No Change', 'New Wet', 'New Soft', null]) {
      snapshot.strategy!.pit!.mfd!.tyres = call;
      expect(racePlanView(snapshot).cells[1]).toMatchObject({ tone: 'loss', note: 'SET NEW MEDIUM' });
    }
    snapshot.strategy!.pit!.mfd!.tyres = 'New Medium';
    expect(racePlanView(snapshot).cells[1].note).toBeUndefined();
    snapshot.strategy!.crossover!.compound = null;
    snapshot.strategy!.pit!.mfd!.tyres = 'New Soft';
    expect(racePlanView(snapshot).cells[1].note).toBeUndefined();
  });
  it('counts down to the stop from the start of the stint, the MFD values big from the first lap, VE at the stop and tread below', () => {
    expect(texts(withRace({}))).toEqual({
      mode: 'stint',
      action: 'PIT IN|6|LAPS|STOP 34–41 s',
      cells: ['VE · MFD|38|SET 50%|AT PIT ~5%', 'TYRES · MFD|NEW MEDIUM||TREAD 91%', 'VE NOW|62||'],
    });
    // Two laps out only the mode changes: every readout keeps its place.
    const soon = texts(withRace({ pitInLaps: 2 }));
    expect(soon).toEqual({ ...texts(withRace({})), mode: 'pit', action: 'PIT IN|2|LAPS|STOP 34–41 s' });
    expect(racePlanView(withRace({ pitInLaps: 0 })).action).toMatchObject({ label: 'PIT', value: 'THIS LAP' });
    expect(racePlanView(withRace({ pitInLaps: 1, neededAfterStop: 62 })).cells[0]).toMatchObject({ value: '62', note: 'SET 50% · RAISE', noteTone: 'loss' });
    // A stop this lap (damage, a crossover) has what is left at this lap's line; under the reserve it is red.
    const flat = { wheel: { problem: 'flat' as const, corner: 'RL' as const }, body: 0, suspension: 0, partsDetached: false, impactLap: 9, lapsSinceImpact: 0, paceLossPerLap: null, lossToFinish: null, repairSeconds: null, significant: true };
    expect(racePlanView(withRace({}, { damage: flat })).cells[0]).toMatchObject({ detail: 'AT PIT ~60%', detailTone: 'data' });
    expect(racePlanView(withRace({ atPit: 0.5 })).cells[0]).toMatchObject({ detail: 'AT PIT ~1%', detailTone: 'loss' });
    // Before the car's own use is measured, the line says where the figures come from.
    const game = structuredClone(withRace({}));
    Object.assign(game.strategy!.resource!, { perLapSource: 'game', lapsMeasured: 0 });
    expect(racePlanView(game).cells[0].detail).toBe('AT PIT ~5% · GAME EST.');
    // The tyre call takes its sidewall colour.
    expect(racePlanView(withRace({})).cells[1]).toMatchObject({ tone: 'medium' });
  });

  it('keeps the next target and MFD tyre setting through pit exit, and counts the stops after it', () => {
    const snapshot = structuredClone(withRace({ stopsAfterNext: 1 }));
    snapshot.strategy!.pit!.state = 'exiting';
    expect(racePlanView(snapshot).cells[0]).toMatchObject({ value: '38' });
    expect(racePlanView(snapshot).action.detail).toBe('+1 MORE STOP');
    snapshot.strategy!.resource!.race!.stopsAfterNext = 2;
    expect(racePlanView(snapshot).action.detail).toBe('+2 MORE STOPS');
    expect(racePlanView(snapshot).cells[1]).toMatchObject({ value: 'NEW MEDIUM' });
  });

  it('uses litres for fuel targets and marks absent MFD reads without inventing settings', () => {
    const snapshot = structuredClone(withRace({ neededAfterStop: 42.5 }));
    Object.assign(snapshot.strategy!.resource!, { kind: 'fuel', unit: 'L' });
    snapshot.strategy!.pit!.mfd = null;
    expect(racePlanView(snapshot).cells[0]).toMatchObject({ label: 'FUEL · MFD', value: '42.5', unit: 'L', note: 'MFD NOT READ', detail: 'AT PIT ~5.0L' });
    expect(racePlanView(snapshot).cells[1]).toMatchObject({ note: 'MFD NOT READ', noteTone: 'muted' });
    snapshot.strategy!.pit!.mfd = { resourceValue: null, resourceText: null, tyres: null, repair: null };
    expect(racePlanView(snapshot).cells[1].note).toBe('MFD NOT READ');
  });

  it('keeps tread and set warnings visible beside the MFD tyre call', () => {
    const snapshot = structuredClone(withRace({}));
    snapshot.strategy!.tyres!.coverage = { target: 'pit', projectedTread: .35, setsNeeded: 2, availableSetsCover: false };
    expect(racePlanView(snapshot).cells[1]).toMatchObject({ value: 'NEW MEDIUM', note: 'NOT ENOUGH SETS', noteTone: 'loss', detail: 'TREAD AT PIT ~35%', detailTone: 'loss' });
    snapshot.strategy!.tyres!.coverage = null;
    snapshot.strategy!.tyres!.newSets = 0;
    expect(racePlanView(snapshot).cells[1]).toMatchObject({ value: 'NEW MEDIUM', note: 'NO NEW SETS', detail: 'TREAD 91%' });
  });

  it('shows a pending penalty as a stop-and-go with the repair kept for the stop after', () => {
    const pit = { ...base.pit!, penalties: 1, serviceSeconds: null, serviceMaxSeconds: null, penaltySeconds: 10 };
    const damage = { wheel: null, body: 0.4, suspension: 0.1, partsDetached: false, impactLap: 9, lapsSinceImpact: 2, paceLossPerLap: null, lossToFinish: null, repairSeconds: 30, significant: true };
    expect(racePlanView(withRace({ pitInLaps: 1 }, { pit, damage })).action).toMatchObject({ note: 'STOP & GO 10 s · THEN REPAIR 30 s', noteTone: 'warn' });
  });

  it('shows the fuel ratio only with a stop to set it at, and gives a hybrid deployment the column', () => {
    const fuelRatio = { recommended: 1.02, mfdSetting: 1.0, fuelBiasLaps: 1, source: 'measured' as const, pairedLaps: 4, garageSetting: 1.0, excessLitres: null };
    expect(racePlanView(withRace({}, { fuelRatio })).cells[2]).toMatchObject({ label: 'FUEL RATIO', value: '1.02', note: 'SET 1.00' });
    expect(racePlanView(withRace({ finishReachable: true, atFinish: 7, pitInLaps: null }, { fuelRatio })).cells[2]).toBeNull();
  });

  it('leads with pace when the reserve is covered, and keeps projected finish VE secondary', () => {
    expect(texts(withRace({ finishReachable: true, atFinish: 7, pitInLaps: null, pitLap: null, sparePerLap: 0.8 }))).toMatchObject({
      mode: 'sprint', action: 'ESTIMATED LAP|—||',
    });
    expect(racePlanView(withRace({ finishReachable: true, atFinish: 7, pitInLaps: null })).cells[0]).toMatchObject({ label: 'VE AT FINISH', value: '~7' });
  });

  it('overrides every plan with PIT NOW for a flat or lost wheel, and shows the stop while in the pit', () => {
    const damage = { wheel: { problem: 'flat' as const, corner: 'RL' as const }, body: 0, suspension: 0, partsDetached: false, impactLap: 9, lapsSinceImpact: 0, paceLossPerLap: null, lossToFinish: null, repairSeconds: null, significant: true };
    expect(texts(withRace({}, { damage })).action).toBe('|PIT NOW||FLAT · REAR LEFT');
    expect(texts(withRace({}, { pit: { ...base.pit!, state: 'stopped' } })).action).toBe('PIT STOP · EST.|34–41|s|');
  });

  it('sets the MFD for a stop this lap when pitting for damage or early, not for the later planned stop', () => {
    const damage = { wheel: { problem: 'flat' as const, corner: 'RL' as const }, body: 0, suspension: 0, partsDetached: false, impactLap: 9, lapsSinceImpact: 0, paceLossPerLap: null, lossToFinish: null, repairSeconds: null, significant: true };
    // Planned in 6 laps for 38; stopping now needs 58, more than the 50 set.
    expect(racePlanView(withRace({}, { damage })).cells[0]).toMatchObject({ value: '58', note: 'SET 50% · RAISE', noteTone: 'loss' });
    expect(racePlanView(withRace({}, { pit: { ...base.pit!, state: 'entering' } })).cells[0]).toMatchObject({ value: '58', noteTone: 'loss' });
    // Even with the finish reachable, a stop for damage has its target.
    expect(racePlanView(withRace({ finishReachable: true, pitInLaps: null, neededAfterStop: null, neededStopNow: 20 }, { damage })).cells[0]).toMatchObject({ value: '20', noteTone: 'gain' });
    // The countdown to the planned stop keeps the planned target.
    expect(racePlanView(withRace({ pitInLaps: 2 })).cells[0]).toMatchObject({ value: '38' });
  });

  it('calculates until the per-lap use and the laps left are known, naming the forecast when there is one', () => {
    expect(texts(liveSnapshot({ strategy: null })).mode).toBe('calculating');
    const forecast = { change: 'rain' as const, chance: 60, atSeconds: 900, lap: 20 };
    expect(texts(withRace({}, { forecast })).cells[2]).toBe('RAIN · 60%|~LAP 20||');
  });
});

// Two completed rows (held blank until driven), then one while damage takes the top.
const completed = () => screen.queryAllByTestId(/^live-history-(latest|row|blank)$/).length;

const rows = () => screen.getAllByTestId('live-garage-check');

describe('race page with a plan', () => {
  beforeEach(() => {
    FakeEventSource.install();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('streams sprint pace into the primary readout and returns to pit advice when the margin is lost', () => {
    render(<LivePage />);
    send({ ...withRace({ finishReachable: true, atFinish: 7, pitInLaps: null }), sessionBest: { lapSeconds: 121.406, lapSectors: [null, null, null], bestSectors: [null, null, null], bestPossibleSeconds: null } });
    expect(screen.getByTestId('live-estimated-lap')).toHaveTextContent('—');
    act(() => source().emit('timing', liveTiming({ deltaSeconds: -0.184, tyreSurfaceAvgC: 92 })));
    // The session best plus the running delta: the lap in progress projected to the line.
    expect(screen.getByTestId('live-estimated-lap')).toHaveTextContent('2:01.222');
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('VE AT FINISH~7%');
    expect(screen.queryByTestId('live-race-cell-3')).not.toBeInTheDocument();
    expect(screen.queryByText('RESERVE COVERED')).not.toBeInTheDocument();
    expect(screen.queryByTestId('live-tyre-avg')).not.toBeInTheDocument();
    expect(screen.getByTestId('live-history')).toBeInTheDocument();
    send(withRace({ finishReachable: false, pitInLaps: 0 }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('THIS LAP');
    expect(screen.queryByTestId('live-estimated-lap')).not.toBeInTheDocument();
  });

  it('keeps the line under the lead in one place whether the lead is a figure or words', () => {
    render(<LivePage />);
    send(withRace({ pitInLaps: 1 }));
    const figure = screen.getByText('STOP 34–41 s').className;
    send({ ...withRace({ pitInLaps: 0 }), sequence: 2 });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('THIS LAP');
    expect(screen.getByText('STOP 34–41 s').className).toBe(figure);
  });

  it('keeps the plan readouts in place across modes, and swaps the session bar for the damage row only when damage matters', () => {
    render(<LivePage />);
    send(withRace({}));
    const plan = screen.getByTestId('live-race-plan');
    expect(plan).toHaveAttribute('data-mode', 'stint');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('6LAPS');
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('VE · MFD38%SET 50%AT PIT ~5%');
    expect(screen.getByTestId('live-race-cell-2')).toHaveTextContent('TYRES · MFDNEW MEDIUM');
    send({ ...withRace({ pitInLaps: 2 }), sequence: 2 });
    expect(screen.getByTestId('live-race-plan')).toBe(plan);
    expect(plan).toHaveAttribute('data-mode', 'pit');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2LAPS');
    expect(screen.getByTestId('live-race-cell-1')).toHaveTextContent('VE · MFD38%SET 50%AT PIT ~5%');
    expect(completed()).toBe(2);
    expect(screen.queryByTestId('live-damage-row')).not.toBeInTheDocument();

    const damage = { wheel: null, body: 0.4, suspension: 0.1, partsDetached: false, impactLap: 9, lapsSinceImpact: 3, paceLossPerLap: 0.8, lossToFinish: 4, repairSeconds: 30, significant: true };
    send({ ...withRace({}, { damage }), sequence: 3, lapsLeft: { laps: 5, estimated: true } });
    const row = screen.getByTestId('live-damage-row');
    expect(row).toHaveTextContent('PACE LOSS · MEASURED+0.8s/lap');
    expect(row).toHaveTextContent('SUSPENSION10%BODY 40%');
    expect(row).toHaveTextContent('TO FINISH · 5 LAPS+4.0s');
    expect(row).toHaveTextContent('REPAIR TIME · EST.30s');
    expect(row).toHaveTextContent('LIVE');
    // No stop planned: the repair costs the whole stop.
    send({ ...withRace({ finishReachable: true }, { damage, pit: { ...liveStrategy().pit!, serviceSeconds: 36, laneLossSeconds: 30 } }), sequence: 3, lapsLeft: { laps: 5, estimated: true } });
    expect(row).toHaveTextContent('STOP COST · EST.66s');
    // The bar gives way; the plan stays, and the history keeps the latest lap.
    expect(screen.queryByTestId('live-personal-best')).not.toBeInTheDocument();
    expect(screen.getByTestId('live-race-plan')).toBe(plan);
    expect(completed()).toBe(1);
    send({ ...withRace({}, { damage: { ...damage, significant: false } }), sequence: 4 });
    expect(screen.queryByTestId('live-damage-row')).not.toBeInTheDocument();
    expect(screen.getByTestId('live-personal-best')).toBeInTheDocument();
  });

  it('puts the forecast change in the weather slot instead of the track temperature', () => {
    render(<LivePage />);
    send(withRace({}, { forecast: { change: 'rain', chance: 60, atSeconds: 900, lap: 20 } }));
    expect(screen.getByTestId('live-forecast')).toHaveTextContent('RAIN ~LAP 20 · 60%');
    expect(screen.queryByTestId('live-track-temp')).not.toBeInTheDocument();
  });

  it('shows the garage as a checklist: what to set, what the garage holds and what to do, then the loading progress', () => {
    render(<LivePage />);
    const garage = {
      kind: 've' as const, unit: '%' as const, sessionMinutes: 15, laps: 13, lapSeconds: 75.285, perLap: 2.5, perLapSource: 'measured' as const,
      lapsMeasured: 6, reserveLaps: 0.5, needed: 34, stops: 0, setInGarage: 30,
      tyres: { compound: 'Medium', used: true, wear: 0.98, newSets: 55 },
      tyreCoverage: null as LiveTyreCoverage | null,
    };
    const inGarage = (kind: 'qualifying' | 'race' | 'practice', patch: Partial<LiveGaragePlan>, sequence: number) => liveSnapshot({
      sequence, lifecycle: 'garage', session: liveSession({ kind, inRealtime: false }), strategy: { ...base, resource: null, pit: null, garage: { ...garage, ...patch } },
    });

    send(inGarage('qualifying', {}, 1));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('QUALIFYING');
    expect(screen.getByText('15 MIN')).toBeInTheDocument();
    expect(screen.getByTestId('live-preparation-laps')).toHaveTextContent('~13LAPS');
    expect(rows()[0]).toHaveTextContent('VE34%30%RAISE +4%');
    expect(rows()[0]).toHaveAttribute('data-action', 'change');
    // Qualifying and the race want a new set: the one carried over is a change to make.
    expect(rows()[1]).toHaveTextContent('TYRES98% TREADNEWUSED MEDFIT NEW');
    // Even when the used set would last the session.
    send(inGarage('qualifying', { tyreCoverage: { target: 'finish' as const, projectedTread: 0.9, setsNeeded: 0, availableSetsCover: true } }, 1.5));
    expect(rows()[1]).toHaveTextContent('TYRES98% TREADNEWUSED MEDFIT NEW');

    send(inGarage('race', { setInGarage: 40, tyres: { ...garage.tyres, used: false, wear: 1 } }, 2));
    expect(rows()[0]).toHaveAttribute('data-action', 'ok');
    // A few laps of margin are fine; a load far over the plan is weight carried for nothing.
    send(inGarage('race', { setInGarage: 50, tyres: { ...garage.tyres, used: false, wear: 1 } }, 2.5));
    expect(rows()[0]).toHaveTextContent('VE34%50%LOWER −16%');
    expect(rows()[0]).toHaveAttribute('data-action', 'change');
    expect(rows()[1]).toHaveTextContent('TYRESNEWNEW MEDOK');
    send(inGarage('race', { tyres: { ...garage.tyres, newSets: 0 } }, 3));
    expect(rows()[1]).toHaveAttribute('data-action', 'warn');
    expect(rows()[1]).toHaveTextContent('NO NEW SETS');
    // Practice: any set will do, no call; a light load (qualifying runs) only says how many laps it holds.
    send(inGarage('practice', {}, 4));
    expect(rows()[0]).toHaveTextContent('VE34%30%~12 LAPS');
    expect(rows()[0]).toHaveAttribute('data-action', 'warn');
    expect(rows()[1]).toHaveTextContent('TYRES98% TREADANYUSED MED');
    expect(rows()[1]).not.toHaveAttribute('data-action');
    // The practice before qualifying plans the qualifying (Daytona online 2026-11-05): its load is a change to make.
    send(inGarage('practice', { forQualifying: true, sessionMinutes: 9 }, 4.2));
    expect(rows()[0]).toHaveTextContent('VE34%30%RAISE +4%');
    expect(screen.getByTestId('live-preparation-laps').parentElement).toHaveTextContent('QUALIFYING 9 MIN');
    // On the grid the race checklist stays under the start phase, over the pedal trace, until the formation lap.
    const onGrid = (gamePhase: number, sequence: number) => liveSnapshot({ sequence, lifecycle: 'starting', session: liveSession({ kind: 'race', gamePhase }),
      strategy: { ...base, garage: { ...garage, tyres: { ...garage.tyres, used: false, wear: 1 } } } });
    send(onGrid(0, 4.5));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ON THE GRID');
    expect(rows()[0]).toHaveTextContent('VE34%30%RAISE +4%');
    expect(rows()[1]).toHaveTextContent('TYRESNEWNEW MEDOK');
    expect(screen.getByTestId('pedal-trace')).toBeInTheDocument();
    // From the formation lap it is too late to go back in: one line confirms what the car went out with.
    send(onGrid(3, 4.6));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('RACE STARTING');
    expect(screen.queryByTestId('live-garage-check')).not.toBeInTheDocument();
    expect(screen.getByTestId('live-setup-confirm')).toHaveTextContent('VE 30% RAISE +4%TYRES NEW MED OK');
    expect(screen.getAllByTestId('live-setup-item').map(item => item.dataset.action)).toEqual(['change', 'ok']);

    send(liveSnapshot({ sequence: 5, lifecycle: 'loading', session: null, loadingProgress: 0.42 }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('LOADING');
    expect(screen.getByText('42%')).toBeInTheDocument();
  });
});
