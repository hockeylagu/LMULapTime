import type { LiveSnapshot } from '../../../types/live.js';
import type { LiveCorner, LiveDeployment } from '../../../types/liveStrategy.js';
import { DAMP_WETNESS, SLIGHTLY_WET_WETNESS } from '../../lapConditions.js';
import { LIVE_TYRE_CHANGE_TREAD } from '../liveInsights.js';
import { racePlanMode } from './racePlanMode.js';

/** P1 interrupts at once; P2 and P3 wait for a straight; only incidents in the first 4 s after the line; P3 has a budget per lap. */
export type LiveCallPriority = 1 | 2 | 3;
export type LiveCallFamily = 'strategy' | 'damage' | 'deployment' | 'incident' | 'traffic' | 'clock' | 'weather';

/** A radio call the engine proposes; the scheduler decides whether and when it is said. */
export interface LiveCall {
  /** Stable while the call means the same thing; a new key is a new call. */
  key: string;
  text: string;
  priority: LiveCallPriority;
  family: LiveCallFamily;
  /**
   * How long the call may wait before it no longer helps: a P2/P3 for its slot, a P1 or an `immediate` call behind one
   * being said (the page drops it after that). The scheduler's defaults without it.
   */
  waitSeconds?: number;
  /** A P2/P3 said without waiting for a slot, after anything playing: the moment comes before a slot would (traffic). */
  immediate?: boolean;
}

const SPOKEN_CORNERS: Record<LiveCorner, string> = { FL: 'Front left', FR: 'Front right', RL: 'Rear left', RR: 'Rear right' };

/**
 * What a stop loads, as set in the pit menu: whole percent of VE, whole litres rounded up (driver, 2026-11-23: a value
 * the engineer's clips can say); the unit is left out.
 */
const spokenSetting = (value: number, unit: '%' | 'L'): string =>
  `${unit === '%' ? Math.round(value) : Math.ceil(Math.round(value * 10) / 10)}`;

/** Seconds as the damage call says them, each with a clip: the nearest 5 (at least 5) to 5 minutes, null past that. */
const spokenSeconds = (seconds: number): number | null => {
  const stepped = Math.max(5, Math.round(seconds / 5) * 5);
  return stepped <= 300 ? stepped : null;
};

/** The MFD tyre setting as said on the radio: `no tyre change`, `new medium`. */
const spokenTyres = (setting: string | null | undefined): string | null => {
  if (!setting) return null;
  return /no change/i.test(setting) ? 'no tyre change' : setting.trim().toLowerCase();
};

/** "Set deployment 40." in kW from the plugin, else the game's map position; null unless a new target is advised. */
export function deploymentText(deployment: LiveDeployment | null | undefined): string | null {
  if (!deployment || deployment.settlingLaps > 0) return null;
  const { current, target } = deployment;
  if (current === null || target === null || target === current) return null;
  return deployment.unit === 'kW' ? `Set deployment ${target}.` : `Set deployment map ${target}.`;
}

/**
 * Every call that applies to a snapshot, most important first: radio adds a decision or consequence, routine dashboard
 * values stay silent. The scheduler says the first one not yet said, so a call heard once lets the next one through.
 * Strategy calls only in a race; weather calls in qualifying too; the deployment call in practice too. Only while driving in realtime and not paused;
 * on the race's first lap only P1 calls. Keys carry the run and session, so a new run never inherits an old call;
 * calls that hold for a whole stop carry the stop, so a moving value does not repeat them.
 */
