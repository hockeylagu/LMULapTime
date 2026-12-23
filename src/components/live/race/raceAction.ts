import type { LiveSnapshot } from '../../../../shared/types/live.js';
import type { LiveDamage, LiveForecast, LivePitInfo, LiveResourcePlan, LiveTyreCrossover, LiveTyres } from '../../../../shared/types/liveStrategy.js';
import { UNKNOWN } from '../liveFormat.js';
import { deploymentReadout } from './deploymentReadout.js';
import { LIVE_TYRE_CHANGE_TREAD, LIVE_TYRE_TREAD_FLOOR, treadTone } from '../../../../shared/domain/live/liveInsights.js';
import { racePlanMode, type RaceMode } from '../../../../shared/domain/live/radio/racePlanMode.js';
import {
  CORNER_NAMES, compoundTone, formatAmount, formatPerLap, formatSecondsRange, resourceName, tyreCallText,
  type CompoundTone,
} from './livePlanFormat.js';
import { plural } from '../../../utils/format/countFormat.js';

/** `data` is a figure on a bottom line, read at speed; `muted` what only explains (a source, an unread MFD). */
export type PlanTone = 'gain' | 'loss' | 'warn' | 'data' | 'muted' | CompoundTone | null;

export interface PlanReadout {
  label: string;
  /** A word after the label (`TYRES · MEDIUM`) in its own tone. */
  labelAccent?: string;
  labelAccentTone?: PlanTone;
  value: string;
  unit?: string;
  note?: string;
  /** Render tyre compound words in the note using their sidewall colours. */
  compoundNote?: boolean;
  tone?: PlanTone;
  noteTone?: PlanTone;
  detail?: string;
  detailTone?: PlanTone;
}

/**
 * The race primary area. Every mode keeps one question per slot, so nothing is searched for when the advice changes:
 * the lead is what to do now, the first cell the energy (VE or fuel), the second the tyres, the third the car's systems
 * (deployment, fuel ratio) or else the forecast.
 */
export interface RacePlanView {
  mode: RaceMode;
  action: PlanReadout;
  /** The car column is empty when there is nothing to set or watch (no battery, no stop, no weather change). */
  cells: [energy: PlanReadout, tyres: PlanReadout, car: PlanReadout | null];
}

/** `RAIN ~LAP 20 · 60%`, `RAIN ENDS ~LAP 25`, `DRY` (no rain to the end): the forecast explains, it never recommends. */
export function forecastText(forecast: LiveForecast): string {
  if (forecast.change === 'none') return 'DRY';
  const lap = forecast.lap !== null ? `~LAP ${forecast.lap}` : null;
  return forecast.change === 'rain'
    ? ['RAIN', lap, `${forecast.chance}%`].filter(Boolean).join(' · ').replace('RAIN · ', 'RAIN ')
    : ['RAIN ENDS', lap].filter(Boolean).join(' ');
}

/** The tread line of a tyre cell: at the pit or the finish when projected, else the worst tyre now. */
function treadLine(tyres: LiveTyres | null): Pick<PlanReadout, 'detail' | 'detailTone'> {
  const coverage = tyres?.coverage;
  if (coverage) return {
    detail: `TREAD AT ${coverage.target === 'finish' ? 'FINISH' : 'PIT'} ~${Math.round(coverage.projectedTread * 100)}%${coverage.corner ? ` ${coverage.corner}` : ''}`,
    detailTone: treadTone(coverage.projectedTread) ?? 'data',
  };
  return tyres?.worst != null ? { detail: `TREAD ${Math.round(tyres.worst * 100)}%`, detailTone: 'data' } : {};
}

/** The tyres without a stop to set: the projected tread leads. */
function tyresCell(tyres: LiveTyres | null): PlanReadout {
  const coverage = tyres?.coverage;
  if (coverage) return {
    label: `TREAD AT ${coverage.target === 'finish' ? 'FINISH' : 'PIT'}`,
    value: `~${Math.round(coverage.projectedTread * 100)}`, unit: `%${coverage.corner ? ` ${coverage.corner}` : ''}`,
    note: coverage.projectedTread < LIVE_TYRE_TREAD_FLOOR ? 'BELOW 40% MIN' : coverage.projectedTread < LIVE_TYRE_CHANGE_TREAD ? 'BELOW 50% CHANGE' : undefined,
    detail: coverage.availableSetsCover === false ? 'NOT ENOUGH SETS' : undefined,
    tone: treadTone(coverage.projectedTread),
  };
  const worst = tyres?.worst ?? null;
  return {
    label: 'TYRES',
    labelAccent: tyres?.compound?.toUpperCase(),
    labelAccentTone: compoundTone(tyres?.compound),
    value: worst === null ? UNKNOWN : `${Math.round(worst * 100)}`,
    unit: worst === null ? undefined : '%',
    note: tyres?.newSets === 0 ? 'NO NEW SETS' : undefined,
  };
}

