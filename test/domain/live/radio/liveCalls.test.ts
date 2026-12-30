import { describe, expect, it } from 'vitest';
import { deploymentText, liveCalls, startOpening, wetnessStep } from '../../../../shared/domain/live/radio/liveCalls.js';
import type { LiveDeployment } from '../../../../shared/types/liveStrategy.js';
import type { LiveSnapshot } from '../../../../shared/types/live.js';
import { liveSession, liveSnapshot, liveStrategy } from '../../../helpers/liveSnapshot.js';

const snapshot = () => liveSnapshot({ strategy: liveStrategy() });
const texts = (value: Parameters<typeof liveCalls>[0]) => liveCalls(value).map(call => call.text);
const deployment = (patch: Partial<LiveDeployment> = {}): LiveDeployment => ({
  unit: 'kW', current: 60, target: 40, next: null, changeSeconds: null, settlingLaps: 0, chargePercent: 55,
  changePerLap: -3, edge: 20, edgeSeconds: 90, ...patch,
});

const track = (avgPathWetness: number, wetnessTrend: 'rising' | 'falling' | 'steady', kind: 'race' | 'qualifying' | 'practice' = 'race') =>
  liveCalls({ ...snapshot(), session: liveSession({ kind }), weather: { trackTempC: 20, trackTempTrend: 'steady', raining: 0, avgPathWetness, wetnessTrend } });

const start = (lifecycle: 'garage' | 'starting' | 'driving', patch: Parameters<typeof liveSession>[0]) =>
  liveCalls({ ...snapshot(), lifecycle, session: liveSession({ playerLapsCompleted: 0, ...patch }) });
const grid = (left: number, patch: Parameters<typeof liveSession>[0] = {}) =>
  start('starting', { gamePhase: 0, endSeconds: 64, elapsedSeconds: 64 - left, ...patch });
const atMark = (endSeconds: number, seconds: number) => texts({ ...snapshot(), session: liveSession({ elapsedSeconds: endSeconds - seconds, endSeconds }) });

