import { describe, expect, it } from 'vitest';
import { createDemoState, DEMO_SCENARIOS } from '../../../src/components/live/demo/demoScenarios.js';
import { racePlanView } from '../../../src/components/live/race/raceAction.js';
import { DEMO_CLASS_OPTIONS } from '../../../src/components/live/demo/demoClasses.js';
import { liveResourceKind } from '../../../shared/domain/live/liveResourcePlan.js';

describe('offline live demo scenarios', () => {
  it('catalogues each scenario once', () => {
    expect(new Set(DEMO_SCENARIOS.map(s => s.id)).size).toBe(DEMO_SCENARIOS.length);
  });

  it('covers every race action mode with repeatable, isolated data', () => {
    const modes = new Set(DEMO_SCENARIOS.flatMap(s => {
      const state = createDemoState(s.id);
      return state.snapshot?.lifecycle === 'driving' && state.snapshot.session?.kind === 'race' ? [racePlanView(state.snapshot).mode] : [];
    }));
    expect([...modes].sort()).toEqual(['calculating', 'in-pit', 'pit', 'pit-now', 'saving', 'sprint', 'stint']);
    const snapshot = createDemoState('race').snapshot!;
    snapshot.strategy!.pit!.state = 'stopped';
    expect(createDemoState('race').snapshot!.strategy!.pit!.state).toBe('none');
    expect(snapshot.identity!.layoutKey).toBe('monza_gp');
  });

  it.each(['practice', 'qualifying'] as const)('starts the %s out-lap demo at lap one without invented history', kind => {
    const { snapshot, timing } = createDemoState(`${kind}-out-lap`);
    expect(snapshot?.session).toMatchObject({ playerLapsCompleted: 0, elapsedSeconds: 35, endSeconds: kind === 'qualifying' ? 600 : 3600 });
    expect(timing).toMatchObject({ lapNumber: 1, isOutLap: true, sector: 1, deltaSeconds: null });
    expect(snapshot?.recentLaps).toEqual([]);
    expect(snapshot?.sessionBest).toBeNull();
    expect(snapshot?.strategy?.resource?.lapsMeasured).toBe(0);
  });

  it('uses ten-minute qualifying, twenty-minute sprints and sixty-minute practice with matching plans', () => {
    for (const [id, seconds] of [['qualifying', 600], ['positive-delta', 600], ['sprint', 1200], ['practice', 3600]] as const) {
      const { snapshot, timing } = createDemoState(id);
      const session = snapshot!.session!;
      expect(session.endSeconds).toBe(seconds);
      expect(session.elapsedSeconds).toBeLessThan(seconds);
      expect(timing!.lapNumber).toBe(session.playerLapsCompleted! + 1);
      expect(snapshot!.recentLaps[snapshot!.recentLaps.length - 1]?.lapNumber).toBe(session.playerLapsCompleted);
      if (snapshot!.lapsLeft) expect(snapshot!.lapsLeft.laps).toBe(Math.ceil((seconds - session.elapsedSeconds + timing!.lapElapsedSeconds!) / 110));
    }
    expect(createDemoState('sprint').snapshot?.strategy?.resource?.race).toMatchObject({ finishReachable: true, pitLap: null });
    for (const [id, minutes, laps, stops] of [['garage-qualifying', 10, 6, 0], ['garage-sprint', 20, 13, 0], ['garage-practice', 60, 33, 1]] as const) {
      expect(createDemoState(id).snapshot?.strategy?.garage).toMatchObject({ sessionMinutes: minutes, laps, stops });
    }
  });

  it('plans the garage through the real live tracker: the use and wear from the earlier races, the game for the ratio', () => {
    const strategy = createDemoState('garage-race', 'Hyper').snapshot?.strategy;
    expect(strategy?.garage).toMatchObject({ perLap: 4, perLapSource: 'history', needed: 100, stops: 1 });
    expect(strategy?.garage?.raceStrategy).toMatchObject({ laps: 38, chosen: { name: 'NO TYRE CHANGE', pitLap: 24, loadToFinish: 58 },
      basis: { use: 'history', wear: 'history', races: 3 } });
    expect(strategy?.fuelRatio).toMatchObject({ recommended: 0.95, source: 'game', garageSetting: 0.9 });
  });

  it('covers the race moments the recordings show: a pit-lane start, back in the garage mid-race, the last lap', () => {
    // The garage with the race clock running plans the time left, and counts the pit lap on from the laps done.
    const midRace = createDemoState('garage-mid-race').snapshot!;
    expect(midRace).toMatchObject({ lifecycle: 'garage', session: { gamePhase: 5, inRealtime: false } });
    expect(midRace.strategy?.garage).toMatchObject({ sessionMinutes: 52, firstPitLap: 23 });
    expect(createDemoState('pit-lane-start').snapshot!.strategy?.garage).toMatchObject({ sessionMinutes: 61 });
    // The leader's flag makes the lap in progress the last, exactly, in every class.
    for (const carClass of ['GT3', 'Hyper', 'LMP2']) {
      expect(createDemoState('last-lap', carClass).snapshot!.lapsLeft).toEqual({ laps: 1, estimated: false });
    }
  });
  it('applies every class to every scenario without mixing resource types or identity', () => {
    for (const option of DEMO_CLASS_OPTIONS) {
      const kind = liveResourceKind(option.id);
      for (const scenario of DEMO_SCENARIOS) {
        const { snapshot } = createDemoState(scenario.id, option.id);
        if (!snapshot?.session) continue;
        expect(snapshot.session.vehicleClass).toBe(option.id);
        if (snapshot.identity) expect(snapshot.identity.carClass).toBe(option.id);
        const strategy = snapshot.strategy;
        if (strategy?.resource) {
          expect(strategy.resource.kind).toBe(kind);
          expect(strategy.resource.unit).toBe(kind === 'fuel' ? 'L' : '%');
        }
        if (strategy?.garage) expect(strategy.garage.kind).toBe(kind);
        if (strategy && kind === 'fuel') expect(strategy.fuelRatio).toBeNull();
        if (snapshot.result) {
          expect(snapshot.result.resourceKind).toBe(kind);
          expect(snapshot.result.vehicleName).toBe(snapshot.session.vehicleName);
        }
      }
    }
  });
});