/** `now`: the stop is this lap (damage, in the pit lane), maybe earlier than planned: its target covers more laps. */
function mfdResourceCell(resource: LiveResourcePlan, pit: LivePitInfo | null, now: boolean): PlanReadout {
  const race = resource.race;
  const needed = !race ? null : now ? race.neededStopNow : race.neededAfterStop;
  const set = pit?.mfd?.resourceValue ?? null;
  const short = needed !== null && set !== null && set < needed;
  return {
    label: `${resourceName(resource.kind)} · MFD`,
    value: formatAmount(needed, resource.unit),
    unit: resource.unit,
    note: set === null ? 'MFD NOT READ' : set === needed ? undefined : `SET ${formatAmount(set, resource.unit)}${resource.unit}${short ? ' · RAISE' : ''}`,
    noteTone: set === null ? 'muted' : short ? 'loss' : 'gain',
  };
}

/** The tyre call to set on the MFD, checked against a crossover and against a worn set left on. */
function tyreMfdCell(pit: LivePitInfo | null, tyres: LiveTyres | null, crossover: LiveTyreCrossover | null, damage: LiveDamage | null): PlanReadout {
  const call = pit?.mfd?.tyres ?? null;
  const cell: PlanReadout = { label: 'TYRES · MFD', value: tyreCallText(call), tone: compoundTone(call), ...treadLine(tyres) };
  if (crossover) {
    const matches = call !== null && !/no change/i.test(call) && (crossover.action === 'wets'
      ? /wet/i.test(call) : !/wet/i.test(call) && (!crossover.compound || call.toLowerCase().includes(crossover.compound.toLowerCase())));
    cell.detail = `${crossover.reason === 'dry' ? 'TRACK DRY' : 'TRACK SLIGHTLY WET'}${crossover.when === 'planned-stop' ? ' · AT THE STOP' : ''}`;
    cell.detailTone = 'loss';
    if (!matches) Object.assign(cell, { tone: 'loss', note: `SET NEW ${crossover.compound?.toUpperCase() ?? 'SLICKS'}`, noteTone: 'loss' });
    return cell;
  }
  const coverage = tyres?.coverage;
  const needsNew = !!damage?.wheel || (coverage != null && coverage.projectedTread < LIVE_TYRE_CHANGE_TREAD);
  if (needsNew && /no change/i.test(call ?? '')) {
    Object.assign(cell, { value: tyres?.compound ? `NEW ${tyres.compound.toUpperCase()}` : 'NEW SET', tone: 'warn', note: 'SET NO CHANGE', noteTone: 'loss' });
  } else if (call === null) {
    Object.assign(cell, { note: 'MFD NOT READ', noteTone: 'muted' });
  } else if (coverage?.availableSetsCover === false) {
    Object.assign(cell, { note: 'NOT ENOUGH SETS', noteTone: 'loss' });
  } else if (tyres?.newSets === 0) {
    Object.assign(cell, { note: 'NO NEW SETS', noteTone: 'warn' });
  }
  return cell;
}

/** The stop's time on the lead's note line: the service estimate, or the penalty and the repair it waits for. */
function stopNote(pit: LivePitInfo | null, repairSeconds: number | null): Pick<PlanReadout, 'note' | 'noteTone'> {
  if (pit && pit.penalties > 0) return {
    note: `STOP & GO ${formatSecondsRange(pit.penaltySeconds, null)} s${repairSeconds !== null ? ` · THEN REPAIR ${repairSeconds} s` : ''}`,
    noteTone: 'warn',
  };
  return pit?.serviceSeconds != null ? { note: `STOP ${formatSecondsRange(pit.serviceSeconds, pit.serviceMaxSeconds)} s`, noteTone: 'data' } : {};
}

