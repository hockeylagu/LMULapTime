import type { LiveSnapshot } from '../../../types/live.js';
import type { LiveCorner, LiveDeployment } from '../../../types/liveStrategy.js';
import { DAMP_WETNESS, SLIGHTLY_WET_WETNESS } from '../../lapConditions.js';
import { LIVE_TYRE_CHANGE_TREAD } from '../liveInsights.js';
import { damagePercent, damageStop } from './damageStop.js';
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

const capital = (part: string): string => `${part.charAt(0).toUpperCase()}${part.slice(1)}`;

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
 * Strategy calls only in a race; weather calls in qualifying too; the deployment call in practice and qualifying too (qualifying since 2026-12-30, driver). Only while driving in realtime and not paused,
 * the start calls also before the green and in the garage;
 * on the race's first lap only P1 calls, damage and deployment. Keys carry the run and session, so a new run never inherits an old call;
 * calls that hold for a whole stop carry the stop, so a moving value does not repeat them.
 */
export function liveCalls(snapshot: LiveSnapshot | null): LiveCall[] {
  const session = snapshot?.session;
  if (!snapshot || !session || session.gamePhase === 9) return [];
  const calls: LiveCall[] = [];
  // The start calls in the garage too (driver, 2026-12-15), keyed by the session alone: the run's recording opens
  // only on getting in, and a call said in the garage is not said again in the car.
  if (snapshot.lifecycle === 'garage' || snapshot.lifecycle === 'starting' || snapshot.lifecycle === 'driving') {
    startCalls(session, (event, text, priority, family) => calls.push({ key: sessionCallKey(snapshot, event), text, priority, family }));
  }
  if ((snapshot.lifecycle !== 'driving' && snapshot.lifecycle !== 'starting') || !session.inRealtime || !snapshot.strategy) return calls;
  const strategy = snapshot.strategy;
  const call = (event: string, text: string, priority: LiveCallPriority, family: LiveCallFamily = 'strategy', waitSeconds?: number) => calls.push({
    key: [snapshot.identity?.layoutKey, session.sessionCode, snapshot.audit?.runId, event].join('|'), text, priority, family,
    ...(waitSeconds !== undefined ? { waitSeconds } : {}),
  });
  // Before the green (grid, formation, countdown) only the start calls.
  if (snapshot.lifecycle === 'starting') return calls;
  const mode = racePlanMode(strategy);
  const inPit = mode === 'in-pit';
  const deployment = deploymentText(strategy.deployment);
  // Once per target; dropped after 30 s (the advice comes a lap before the edge, and moves with every reading).
  if (deployment && !inPit) {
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
  // No damage call in the pit lane, leaving it included: the game's damage readings trail the repair. "Front right
  // puncture." came as the refitted wheel left the pits (Road Atlanta race 2026-12-01; the driver: "a call was also
  // done when the repairs was made"); "Damage. Stop 30 seconds." 1 s after the repair, the estimate still 30 s for 4 s
  // more (Sarthe race 2026-12-17).
  const damageCalls = !inPit && pit?.state !== 'exiting' && !lastLap;
  if (damage?.wheel && damageCalls) {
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
  // The menu's load against the stop's need: a short one says only the setting (driver, 2026-12-08: "if we remove the
  // pit menu or MFD call we know how to set it").
  const needed = race?.neededAfterStop;
  const set = pit?.mfd?.resourceValue;
  const setLoad = resource && needed != null && set != null && set < needed ? `Set ${name} ${spokenSetting(needed, resource.unit)}.` : null;
  const crossover = strategy.crossover;
  // The menu the change stops with, per stop like the other menu checks; "no tyre change" keeps the wets too.
  const menu = pit?.mfd?.tyres ?? null;
  let crossoverFix: string | null = null;
  if (crossover && !lastLap && pit?.state !== 'exiting' && menu !== null) {
    if (crossover.action === 'wets' && !/wet/i.test(menu)) crossoverFix = 'Set new wets.';
    if (crossover.action === 'slicks' && /wet|no change/i.test(menu)) crossoverFix = `Set new ${crossover.compound?.toLowerCase() ?? 'slicks'}.`;
  }
  const ratioFix = mode === 'pit' && fuelRatio?.recommended != null && fuelRatio.mfdSetting != null && fuelRatio.mfdSetting < fuelRatio.recommended
    ? `Fuel ratio too low. Set ${fuelRatio.recommended.toFixed(2)}.` : null;
  const coverage = tyres?.coverage;
  const unchangedFix = mode === 'pit' && coverage && coverage.projectedTread < LIVE_TYRE_CHANGE_TREAD && /no change/i.test(menu ?? '')
    ? 'Set new tyres.' : null;
  // Every menu fix on the box lap goes in the box call, so "Pit menu good." is never followed by one (driver, 2026-12-09).
  const fixes = [setLoad, crossoverFix, ratioFix, unchangedFix].filter(text => text !== null);
  if (boxNow) {
    // With the menu read, the box call confirms it or says the load to set (Watkins Glen race 2026-12-08: the menu
    // right at 54 percent, the call said "Energy 54 percent." and the driver: "we said the number of the VE needed but
    // not if the MFD was ok so i needed to check"; a value read back is no confirmation: "a pit menu ok style of
    // confirmation the repeating the value is introducing questionning"). The tyres keep their own checks. Without the
    // menu, the whole stop as the MFD should read, each value its own sentence so prepared clips join at full stops:
    // "Energy 38 percent." and "No tyre change.".
    const amount = resource && needed != null
      ? `${name} ${spokenSetting(needed, resource.unit)}${resource.unit === '%' ? ' percent' : ' litres'}` : null;
    const load = resource && needed != null && set != null ? ` ${fixes.join(' ') || 'Pit menu good.'}`
      : [amount, spokenTyres(pit?.mfd?.tyres)].filter(part => part !== null).map(part => ` ${capital(part)}.`).join('');
    call(`box-now-${stop}`, `Box this lap.${load}`, 1);
  }
  if (mode === 'pit' && (race?.pitInLaps === 1 || race?.pitInLaps === 2)) {
    call(`box-in-${race.pitInLaps}-${stop}`, race.pitInLaps === 2 ? 'Box in 2 laps.' : 'Box next lap.', 2);
  }
  if (crossover && !lastLap && pit?.state !== 'exiting') {
    // The planned stop's own box call already carries the stop: never two P1 box calls.
    if (crossover.when === 'now' && !boxNow) call(`crossover-${crossover.action}`, `Box this lap for ${crossover.action}.`, 1);
    // On the box lap the box call carries the fixes.
    if (crossoverFix && !boxNow) call(`pit-tyres-${crossover.action}-${stop}`, crossoverFix, 2);
  }
  if (mode === 'pit') {
    if (setLoad && !boxNow) call(`pit-resource-short-${stop}`, setLoad, 2);
    if (ratioFix && !boxNow) call(`pit-ratio-short-${stop}`, ratioFix, 2);
    // The ratio changes only at a stop, so it is said with the stop's menu, never on a lap with none coming (driver,
    // 2026-11-24, after hearing it on lap 2 at Le Mans).
    if (fuelRatio?.fuelBiasLaps != null && fuelRatio.fuelBiasLaps < 0) {
      call(`fuel-limits-energy-${stop}`, 'Fuel runs out before energy. Check your fuel ratio.', 2);
    }
  }
  if (coverage && coverage.projectedTread < LIVE_TYRE_CHANGE_TREAD) {
    if (unchangedFix) {
      if (!boxNow) call(`pit-tyres-unchanged-${stop}`, unchangedFix, 2);
    } else {
      call(`tyre-coverage-${coverage.target}-${stop}`, `Tyres won't reach the ${coverage.target === 'finish' ? 'flag' : 'stop'}. Plan a change.`, 3);
    }
  }
  const repairStop = damageStop(strategy);
  if (damage?.significant && damageCalls && damage.repairSeconds !== null && repairStop) {
    const known = damagePercent(damage);
    const what = known ? `${known.part === 'suspension' ? 'Suspension' : 'Body'} damage ${known.percent} percent.` : 'Damage.';
    const stopCost = spokenSeconds(repairStop.seconds);
    const amount = stopCost === null ? 'over 5 minutes' : `${stopCost} seconds`;
    const cost = repairStop.extraStop ? `Stop costs ${amount}.` : `Repair ${amount}.`;
    // Keyed by the repair, which settles within seconds of the impact while the total creeps with the fuel.
    const repair = spokenSeconds(damage.repairSeconds) ?? 'long';
    if (damage.lossToFinish !== null) {
      // The stop against our measured loss to the flag.
      const loss = spokenSeconds(damage.lossToFinish);
      const verdict = repairStop.seconds >= damage.lossToFinish ? ' Stay out.' : '';
      call(`damage-${repair}`, `${what} Costs ${loss === null ? 'over 5 minutes' : `${loss} seconds`} to the flag. ${cost}${verdict}`, 2, 'damage');
    } else if (pit?.serviceSeconds != null && !(damage.suspension === 0 && damage.body === 0)) {
      // Before the pace loss is known (three laps after the impact): how bad it is and what the stop costs (Sebring race
      // 2026-11-25: 87 s known 10 s after the crash, the pits 3 minutes later, nothing said). The repair estimate can come
      // before the damage reply, still all zero: the call waits for the percent (driver, 2026-12-30: "i was not going to
      // do the whole race with a yellow suspension, but at 7%").
      call(`damage-stop-${repair}`, `${what} ${cost}`, 2, 'damage');
    }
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

type CallSink = (event: string, text: string, priority: LiveCallPriority, family: LiveCallFamily) => void;

/**
 * The key of a call said once a session, in the garage or the car: no run, which opens only on getting in. The game's
 * track name, there from the first reading: the identity comes later and resolves later still, and a key that changed
 * with it said the minute twice at Sarthe (2026-12-16 `|10|start-60` then `sarthe_full|10|start-60`; 2026-12-17
 * `Circuit de la Sarthe|10|start-60` then `sarthe_full|10|start-60`).
 */
export const sessionCallKey = (snapshot: LiveSnapshot, event: string): string =>
  [snapshot.session?.trackName, snapshot.session?.sessionCode, event].join('|');

/** rF2 game phases (`LiveSessionInfo.gamePhase`): before the session (the grid) and the formation lap. */
const BEFORE_PHASE = 0;
const FORMATION_PHASE = 3;
/** Seconds to the formation lap said on the grid; each only within 3 s after its mark, so a late join says no stale one. */
export const START_MARKS = [60, 30, 10] as const;
const START_MARK_WINDOW_S = 3;
/** The opening call says the minutes up to this many (`startOpening`). */
export const START_OPENING_MAX_MINUTES = 10;
/** The 60 s mark says one minute, as the opening does (driver, 2026-12-16: "only call one minute"). */
export const startMarkText = (mark: number): string => mark === 60 ? 'Formation lap in 1 minute.' : `Formation lap in ${mark} seconds.`;

/**
 * The first call of the countdown, from the seconds left when it is first seen, in the garage or the car (driver,
 * 2026-12-09: "the 60s will be close so, i still want a call when the countdown begins"; online the driver gets in with
 * 5-20 s left): inside a mark's window, that mark; from 60 s the whole minutes rounded down, "Formation lap in 1
 * minute." keyed as the 60 s mark so that mark is not said again; below, the seconds rounded down to 5, said as the
 * mark when they are a mark or within 5 s above one ("in 10 seconds" with 17 s left, keyed as that mark), else
 * "Formation lap in 40 seconds." (`start-open`). Nothing under 5 s nor past `START_OPENING_MAX_MINUTES`.
 */
export function startOpening(left: number): { event: string; text: string } | null {
  if (!(left >= 5) || left >= (START_OPENING_MAX_MINUTES + 1) * 60) return null;
  const own = START_MARKS.find(mark => left <= mark && left > mark - START_MARK_WINDOW_S);
  if (own !== undefined) return { event: `start-${own}`, text: startMarkText(own) };
  if (left >= 60) {
    const minutes = Math.floor(left / 60);
    return minutes === 1 ? { event: 'start-60', text: startMarkText(60) } : { event: 'start-open', text: `Formation lap in ${minutes} minutes.` };
  }
  const rounded = Math.floor(left / 5) * 5;
  const mark = START_MARKS.find(value => rounded >= value && rounded - value <= 5);
  return mark !== undefined ? { event: `start-${mark}`, text: startMarkText(mark) } : { event: 'start-open', text: `Formation lap in ${rounded} seconds.` };
}

/**
 * The race start, as LMU 1.5's race director says it, so the driver can switch theirs off (2026-12-08): on the grid
 * "Formation lap in 1 minute." (driver, 2026-12-09: "we are missing the formation lap in 60 sec, the game call
 * that"; said as one minute since 2026-12-16), "in 30 seconds." and "in 10 seconds.", then "Formation lap. Pit lane closed." in the formation phase
 * (P1). On the grid (phase 0) the session clock runs out at the formation lap: `endSeconds` read 64 and the formation
 * began at 67 s in both online Road Atlanta races of 2026-12-01. The countdown's first call (`startOpening`) is the
 * field's, which keeps the seconds left when the player was first seen on the grid; the green flag, by class, too
 * (`GreenFlagWatch`), which reads every car's phase.
 */
function startCalls(session: NonNullable<LiveSnapshot['session']>, call: CallSink): void {
  if (session.kind !== 'race') return;
  if (session.gamePhase === BEFORE_PHASE && session.endSeconds !== null) {
    const left = session.endSeconds - session.elapsedSeconds;
    for (const mark of START_MARKS) {
      if (left <= mark && left > mark - START_MARK_WINDOW_S) call(`start-${mark}`, startMarkText(mark), 1, 'clock');
    }
  }
  if (session.gamePhase === FORMATION_PHASE) call('formation', 'Formation lap. Pit lane closed.', 1, 'clock');
}

const HOURS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty', 'Twenty-one', 'Twenty-two', 'Twenty-three'];

/** The time left in a timed race worth a call, in seconds, with its words (`radioSentences` lists them all). */
export const CLOCK_MARKS: ReadonlyArray<readonly [number, string]> = [
  ...HOURS.map((hours, index) => [(index + 1) * 3600, `${hours} ${index === 0 ? 'hour' : 'hours'} to go.`] as const).toReversed(),
  // No twenty minutes (driver, 2026-12-09: "drop the 20 min remaining").
  [1800, 'Thirty minutes to go.'], [600, 'Ten minutes to go.'], [300, 'Five minutes to go.'],
];
/** A mark is said only in a race longer than it by this much: a 30-minute race does not open with "Thirty minutes to go.". */
const MARK_MARGIN = 300;
/** Hour marks only in races this long or longer. */
const HOUR_RACE = 7200;

/**
 * The session clock: the time left at each mark ("Thirty minutes to go.", "One hour to go." in races of 2 hours or
 * more; 2026-12-08, the driver asked for "more minutes to go") (P3; the race's "Last lap." reads the leader, `LeaderLastLapWatch`); in qualifying, once a
 * lap, whether the lap started leaves time for one more (P2), from the player's session best: "Last lap." when it is
 * the last (driver, 2026-11-25: "No time for another lap." was too flat; 2026-12-08: "Remove the push it's
 * awkward"). A pit request does not silence it, only the pit lane: a request can be a misclick (Portimão qualifying
 * 2026-11-25, pressed 1.6 s after the line, and the call was lost).
 */
function clockCalls(snapshot: LiveSnapshot, call: CallSink): void {
  const session = snapshot.session!;
  const left = session.endSeconds === null ? null : session.endSeconds - session.elapsedSeconds;
  if (session.kind === 'race') {
    const length = session.endSeconds ?? 0;
    for (const [mark, text] of CLOCK_MARKS) {
      if (left === null || left > mark || left <= mark - 60 || length <= mark + MARK_MARGIN) continue;
      if (mark >= 3600 && length < HOUR_RACE) continue;
      call(`to-go-${mark}`, text, 3, 'clock');
    }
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
  if (atLine < pace) call(`quali-lap-${lap}`, 'Last lap.', 2, 'clock');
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
function weatherCalls(snapshot: LiveSnapshot, call: CallSink): void {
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

/**
 * On the race's first lap only P1 calls, damage and deployment speak (damage since 2026-12-17: at Sarthe the 30 s repair
 * was known from 265 s and nothing was said before the stop at the end of lap 1; deployment since 2026-12-29: 120 kW
 * emptied the battery there half a lap after the green); then the most urgent first, keeping the order
 * within a priority.
 */
function firstLap(session: { kind: string | null; playerLapsCompleted: number | null }, calls: LiveCall[]): LiveCall[] {
  const kept = session.kind === 'race' && session.playerLapsCompleted === 0
    ? calls.filter(call => call.priority === 1 || call.family === 'damage' || call.family === 'deployment') : calls;
  return kept.map((call, index) => ({ call, index })).sort((a, b) => a.call.priority - b.call.priority || a.index - b.index).map(({ call }) => call);
}