describe('radio calls', () => {
  it('withholds advice while paused, in the garage, practicing, or calculating', () => {
    expect(liveCalls({ ...snapshot(), session: liveSession({ gamePhase: 9 }) })).toEqual([]);
    expect(liveCalls({ ...snapshot(), lifecycle: 'garage' })).toEqual([]);
    expect(liveCalls({ ...snapshot(), session: liveSession({ kind: 'practice' }) })).toEqual([]);
    expect(liveCalls(liveSnapshot())).toEqual([]);
    expect(liveCalls(liveSnapshot({ strategy: liveStrategy({ resource: null }) }))).toEqual([]);
  });

  it('stays silent mid-stint and for finish coverage, and counts the stop down from two laps', () => {
    const value = snapshot();
    expect(liveCalls(value)).toEqual([]);
    value.strategy!.resource!.race!.finishReachable = true;
    expect(liveCalls(value)).toEqual([]);
    value.strategy!.resource!.race!.finishReachable = false;
    value.strategy!.resource!.race!.pitInLaps = 2;
    expect(liveCalls(value)).toMatchObject([{ text: 'Box in 2 laps.', priority: 2 }]);
    value.strategy!.resource!.race!.pitInLaps = 1;
    expect(texts(value)).toEqual(['Box next lap.']);
  });

  it('explains excess consumption with the pit lap to hold, keyed by the stop', () => {
    const over = snapshot();
    over.strategy!.resource!.race!.sparePerLap = -0.3;
    const [call] = liveCalls(over);
    expect(call).toMatchObject({ text: 'Energy use too high. Save to pit on lap 19.', priority: 3 });
    over.strategy!.resource!.race!.pitLap = 20;
    expect(liveCalls(over)[0].key).toBe(call.key);
    over.strategy!.resource!.race!.stopsAfterNext = 1;
    expect(liveCalls(over)[0].key).not.toBe(call.key);
  });

  it('lists every pit menu fix after the countdown, so one heard lets the next through', () => {
    const value = snapshot();
    value.strategy!.resource!.race!.pitInLaps = 1;
    value.strategy!.resource!.race!.neededAfterStop = 62;
    value.strategy!.tyres!.coverage = { target: 'pit', projectedTread: 0.3, setsNeeded: 2, availableSetsCover: true };
    value.strategy!.pit!.mfd!.tyres = 'No Change';
    value.strategy!.fuelRatio = { recommended: 0.9, source: 'measured', pairedLaps: 4,
      garageSetting: 0.8, mfdSetting: 0.8, excessLitres: null, fuelBiasLaps: null };
    expect(texts(value)).toEqual(['Box next lap.', 'Set energy 62.', 'Fuel ratio too low. Set 0.90.', 'Set new tyres.']);
  });

  it('explains damage by its percent and costs, saying stay out when repairing costs more', () => {
    const damaged = snapshot();
    damaged.strategy!.damage = { wheel: null, body: 0.4, suspension: null, partsDetached: false,
      impactLap: 10, lapsSinceImpact: 2, paceLossPerLap: 1, lossToFinish: 45, repairSeconds: 30, significant: true };
    expect(texts(damaged)).toEqual(['Body damage 40 percent. Costs 45 seconds to the flag. Repair 30 seconds.']);
    damaged.strategy!.damage.repairSeconds = 50;
    damaged.strategy!.damage.suspension = 0.7;
    expect(texts(damaged)).toEqual(['Suspension damage 70 percent. Costs 45 seconds to the flag. Repair 50 seconds. Stay out.']);
    // Past a minute to the nearest 5 seconds, so every value has a clip; said again only when the said repair changes.
    damaged.strategy!.damage.repairSeconds = 127;
    damaged.strategy!.damage.lossToFinish = 412;
    const long = liveCalls(damaged)[0];
    expect(long.text).toBe('Suspension damage 70 percent. Costs over 5 minutes to the flag. Repair 125 seconds.');
    damaged.strategy!.damage.repairSeconds = 126;
    expect(liveCalls(damaged)[0].key).toBe(long.key);
    damaged.strategy!.damage.repairSeconds = 400;
    damaged.strategy!.damage.lossToFinish = 90;
    expect(texts(damaged)).toEqual(['Suspension damage 70 percent. Costs 90 seconds to the flag. Repair over 5 minutes. Stay out.']);
    damaged.strategy!.damage.repairSeconds = 50;
    damaged.strategy!.damage.wheel = { problem: 'flat', corner: 'FR' };
    // Right after the impact, before the pace loss is known: how bad it is and what the stop costs.
    const fresh = snapshot();
    fresh.strategy!.damage = { ...damaged.strategy!.damage, repairSeconds: 79, lossToFinish: null, paceLossPerLap: null };
    fresh.strategy!.pit = { ...fresh.strategy!.pit!, serviceSeconds: 87, laneLossSeconds: 30 };
    expect(texts(fresh)).toEqual(['Front right puncture. Box this lap.', 'Suspension damage 70 percent. Stop costs 115 seconds.']);
    const stop = liveCalls(fresh)[1];
    expect(stop).toMatchObject({ priority: 2, family: 'damage' });
    // The total creeps with the fuel; the call stays the same one.
    fresh.strategy!.pit.serviceSeconds = 89;
    expect(liveCalls(fresh)[1].key).toBe(stop.key);
    fresh.strategy!.pit.serviceSeconds = null;
    expect(texts(fresh)).toEqual(['Front right puncture. Box this lap.']);
    expect(liveCalls(damaged)[0]).toMatchObject({ text: 'Front right puncture. Box this lap.', priority: 1, family: 'damage' });
  });

  it('counts the whole stop, pit lane included, when none is planned (Road Atlanta race 2026-12-30)', () => {
    const value = snapshot();
    value.strategy!.resource!.race!.finishReachable = true;
    value.strategy!.pit = { ...value.strategy!.pit!, serviceSeconds: 36, laneLossSeconds: 30 };
    const light = { wheel: null, body: 0.01, suspension: 0.07, partsDetached: false, impactLap: 1, lapsSinceImpact: 1,
      paceLossPerLap: null, lossToFinish: null, repairSeconds: 30, significant: true };
    value.strategy!.damage = light;
    // The stop cost 67 s in the lane; the call said "Damage. Stop 35 seconds.".
    expect(texts(value)).toEqual(['Suspension damage 7 percent. Stop costs 65 seconds.']);
    // A loss above the repair alone but under the whole stop: stay out. Above both: the driver weighs.
    value.strategy!.damage = { ...light, paceLossPerLap: 2, lossToFinish: 45 };
    expect(texts(value)).toEqual(['Suspension damage 7 percent. Costs 45 seconds to the flag. Stop costs 65 seconds. Stay out.']);
    value.strategy!.damage = { ...light, paceLossPerLap: 4, lossToFinish: 80 };
    expect(texts(value)).toEqual(['Suspension damage 7 percent. Costs 80 seconds to the flag. Stop costs 65 seconds.']);
    // The repair estimate came before the damage reply: the call waits for the percent.
    value.strategy!.damage = { ...light, body: 0, suspension: 0 };
    expect(texts(value)).toEqual([]);
    // Never read, or a body share past its known scale: no percent.
    value.strategy!.damage = { ...light, body: null, suspension: null };
    expect(texts(value)).toEqual(['Damage. Stop costs 65 seconds.']);
    value.strategy!.damage = { ...light, body: 1.57, suspension: 0 };
    expect(texts(value)).toEqual(['Damage. Stop costs 65 seconds.']);
  });

  it('makes no wheel call leaving the pits, where the refitted wheel still read flat (Road Atlanta race 2026-12-01)', () => {
    const damaged = snapshot();
    damaged.strategy!.damage = { wheel: { problem: 'flat', corner: 'FR' }, body: 0.4, suspension: null, partsDetached: false,
      impactLap: 10, lapsSinceImpact: 2, paceLossPerLap: null, lossToFinish: null, repairSeconds: null, significant: true };
    expect(texts(damaged)).toEqual(['Front right puncture. Box this lap.']);
    damaged.strategy!.pit!.state = 'exiting';
    expect(texts(damaged)).toEqual([]);
  });

  it('makes no damage call in the pit lane, where the estimate trails the repair (Sarthe race 2026-12-17)', () => {
    // As read 1 s after the repair: the game's estimate and damage report still the impact's.
    const repaired = snapshot();
    repaired.strategy!.damage = { wheel: null, body: 0.09, suspension: 0.13, partsDetached: false, impactLap: 1, lapsSinceImpact: 1,
      paceLossPerLap: null, lossToFinish: null, repairSeconds: 30, significant: true };
    repaired.strategy!.pit = { ...repaired.strategy!.pit!, serviceSeconds: 30 };
    expect(texts(repaired)).toEqual(['Suspension damage 13 percent. Repair 30 seconds.']);
    for (const state of ['entering', 'stopped', 'exiting'] as const) {
      repaired.strategy!.pit.state = state;
      expect(texts(repaired), state).toEqual([]);
    }
    repaired.strategy!.pit.state = 'exiting';
    repaired.strategy!.damage = { ...repaired.strategy!.damage, paceLossPerLap: 1, lossToFinish: 5 };
    expect(texts(repaired)).toEqual([]);
  });

  it('makes no damage call on the last lap, where no stop is possible (Road Atlanta race 2026-12-01)', () => {
    const damaged = snapshot();
    damaged.strategy!.damage = { wheel: { problem: 'flat', corner: 'FR' }, body: 0.4, suspension: 0.7, partsDetached: false,
      impactLap: 10, lapsSinceImpact: 2, paceLossPerLap: 1, lossToFinish: 5, repairSeconds: 30, significant: true };
    expect(texts({ ...damaged, lapsLeft: { laps: 3, estimated: false } })).toEqual([
      'Front right puncture. Box this lap.', 'Suspension damage 70 percent. Costs 5 seconds to the flag. Repair 30 seconds. Stay out.']);
    expect(texts({ ...damaged, lapsLeft: { laps: 1, estimated: false } })).toEqual([]);
    const fresh = snapshot();
    fresh.strategy!.damage = { ...damaged.strategy!.damage, wheel: null, lossToFinish: null, paceLossPerLap: null };
    fresh.strategy!.pit = { ...fresh.strategy!.pit!, serviceSeconds: 87 };
    expect(texts({ ...fresh, lapsLeft: { laps: 3, estimated: false } })).toEqual(['Suspension damage 70 percent. Repair 30 seconds.']);
    expect(texts({ ...fresh, lapsLeft: { laps: 1, estimated: false } })).toEqual([]);
  });

  it('says the saving in whole percent, rounded up', () => {
    const saving = snapshot();
    saving.strategy!.resource!.saving = { targetPerLap: 2.4, savePerLap: 0.1, savePercent: 0.1, shortfall: 1, source: 'measured' };
    expect(texts(saving)).toEqual(['Save 1 percent to finish.']);
    saving.strategy!.resource!.saving.savePercent = 3.2;
    expect(texts(saving)).toEqual(['Save 4 percent to finish.']);
  });

  it('explains tyre coverage, and only the penalty in the pit lane', () => {
    const tyres = snapshot();
    tyres.strategy!.tyres!.coverage = { target: 'pit', projectedTread: 0.3, setsNeeded: 2, availableSetsCover: true };
    expect(texts(tyres)).toEqual(["Tyres won't reach the stop. Plan a change."]);
    tyres.strategy!.tyres!.coverage.target = 'finish';
    expect(texts(tyres)).toEqual(["Tyres won't reach the flag. Plan a change."]);
    tyres.strategy!.pit!.state = 'entering';
    tyres.strategy!.pit!.penalties = 1;
    expect(texts(tyres)).toEqual(['Penalty. No service on this stop.']);
  });

  it('warns that fuel runs out before energy only with a stop coming, the one place the ratio changes', () => {
    const value = snapshot();
    value.strategy!.resource!.race!.finishReachable = true;
    value.strategy!.fuelRatio = { recommended: 0.9, source: 'measured', pairedLaps: 4,
      garageSetting: 0.9, mfdSetting: 0.9, excessLitres: null, fuelBiasLaps: -1 };
    expect(texts(value)).toEqual([]);
    value.strategy!.resource!.race!.finishReachable = false;
    value.strategy!.resource!.race!.pitInLaps = 1;
    expect(texts(value)).toEqual(['Box next lap.', 'Fuel runs out before energy. Check your fuel ratio.']);
  });

  it('confirms the pit menu on the box call, or says the load to set (Watkins Glen race 2026-12-08)', () => {
    const value = snapshot();
    value.strategy!.resource!.race!.pitInLaps = 0;
    value.strategy!.resource!.race!.neededAfterStop = 54;
    value.strategy!.pit!.mfd!.resourceValue = 54;
    expect(liveCalls(value)).toMatchObject([{ text: 'Box this lap. Pit menu good.', priority: 1 }]);
    expect(liveCalls(value)[0].key).toContain('box-now-0');
    // Short: the box call carries the load, and the separate menu call waits for laps before the box lap.
    value.strategy!.pit!.mfd!.resourceValue = 50;
    expect(texts(value)).toEqual(['Box this lap. Set energy 54.']);
    expect(liveCalls(value)[0].key).toContain('box-now-0');
    // A fuel car: whole litres, rounded up.
    value.strategy!.resource!.kind = 'fuel';
    value.strategy!.resource!.unit = 'L';
    value.strategy!.resource!.race!.neededAfterStop = 45.3;
    value.strategy!.pit!.mfd!.resourceValue = 40;
    expect(texts(value)).toEqual(['Box this lap. Set fuel 46.']);
    // Set above the need: good.
    value.strategy!.pit!.mfd!.resourceValue = 47.2;
    expect(texts(value)).toEqual(['Box this lap. Pit menu good.']);
    // The load right but the tyres worn out with no change set: the box call says the fix, never "good" then a fix.
    value.strategy!.pit!.mfd!.resourceValue = 46;
    value.strategy!.pit!.mfd!.tyres = 'No Change';
    value.strategy!.tyres!.coverage = { target: 'finish', projectedTread: 0.3, setsNeeded: 1, availableSetsCover: true };
    expect(texts(value)).toEqual(['Box this lap. Set new tyres.']);
    // The load short as well: both instructions.
    value.strategy!.pit!.mfd!.resourceValue = 40;
    expect(texts(value)).toEqual(['Box this lap. Set fuel 46. Set new tyres.']);
    // Nothing to fix: good.
    value.strategy!.tyres!.coverage = { target: 'finish', projectedTread: 0.9, setsNeeded: 0, availableSetsCover: true };
    value.strategy!.pit!.mfd!.resourceValue = 47.2;
    expect(texts(value)).toEqual(['Box this lap. Pit menu good.']);
  });

  it('puts the fuel ratio fix on the box call instead of a separate call', () => {
    const value = snapshot();
    value.strategy!.resource!.race!.pitInLaps = 0;
    value.strategy!.resource!.race!.neededAfterStop = 54;
    value.strategy!.pit!.mfd!.resourceValue = 54;
    value.strategy!.fuelRatio = { ...value.strategy!.fuelRatio!, recommended: 0.9, mfdSetting: 0.85 };
    expect(texts(value)).toEqual(['Box this lap. Fuel ratio too low. Set 0.90.']);
  });

  it('says the whole stop on the box call when the pit menu is not read, no tyre change included, before anything else', () => {
    const value = snapshot();
    value.strategy!.resource!.race!.pitInLaps = 0;
    value.strategy!.resource!.race!.sparePerLap = -0.3;
    value.strategy!.pit!.mfd!.tyres = 'No Change';
    value.strategy!.pit!.mfd!.resourceValue = null;
    expect(liveCalls(value)[0]).toMatchObject({ text: 'Box this lap. Energy 38 percent. No tyre change.', priority: 1 });
    // The over-budget call holds the pit lap: on the box lap it has nothing to say.
    expect(texts(value)).toEqual(['Box this lap. Energy 38 percent. No tyre change.']);
    // A fuel car: whole litres, rounded up as the pit menu is set.
    value.strategy!.resource!.kind = 'fuel';
    value.strategy!.resource!.unit = 'L';
    value.strategy!.resource!.race!.neededAfterStop = 45.3;
    expect(texts(value)).toEqual(['Box this lap. Fuel 46 litres. No tyre change.']);
    value.strategy!.resource!.race!.pitInLaps = 1;
    value.strategy!.pit!.mfd!.resourceValue = 40;
    expect(texts(value)).toContain('Set fuel 46.');
  });

  it('says a new deployment target in kW or map position, in every session, once per target', () => {
    expect(deploymentText(deployment())).toBe('Set deployment 40.');
    expect(deploymentText(deployment({ unit: 'map', current: 3, target: 5 }))).toBe('Set deployment map 5.');
    for (const hold of [deployment({ target: 60 }), deployment({ target: null }), deployment({ current: null }), deployment({ settlingLaps: 1 }), null]) {
      expect(deploymentText(hold)).toBeNull();
    }
    const value = snapshot();
    value.strategy!.deployment = deployment();
    expect(liveCalls(value)).toMatchObject([{ text: 'Set deployment 40.', priority: 2, family: 'deployment', waitSeconds: 30 }]);
    expect(texts({ ...value, session: liveSession({ kind: 'practice' }) })).toEqual(['Set deployment 40.']);
    expect(texts({ ...value, session: liveSession({ kind: 'qualifying' }) })).toEqual(['Set deployment 40.']);
    value.strategy!.pit!.state = 'stopped';
    expect(texts(value)).toEqual([]);
  });

  it('says a new penalty once, and the race and qualifying clock', () => {
    const value = snapshot();
    value.strategy!.pit!.penalties = 1;
    expect(liveCalls(value)).toMatchObject([{ text: 'Penalty pending.', priority: 1 }]);
    value.strategy!.pit!.penalties = 2;
    expect(liveCalls(value)[0].key).toContain('penalty-2');
    const clock = (patch: Partial<LiveSnapshot>) => texts({ ...snapshot(), ...patch });
    expect(clock({ session: liveSession({ elapsedSeconds: 610, endSeconds: 1200 }) })).toEqual(['Ten minutes to go.']);
    expect(clock({ session: liveSession({ elapsedSeconds: 500, endSeconds: 1200 }) })).toEqual([]);
    const quali = (left: number) => clock({
      session: liveSession({ kind: 'qualifying', elapsedSeconds: 1000 - left, endSeconds: 1000, playerLapsCompleted: 3 }),
      sessionBest: { lapSeconds: 100, lapSectors: [null, null, null], bestSectors: [null, null, null], bestPossibleSeconds: null },
    });
    expect(quali(150)).toEqual(['One more lap after this.']);
    expect(quali(80)).toEqual(['Last lap.']);
    expect(quali(300)).toEqual([]);
    // What was left at the line decides: 150 s left 70 s into the lap was 220 s at the line, two laps and more.
    const midLap = (left: number, sinceLine: number) => clock({
      session: liveSession({ kind: 'qualifying', elapsedSeconds: 1000 - left, endSeconds: 1000, playerLapsCompleted: 3, playerLapStartSeconds: 1000 - left - sinceLine }),
      sessionBest: { lapSeconds: 100, lapSectors: [null, null, null], bestSectors: [null, null, null], bestPossibleSeconds: null },
    });
    expect(midLap(150, 70)).toEqual([]);
    expect(midLap(80, 70)).toEqual(['One more lap after this.']);
    expect(midLap(20, 70)).toEqual(['Last lap.']);
    // A pit request (a misclick, Portimão 2026-11-25) keeps the call; the pit lane ends it.
    const pitting = (state: 'request' | 'entering') => {
      const pitSnapshot = snapshot();
      pitSnapshot.session = liveSession({ kind: 'qualifying', elapsedSeconds: 920, endSeconds: 1000, playerLapsCompleted: 3 });
      pitSnapshot.sessionBest = { lapSeconds: 100, lapSectors: [null, null, null], bestSectors: [null, null, null], bestPossibleSeconds: null };
      pitSnapshot.strategy!.pit!.state = state;
      return texts(pitSnapshot);
    };
    expect(pitting('request')).toEqual(['Last lap.']);
    expect(pitting('entering')).toEqual([]);
  });

  it('says the forecast lap once per node, in races and qualifying, never in practice or the pit lane', () => {
    const value = snapshot();
    value.strategy!.forecast = { change: 'rain', chance: 50, atSeconds: 600, lap: 5 };
    const [rain] = liveCalls(value);
    expect(rain).toMatchObject({ text: 'Rain expected around lap 5.', priority: 2, family: 'weather' });
    // The lap estimate moves by one on the same node (Road Atlanta race 2026-12-01): the same call.
    value.strategy!.forecast.lap = 4;
    expect(liveCalls(value)[0]).toMatchObject({ key: rain.key, text: 'Rain expected around lap 4.' });
    value.strategy!.forecast = { change: 'dry', chance: 10, atSeconds: 1500, lap: 13 };
    expect(texts(value)).toEqual(['Rain stopping around lap 13.']);
    expect(texts({ ...value, session: liveSession({ kind: 'qualifying' }) })).toEqual(['Rain stopping around lap 13.']);
    expect(texts({ ...value, session: liveSession({ kind: 'practice' }) })).toEqual([]);
    value.strategy!.forecast.lap = null;
    expect(texts(value)).toEqual([]);
    value.strategy!.forecast.lap = 13;
    value.strategy!.pit!.state = 'exiting';
    expect(texts(value)).toEqual([]);
  });

  it('names the track step as it gets wetter or dries, silent while steady (Road Atlanta race 2026-12-01)', () => {
    expect(track(0.05, 'rising')).toMatchObject([{ text: 'Track now damp.', priority: 2, family: 'weather' }]);
    expect(track(0.05, 'rising')[0].key).toContain('track-wetter-damp');
    expect(track(0.15, 'rising').map(call => call.text)).toEqual(['Track now slightly wet.']);
    expect(track(0.05, 'falling').map(call => call.text)).toEqual(['Track drying, now damp.']);
    expect(track(0, 'falling').map(call => call.text)).toEqual(['Track now dry.']);
    expect(track(0, 'rising')).toEqual([]);
    expect(track(0.15, 'steady')).toEqual([]);
    expect(track(0.4, 'rising', 'qualifying').map(call => call.text)).toEqual(['Track now wet.']);
    expect(track(0.4, 'rising', 'practice')).toEqual([]);
    expect(wetnessStep(0.1)).toBe('slightly wet');
    expect(wetnessStep(0.6)).toBe('very wet');
    expect(wetnessStep(1)).toBe('extremely wet');
  });

  it('boxes for wets or slicks unless the planned stop is due, and checks the pit menu the change stops with', () => {
    const value = snapshot();
    value.strategy!.crossover = { action: 'wets', compound: 'Wet', when: 'now', reason: 'slightly-wet', wetness: 0.15 };
    expect(liveCalls(value)).toMatchObject([{ text: 'Box this lap for wets.', priority: 1 }, { text: 'Set new wets.', priority: 2 }]);
    value.strategy!.pit!.mfd!.tyres = 'New Wet';
    expect(texts(value)).toEqual(['Box this lap for wets.']);
    expect(texts({ ...value, lapsLeft: { laps: 1, estimated: false } })).toEqual([]);
    // The planned stop's box call carries the stop: no second P1 box call.
    value.strategy!.resource!.race!.pitInLaps = 0;
    expect(texts(value)).toEqual(['Box this lap. Pit menu good.']);
    // The menu wrong for the change: the box call says the fix, no separate tyre call.
    value.strategy!.pit!.mfd!.tyres = 'No Change';
    expect(texts(value)).toEqual(['Box this lap. Set new wets.']);
    const planned = snapshot();
    planned.strategy!.resource!.race!.pitInLaps = 2;
    planned.strategy!.crossover = { action: 'slicks', compound: 'Medium', when: 'planned-stop', reason: 'dry', wetness: 0 };
    planned.strategy!.pit!.mfd!.tyres = 'New Wet';
    expect(texts(planned)).toEqual(['Box in 2 laps.', 'Set new medium.']);
    planned.strategy!.crossover.compound = null;
    planned.strategy!.pit!.mfd!.tyres = 'No Change';
    expect(texts(planned)).toEqual(['Box in 2 laps.', 'Set new slicks.']);
    planned.strategy!.pit!.mfd!.tyres = 'New Medium';
    expect(texts(planned)).toEqual(['Box in 2 laps.']);
  });

  it('calls the race start: the seconds to the formation lap on the grid, then formation with the pit lane closed', () => {
    const formation = start('starting', { gamePhase: 3 });
    expect(formation).toMatchObject([{ text: 'Formation lap. Pit lane closed.', priority: 1 }]);
    expect(formation[0].key).toContain('formation');
    // In the garage too, keyed by the session: the run opens only on getting in (driver, 2026-12-15).
    const garage = start('garage', { gamePhase: 3, inRealtime: false });
    expect(garage.map(call => call.text)).toEqual(['Formation lap. Pit lane closed.']);
    expect(garage[0].key).toBe(formation[0].key);
    // The green flag is the field's (GreenFlagWatch).
    expect(start('driving', { gamePhase: 5 })).toEqual([]);
    expect(start('starting', { gamePhase: 3, kind: 'practice' })).toEqual([]);
  });

  it('counts down to the formation lap on the grid, each mark only at its crossing (Road Atlanta races 2026-12-01)', () => {
    expect(grid(31)).toEqual([]);
    expect(grid(30)).toMatchObject([{ text: 'Formation lap in 30 seconds.', priority: 1, family: 'clock' }]);
    expect(grid(30)[0].key).toContain('start-30');
    expect(grid(28).map(call => call.text)).toEqual(['Formation lap in 30 seconds.']);
    expect(grid(10).map(call => call.key.split('|').at(-1))).toEqual(['start-10']);
    // The game's 60 s call too (driver, 2026-12-09: "we are missing the formation lap in 60 sec, the game call that").
    expect(grid(61)).toEqual([]);
    expect(grid(60)).toMatchObject([{ text: 'Formation lap in 1 minute.', priority: 1, family: 'clock' }]);
    expect(grid(58).map(call => call.key.split('|').at(-1))).toEqual(['start-60']);
    expect(grid(56)).toEqual([]);
    // Joined late: no stale mark.
    expect(grid(20)).toEqual([]);
    expect(grid(5)).toEqual([]);
    // Not in practice, nor without the session clock.
    expect(grid(10, { kind: 'practice' })).toEqual([]);
    expect(grid(10, { endSeconds: null })).toEqual([]);
    // Keyed by the game's track name, not the identity, which comes and resolves later (Sarthe 2026-12-16 and 17).
    expect(grid(60)[0].key).toBe('Circuit de la Sarthe|10|start-60');
  });

  it('opens the countdown with the time left, as a mark when one is that close (driver, 2026-12-09)', () => {
    expect(startOpening(17)).toEqual({ event: 'start-10', text: 'Formation lap in 10 seconds.' });
    expect(startOpening(12)).toEqual({ event: 'start-10', text: 'Formation lap in 10 seconds.' });
    expect(startOpening(44)).toEqual({ event: 'start-open', text: 'Formation lap in 40 seconds.' });
    expect(startOpening(37)).toEqual({ event: 'start-30', text: 'Formation lap in 30 seconds.' });
    expect(startOpening(29)).toEqual({ event: 'start-30', text: 'Formation lap in 30 seconds.' });
    expect(startOpening(26)).toEqual({ event: 'start-open', text: 'Formation lap in 25 seconds.' });
    expect(startOpening(6)).toEqual({ event: 'start-open', text: 'Formation lap in 5 seconds.' });
    expect(startOpening(59)).toEqual({ event: 'start-60', text: 'Formation lap in 1 minute.' });
    expect(startOpening(56)).toEqual({ event: 'start-open', text: 'Formation lap in 55 seconds.' });
    expect(startOpening(64)).toEqual({ event: 'start-60', text: 'Formation lap in 1 minute.' });
    expect(startOpening(179)).toEqual({ event: 'start-open', text: 'Formation lap in 2 minutes.' });
    expect(startOpening(659)).toEqual({ event: 'start-open', text: 'Formation lap in 10 minutes.' });
    expect(startOpening(660)).toBeNull();
    expect(startOpening(4.9)).toBeNull();
  });

  it('says the time left at each mark the race is long enough for', () => {
    expect(atMark(3600, 1790)).toEqual(['Thirty minutes to go.']);
    // No twenty minutes (driver, 2026-12-09: "drop the 20 min remaining").
    expect(atMark(3600, 1190)).toEqual([]);
    expect(atMark(3600, 590)).toEqual(['Ten minutes to go.']);
    expect(atMark(3600, 290)).toEqual(['Five minutes to go.']);
    expect(atMark(3600, 1730)).toEqual([]);
    // A 30-minute race does not open with "Thirty minutes to go.", a 36-minute race does.
    expect(atMark(1800, 1795)).toEqual([]);
    expect(atMark(2160, 1795)).toEqual(['Thirty minutes to go.']);
    expect(atMark(960, 590)).toEqual(['Ten minutes to go.']);
    // Hours only in races of 2 hours or more, each whole hour below the length.
    expect(atMark(5400, 3590)).toEqual([]);
    expect(atMark(7200, 3590)).toEqual(['One hour to go.']);
    expect(atMark(86400, 82790)).toEqual(['Twenty-three hours to go.']);
    expect(atMark(86400, 7190)).toEqual(['Two hours to go.']);
  });

  it('keeps only P1 calls, damage and deployment on the race\'s first lap', () => {
    const value = liveSnapshot({ strategy: liveStrategy(), session: liveSession({ playerLapsCompleted: 0 }) });
    value.strategy!.resource!.race!.sparePerLap = -0.3;
    expect(texts(value)).toEqual([]);
    // Le Mans race 2026-12-29: 120 kW emptied the battery half a lap after the green.
    value.strategy!.deployment = deployment();
    expect(texts(value)).toEqual(['Set deployment 40.']);
    value.strategy!.deployment = null;
    value.strategy!.damage = { ...value.strategy!.damage!, wheel: { problem: 'detached', corner: 'RL' } };
    expect(texts(value)).toEqual(['Rear left wheel lost. Box this lap.']);
    // The stop a lap-1 contact costs (Sarthe race 2026-12-17: the 30 s repair known from 265 s, nothing said before the stop).
    value.strategy!.damage = { wheel: null, body: 0.09, suspension: 0.13, partsDetached: false, impactLap: 1, lapsSinceImpact: 0,
      paceLossPerLap: null, lossToFinish: null, repairSeconds: 30, significant: true };
    value.strategy!.pit = { ...value.strategy!.pit!, serviceSeconds: 34 };
    expect(texts(value)).toEqual(['Suspension damage 13 percent. Repair 30 seconds.']);
  });
});