/** The race primary area for a snapshot: one deterministic choice, from the strategy only. */
export function racePlanView(snapshot: LiveSnapshot): RacePlanView {
  const strategy = snapshot.strategy;
  const resource = strategy?.resource ?? null;
  const race = resource?.race ?? null;
  const pit = strategy?.pit ?? null;
  const tyres = strategy?.tyres ?? null;
  const forecast = strategy?.forecast ?? null;
  const damage = strategy?.damage ?? null;
  const crossover = strategy?.crossover ?? null;
  const deployment = strategy?.deployment ?? null;
  const ratio = strategy?.fuelRatio ?? null;
  const unit = resource?.unit ?? '%';
  const name = resource ? resourceName(resource.kind) : 'VE';
  const ratioSet = ratio !== null && ratio.mfdSetting !== null && ratio.mfdSetting === ratio.recommended;
  const ratioShort = ratio !== null && ratio.recommended !== null && ratio.mfdSetting !== null && ratio.mfdSetting < ratio.recommended;

  /**
   * The car's systems: a hybrid's deployment, else (with a stop to set it at) the fuel ratio, else the no-stop target,
   * else the forecast. Without a stop the ratio cannot change, so it is not shown.
   */
  const carCell = (stop: boolean, fallback: PlanReadout | null = null): PlanReadout | null => {
    if (deployment) return deploymentReadout(deployment);
    if (ratio && stop) return {
      label: 'FUEL RATIO', value: ratio.recommended?.toFixed(2) ?? UNKNOWN,
      note: ratioSet ? undefined : `SET ${ratio.mfdSetting?.toFixed(2) ?? UNKNOWN}`,
      detail: ratio.fuelBiasLaps !== null && ratio.fuelBiasLaps < 0 ? 'FUEL RUNS OUT FIRST' : ratio.source === 'game' ? 'GAME ESTIMATE' : undefined,
      tone: (ratio.fuelBiasLaps !== null && ratio.fuelBiasLaps < 0) || ratioShort ? 'loss' : null,
      detailTone: ratio.fuelBiasLaps !== null && ratio.fuelBiasLaps < 0 ? 'loss' : 'muted',
    };
    const saving = resource?.saving;
    if (stop && race && !race.finishReachable && saving && saving.savePercent > 0) return {
      label: 'NO-STOP TARGET', value: formatPerLap(saving.targetPerLap, unit), unit: `${unit}/lap`, note: `${saving.savePercent}% LESS USE`,
      detail: saving.source === 'game' ? 'GAME ESTIMATE' : undefined,
    };
    if (forecast && forecast.change !== 'none') return {
      label: forecast.change === 'rain' ? `RAIN · ${forecast.chance}%` : 'RAIN ENDS',
      value: forecast.lap !== null ? `~LAP ${forecast.lap}` : UNKNOWN,
      tone: 'wet',
    };
    return fallback;
  };
  const amountNow: PlanReadout = { label: `${name} NOW`, value: formatAmount(resource?.amount, unit), unit };

  /**
   * A stop ahead or under way: the MFD values to set lead their columns from the start of the stint, so they can be
   * set early on any straight; what is left on arrival and the tread stay on the bottom lines.
   */
  const stopView = (mode: RaceMode, action: PlanReadout, now: boolean): RacePlanView => {
    const energy = resource && race ? mfdResourceCell(resource, pit, now) : { label: `${name} · MFD`, value: UNKNOWN };
    // Left on arrival at the stop: below the reserve (red) the stop comes too late for the use per lap.
    const left = race ? (now ? race.atStopNow : race.atPit) : null;
    const reserve = resource?.perLap != null ? resource.reserveLaps * resource.perLap : null;
    // Not yet the car's own measured use: where the figures come from rides on the line, as the stint lead once said.
    const source = resource?.perLapSource === 'game' ? 'GAME EST.' : resource?.perLapSource === 'history' ? 'YOUR RACES' : null;
    const atPit = left != null ? [`AT PIT ~${formatAmount(left, unit)}${unit}`, deployment && ratio ? null : source].filter(Boolean).join(' · ') : null;
    energy.detailTone = left != null && reserve !== null && left < reserve - 0.05 ? 'loss' : 'data';
    // A hybrid's deployment holds the systems column: the ratio, also an MFD value, rides with the energy.
    if (deployment && ratio) {
      const ratioText = `RATIO ${ratio.recommended?.toFixed(2) ?? UNKNOWN}`;
      // Set as advised, the ratio shares the line with what is left at the stop; otherwise the setting to change takes it.
      energy.detail = ratioSet ? [atPit, ratioText].filter(Boolean).join(' · ') : `${ratioText} · SET ${ratio.mfdSetting?.toFixed(2) ?? UNKNOWN}`;
      if (!ratioSet) energy.detailTone = ratioShort ? 'loss' : 'data';
    } else if (atPit) {
      energy.detail = atPit;
    }
    return { mode, action, cells: [energy, tyreMfdCell(pit, tyres, crossover, damage), carCell(true, amountNow)] };
  };
  /** The lead's bottom line around a stop: the repair the MFD holds, else the stops still to make after this one. */
  const repair = pit?.mfd?.repair && !/^N\/A$/i.test(pit.mfd.repair) ? `REPAIR: ${pit.mfd.repair.replace(/^Repair /i, '').toUpperCase()}`
    : damage?.significant && !pit?.mfd?.repair ? 'REPAIR NOT READ' : undefined;
  const moreStops = race && race.stopsAfterNext > 0 ? `+${race.stopsAfterNext} MORE ${plural(race.stopsAfterNext, 'STOP', 'STOPS')}` : undefined;
  const stopDetail: Pick<PlanReadout, 'detail' | 'detailTone'> = repair ? { detail: repair, detailTone: 'warn' } : moreStops ? { detail: moreStops } : {};

  // Which advice leads (`racePlanMode`); the place of every readout stays the same in each.
  const mode = racePlanMode(strategy);
  if (mode === 'pit-now' && damage?.wheel) {
    return stopView('pit-now', {
      label: '', value: 'PIT NOW', tone: 'loss', note: `${damage.wheel.problem === 'flat' ? 'FLAT' : 'WHEEL OFF'} · ${CORNER_NAMES[damage.wheel.corner]}`, noteTone: 'loss',
      detail: stopNote(pit, damage.repairSeconds).note, detailTone: 'data',
    }, true);
  }
  if (mode === 'in-pit' && pit) {
    const penalty = pit.penalties > 0;
    return stopView('in-pit', {
      label: penalty ? 'STOP & GO' : 'PIT STOP · EST.',
      value: formatSecondsRange(penalty ? pit.penaltySeconds : pit.serviceSeconds, penalty ? null : pit.serviceMaxSeconds),
      unit: 's',
      ...(penalty && damage?.repairSeconds != null ? { note: `THEN REPAIR ${damage.repairSeconds} s`, noteTone: 'warn' as const } : {}),
      ...stopDetail,
    }, true);
  }
  if (mode === 'pit' && crossover?.when === 'now') {
    return stopView('pit', { label: 'PIT', value: 'THIS LAP', tone: 'loss', ...stopNote(pit, damage?.repairSeconds ?? null), ...stopDetail }, true);
  }
  if (mode === 'calculating' || !resource || !race) {
    return {
      mode: 'calculating',
      action: { label: '', value: 'CALCULATING', tone: 'muted', note: resource?.perLapSource === null ? `${name} / LAP AFTER ONE LAP` : undefined, noteTone: 'muted' },
      cells: [
        { ...amountNow, note: resource?.lapsInTank != null ? `${resource.lapsInTank.toFixed(1)} LAPS IN TANK` : undefined, noteTone: 'data' },
        tyresCell(tyres),
        carCell(false),
      ],
    };
  }
  if (mode === 'sprint') {
    return {
      mode: 'sprint',
      action: { label: 'ESTIMATED LAP', value: UNKNOWN },
      cells: [
        { label: `${name} AT FINISH`, value: `~${formatAmount(race.atFinish, unit)}`, unit },
        tyresCell(tyres),
        carCell(false),
      ],
    };
  }
  const saving = resource.saving;
  if (mode === 'saving' && saving) {
    return {
      mode: 'saving',
      action: { label: 'SAVE TO FINISH', value: `${Math.max(1, Math.ceil(saving.savePercent))}`, unit: '%',
        note: `OR PIT IN ${race.pitInLaps ?? 0} ${plural(race.pitInLaps ?? 0, 'LAP', 'LAPS')}`, noteTone: 'data' },
      cells: [
        { label: `${name} / LAP TARGET`, value: formatPerLap(saving.targetPerLap, unit), unit, tone: 'warn',
          note: resource.perLap !== null ? `NOW ${formatPerLap(resource.perLap, unit)}${unit}` : undefined, noteTone: 'data',
          detail: `SHORT ${formatAmount(saving.shortfall, unit)}${unit}` },
        tyresCell(tyres),
        carCell(false),
      ],
    };
  }
  // The stint and the countdown are one layout: only the lead counts down to the stop.
  const pitInLaps = race.pitInLaps ?? 0;
  const lead: PlanReadout = pitInLaps === 0
    ? { label: 'PIT', value: 'THIS LAP', tone: 'warn' }
    : { label: 'PIT IN', value: `${pitInLaps}`, unit: plural(pitInLaps, 'LAP', 'LAPS') };
  return stopView(mode === 'pit' ? 'pit' : 'stint', { ...lead, ...stopNote(pit, damage?.repairSeconds ?? null), ...stopDetail }, false);
}

/**
 * The race plan before the green flag, from the garage plan's first stop: the formation lap is the quiet time to set the
 * MFD, and every readout is already where the race keeps it. Null without a planned stop.
 */
export function startPlanView(snapshot: LiveSnapshot): RacePlanView | null {
  const strategy = snapshot.strategy;
  const garage = strategy?.garage;
  if (!strategy?.resource || !garage?.stops || !garage.firstStop) return null;
  return racePlanView({ ...snapshot, strategy: { ...strategy, resource: { ...strategy.resource, race: garage.firstStop, saving: null } } });
}