export function liveCalls(snapshot: LiveSnapshot | null): LiveCall[] {
  const session = snapshot?.session;
  if (!snapshot || snapshot.lifecycle !== 'driving' || !session || !session.inRealtime || session.gamePhase === 9
    || !snapshot.strategy) return [];
  const strategy = snapshot.strategy;
  const calls: LiveCall[] = [];
  const call = (event: string, text: string, priority: LiveCallPriority, family: LiveCallFamily = 'strategy', waitSeconds?: number) => calls.push({
    key: [snapshot.identity?.layoutKey, session.sessionCode, snapshot.audit?.runId, event].join('|'), text, priority, family,
    ...(waitSeconds !== undefined ? { waitSeconds } : {}),
  });
  const mode = racePlanMode(strategy);
  const inPit = mode === 'in-pit';
  const deployment = deploymentText(strategy.deployment);
  // Once per target; dropped after 30 s (the advice comes a lap before the edge, and moves with every reading).
  if (deployment && !inPit && (session.kind === 'race' || session.kind === 'practice')) {
    call(`deployment-${strategy.deployment!.current}-${strategy.deployment!.target}`, deployment, 2, 'deployment', 30);
  }
  clockCalls(snapshot, call);
  weatherCalls(snapshot, call);
  if (session.kind !== 'race' || mode === 'calculating') return firstLap(session, calls);
  const { resource, pit, damage, tyres, fuelRatio } = strategy;
  const race = resource?.race;
  const name = resource?.kind === 'fuel' ? 'fuel' : 'energy';
  const stop = race?.stopsAfterNext ?? 0;
  // No damage call on the last lap, where no stop is possible (Road Atlanta race 2026-12-01, driver: "the call for the
  // damage at the end of the last race was not necessary").
  const lastLap = snapshot.lapsLeft != null && snapshot.lapsLeft.laps <= 1;
  // No wheel call in the pit lane, leaving it included: "Front right puncture." came as the refitted wheel left the
  // pits (Road Atlanta race 2026-12-01; the driver: "a call was also done when the repairs was made").
  if (damage?.wheel && !inPit && pit?.state !== 'exiting' && !lastLap) {
    call(`wheel-${damage.wheel.corner}-${damage.wheel.problem}`,
      `${SPOKEN_CORNERS[damage.wheel.corner]} ${damage.wheel.problem === 'flat' ? 'puncture' : 'wheel lost'}. Box this lap.`, 1, 'damage');
  }
  // Once per penalty: the count going up is a new one.
  if (pit?.penalties && !inPit) call(`penalty-${pit.penalties}`, 'Penalty pending.', 1);
  if (inPit) {
    // The penalty type is not known live: the wording stays neutral.
    if (pit?.penalties) call('penalty-service', 'Penalty. No service on this stop.', 1);
    return firstLap(session, calls);
  }
  const boxNow = mode === 'pit' && race?.pitInLaps === 0;
  if (boxNow) {
    // The whole stop, as the MFD should read: what to load and the tyres.
    const amount = resource && race.neededAfterStop != null
      ? `${name} ${spokenSetting(race.neededAfterStop, resource.unit)}${resource.unit === '%' ? ' percent' : ' litres'}` : null;
    // Each value its own sentence, so prepared clips join at full stops: "Energy 38 percent." and "No tyre change."
    // instead of one clip per load and tyre pair.
    const load = [amount, spokenTyres(pit?.mfd?.tyres)].filter(part => part !== null)
      .map(part => ` ${part.charAt(0).toUpperCase()}${part.slice(1)}.`).join('');
    call(`box-now-${stop}`, `Box this lap.${load}`, 1);
  }
  if (mode === 'pit' && (race?.pitInLaps === 1 || race?.pitInLaps === 2)) {
    call(`box-in-${race.pitInLaps}-${stop}`, race.pitInLaps === 2 ? 'Box in 2 laps.' : 'Box next lap.', 2);
  }
  const crossover = strategy.crossover;
  if (crossover && !lastLap && pit?.state !== 'exiting') {
    // The planned stop's own box call already carries the stop: never two P1 box calls.
    if (crossover.when === 'now' && !boxNow) call(`crossover-${crossover.action}`, `Box this lap for ${crossover.action}.`, 1);
    // The menu the change stops with, per stop like the other menu checks; "no tyre change" keeps the wets too.
    const menu = pit?.mfd?.tyres ?? null;
    if (menu !== null && crossover.action === 'wets' && !/wet/i.test(menu)) {
      call(`pit-tyres-wets-${stop}`, 'Pit menu has no wets. Set new wets.', 2);
    }
    if (menu !== null && crossover.action === 'slicks' && /wet|no change/i.test(menu)) {
      call(`pit-tyres-slicks-${stop}`, `${/wet/i.test(menu) ? 'Pit menu has wets.' : 'Pit menu has no tyre change.'} Set new ${
        crossover.compound?.toLowerCase() ?? 'slicks'}.`, 2);
    }
  }
  if (mode === 'pit') {
    const needed = race?.neededAfterStop;
    const set = pit?.mfd?.resourceValue;
    if (needed != null && set != null && set < needed && resource) {
      call(`pit-resource-short-${stop}`, `Pit menu ${name} too low. Set ${spokenSetting(needed, resource.unit)}.`, 2);
    }
    if (fuelRatio?.recommended != null && fuelRatio.mfdSetting != null && fuelRatio.mfdSetting < fuelRatio.recommended) {
      call(`pit-ratio-short-${stop}`, `Fuel ratio too low. Set ${fuelRatio.recommended.toFixed(2)}.`, 2);
    }
    // The ratio changes only at a stop, so it is said with the stop's menu, never on a lap with none coming (driver,
    // 2026-11-24, after hearing it on lap 2 at Le Mans).
    if (fuelRatio?.fuelBiasLaps != null && fuelRatio.fuelBiasLaps < 0) {
      call(`fuel-limits-energy-${stop}`, 'Fuel runs out before energy. Check your fuel ratio.', 2);
    }
  }
  const coverage = tyres?.coverage;
  if (coverage && coverage.projectedTread < LIVE_TYRE_CHANGE_TREAD) {
    if (mode === 'pit' && /no change/i.test(pit?.mfd?.tyres ?? '')) {
      call(`pit-tyres-unchanged-${stop}`, 'Pit menu has no tyre change. Set new tyres.', 2);
    } else {
      call(`tyre-coverage-${coverage.target}-${stop}`, `Tyres won't reach the ${coverage.target === 'finish' ? 'flag' : 'stop'}. Plan a change.`, 3);
    }
  }
  const stopSeconds = spokenSeconds(pit?.serviceSeconds ?? 0);
  if (damage?.significant && !lastLap && damage.lossToFinish === null && damage.repairSeconds !== null && pit?.serviceSeconds != null) {
    // Before the pace loss is known (two laps after the impact): how long the stop stands, from the game's estimate as
    // the MFD is set (Sebring race 2026-11-25: 87 s known 10 s after the crash, the pits 3 minutes later, nothing said).
    // Keyed by the repair, which settles within seconds of the impact while the total creeps with the fuel.
    call(`damage-stop-${spokenSeconds(damage.repairSeconds) ?? 'long'}`,
      `Damage. Stop ${stopSeconds === null ? 'over 5 minutes' : `${stopSeconds} seconds`}.`, 2, 'damage');
  }
  if (damage?.significant && !lastLap && damage.lossToFinish !== null && damage.repairSeconds !== null) {
    // LMU's repair estimate against our measured loss to the flag; staying out is said only when the repair alone costs more.
    const what = damage.suspension ? 'Suspension damage' : 'Damage';
    const verdict = damage.repairSeconds >= damage.lossToFinish ? ' Stay out.' : '';
    const repair = spokenSeconds(damage.repairSeconds);
    const cost = spokenSeconds(damage.lossToFinish);
    call(`damage-${repair ?? 'long'}`,
      `${what}. Repair ${repair === null ? 'over 5 minutes' : `${repair} seconds`}. Costs ${cost === null ? 'over 5 minutes' : `${cost} seconds`} to the flag.${verdict}`, 2, 'damage');
  }
  if (mode === 'saving' && resource?.saving) {
    call(`saving-to-finish-${stop}`, `Save ${Math.max(1, Math.ceil(resource.saving.savePercent))} percent to finish.`, 3);
  }
  // Not on the box lap: holding the pit lap means nothing once the stop is now (Le Mans 2026-10-22, 10-23).
  if (mode !== 'sprint' && race?.sparePerLap != null && race.sparePerLap < 0 && race.pitInLaps !== 0) {
    const hold = race.pitLap != null ? `Save to pit on lap ${race.pitLap}.` : 'Save to keep our pit lap.';
    call(`over-budget-${stop}`, `${resource?.kind === 'fuel' ? 'Fuel' : 'Energy'} use too high. ${hold}`, 3);
  }
  return firstLap(session, calls);
}

/** Ten minutes left in a race. */
const TEN_MINUTES = 600;

/**
 * The session clock: "Ten minutes to go." and "Last lap." in a race (P3); in qualifying, once a lap, whether the lap
 * started leaves time for one more (P2), from the player's session best: "Last lap, push." when it is the last (driver,
 * 2026-11-25: "No time for another lap." was too flat). A pit request does not silence it, only the pit lane: a
 * request can be a misclick (Portimão qualifying 2026-11-25, pressed 1.6 s after the line, and the call was lost).
 */
function clockCalls(snapshot: LiveSnapshot, call: (event: string, text: string, priority: LiveCallPriority, family: LiveCallFamily) => void): void {
  const session = snapshot.session!;
  const left = session.endSeconds === null ? null : session.endSeconds - session.elapsedSeconds;
  if (session.kind === 'race') {
    if (left !== null && left <= TEN_MINUTES && left > TEN_MINUTES - 60) call('ten-minutes', 'Ten minutes to go.', 3, 'clock');
    if (snapshot.lapsLeft?.laps === 1) call('last-lap', 'Last lap.', 3, 'clock');
    return;
  }
  const pace = snapshot.sessionBest?.lapSeconds ?? null;
  const lap = session.playerLapsCompleted;
  if (session.kind !== 'qualifying' || left === null || pace === null || !lap) return;
  const pitState = snapshot.strategy?.pit?.state;
  if (pitState !== 'none' && pitState !== 'request') return;
  // A lap started before the clock runs out still counts; only the next one would not start. What was left at the
  // line decides, wherever in the lap the call is made: judged on the clock now, "one more lap" came twice, the first
  // a lap early (Sebring qualifying 2026-11-22).
  const start = session.playerLapStartSeconds ?? session.elapsedSeconds;
  const atLine = left + Math.max(0, session.elapsedSeconds - start);
  if (atLine < pace) call(`quali-lap-${lap}`, 'Last lap, push.', 2, 'clock');
  else if (atLine < 2 * pace) call(`quali-lap-${lap}`, 'One more lap after this.', 2, 'clock');
}

/** The path wetness steps the game shows (lapConditions.ts), as said on the radio. */
export const WETNESS_STEPS = [[0, 'dry'], [DAMP_WETNESS, 'damp'], [SLIGHTLY_WET_WETNESS, 'slightly wet'], [0.4, 'wet'], [0.6, 'very wet'],
  [1, 'extremely wet']] as const;

/** The step a path wetness reads as, from the midpoint below each step: the live value is quantized to 0.05 (0.125 reads 0.15). */
export function wetnessStep(wetness: number): string {
  let step: string = WETNESS_STEPS[0][1];
  for (let index = 1; index < WETNESS_STEPS.length; index++) {
    if (wetness >= (WETNESS_STEPS[index - 1][0] + WETNESS_STEPS[index][0]) / 2) step = WETNESS_STEPS[index][1];
  }
  return step;
}

/**
 * Rain coming or stopping, and the track getting wetter or drying, in races and qualifying, on track (P2). The driver
 * missed them in the Road Atlanta race of 2026-12-01 (50 % rain at lap 5, Damp at lap 5, Slightly wet at lap 7, wets
 * around lap 7, drying from lap 11). The forecast is keyed by its node, so a lap estimate moving by one (5 → 4) is not
 * said again; the lap, never minutes. The track is keyed by its step and direction; a steady trend says nothing.
 */
function weatherCalls(snapshot: LiveSnapshot, call: (event: string, text: string, priority: LiveCallPriority, family: LiveCallFamily) => void): void {
  const kind = snapshot.session!.kind;
  const pitState = snapshot.strategy?.pit?.state;
  if ((kind !== 'race' && kind !== 'qualifying') || (pitState && pitState !== 'none' && pitState !== 'request')) return;
  const forecast = snapshot.strategy?.forecast;
  if (forecast && forecast.change !== 'none' && forecast.lap !== null) {
    call(`forecast-${forecast.change}-${forecast.atSeconds}`,
      `${forecast.change === 'rain' ? 'Rain expected' : 'Rain stopping'} around lap ${forecast.lap}.`, 2, 'weather');
  }
  const weather = snapshot.weather;
  if (!weather) return;
  const step = wetnessStep(weather.avgPathWetness);
  if (weather.wetnessTrend === 'rising' && step !== 'dry') call(`track-wetter-${step}`, `Track now ${step}.`, 2, 'weather');
  if (weather.wetnessTrend === 'falling') {
    call(`track-drier-${step}`, step === 'dry' ? 'Track now dry.' : `Track drying, now ${step}.`, 2, 'weather');
  }
}

/** On the race's first lap only P1 calls speak; then the most urgent first, keeping the order within a priority. */
function firstLap(session: { kind: string | null; playerLapsCompleted: number | null }, calls: LiveCall[]): LiveCall[] {
  const kept = session.kind === 'race' && session.playerLapsCompleted === 0 ? calls.filter(call => call.priority === 1) : calls;
  return kept.map((call, index) => ({ call, index })).sort((a, b) => a.call.priority - b.call.priority || a.index - b.index).map(({ call }) => call);
}
