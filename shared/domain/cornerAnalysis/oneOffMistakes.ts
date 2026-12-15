import { median } from '../pitStops.js';
import type { OneOffCause, OneOffIncident, OneOffLap, OneOffMistake } from '../../types/corners/cornerAnalysis.js';

/** A stretch of track losing at least this (s) against the driver's usual there is a one-off when the game logged why. */
export const ONE_OFF_MIN_SEC = 2;
/** A stretch losing at least this (s) is a one-off whatever the game logged. */
export const ONE_OFF_SURE_SEC = 3;
/** Neighbouring stretches each losing at least this (s) are one loss: a hit that costs time through two turns. */
export const ONE_OFF_JOIN_SEC = 1;
/**
 * A lap whose middle stretch (the median) loses this much (s) was slow everywhere: a caution, a cool-down lap, damage
 * from an earlier lap. It has no one-off.
 */
export const SLOW_LAP_STRETCH_SEC = 0.5;
/** A wall hit at least this hard (N) explains a loss; a scrape does not. */
export const WALL_IMPACT_N = 300;
/** Contact with a car at least this hard (N) explains a loss; a touch does not. */
export const CAR_CONTACT_N = 150;
/**
 * An incident logged this long (s) before a stretch belongs to it: a hit at the end of a turn costs its time on the way
 * out (Daytona, lap 18: contact 1 s before T12, the loss out of it).
 */
const INCIDENT_BEFORE_SEC = 2;
/** An incident logged this long (s) after a stretch belongs to it: the game logs a review a moment after the off. */
const INCIDENT_AFTER_SEC = 1;
/** A usual needs at least this many counted laps in the lap's conditions. */
const MIN_USUAL_LAPS = 3;

const CAUSE_ORDER: readonly OneOffCause[] = ['wall', 'contact', 'offTrack'];

interface Turn { id: number; label: string }
interface Point { index: number; lapSec: number; usualSec: number }
interface Stretch { turnIds: number[]; lossSec: number; fromSec: number; toSec: number }

const isRacing = (lap: OneOffLap) => lap.lapNumber > 1 && !lap.isPitStop && !lap.isOutLap && lap.lapSec > 0;

/** The usual lap of a condition: its time, and when it enters each turn (s from the lap's start). */
function usualOf(laps: readonly OneOffLap[], turns: readonly Turn[]) {
  if (laps.length < MIN_USUAL_LAPS) return null;
  const entries = turns.map(turn => median(laps.flatMap(lap => lap.turnEntries.filter(entry => entry.turnId === turn.id).map(entry => entry.sec - lap.startSec))));
  const lapSec = median(laps.map(lap => lap.lapSec));
  return lapSec === null ? null : { lapSec, entries };
}

/** The lap cut at each turn it entered, against the usual: the time each stretch between two cuts lost. */
function stretchesOf(lap: OneOffLap, usual: NonNullable<ReturnType<typeof usualOf>>, turns: readonly Turn[]): Stretch[] {
  const points: Point[] = [{ index: -1, lapSec: 0, usualSec: 0 }];
  turns.forEach((turn, index) => {
    const usualSec = usual.entries[index];
    const entry = lap.turnEntries.find(item => item.turnId === turn.id);
    const lapSec = entry ? entry.sec - lap.startSec : null;
    // A turn left out of the lap (a spin breaks the pass) leaves its stretch to the turns either side.
    if (usualSec === null || lapSec === null || lapSec < 0 || lapSec > lap.lapSec) return;
    if (lapSec <= points[points.length - 1].lapSec) return;
    points.push({ index, lapSec, usualSec });
  });
  points.push({ index: turns.length, lapSec: lap.lapSec, usualSec: usual.lapSec });
  return points.slice(1).map((to, i) => {
    const from = points[i];
    const first = Math.max(0, from.index);
    // A stretch covers the turns from the one it starts at to the one before the next cut; one ending at a turn
    // before any other (the line to T1) goes by that turn.
    const covered = turns.slice(first, Math.max(first + 1, Math.min(to.index, turns.length))).map(turn => turn.id);
    return {
      turnIds: covered,
      lossSec: (to.lapSec - from.lapSec) - (to.usualSec - from.usualSec),
      fromSec: lap.startSec + from.lapSec,
      toSec: lap.startSec + to.lapSec,
    };
  });
}

/** Neighbouring stretches that each lost ONE_OFF_JOIN_SEC or more, as one; the others as they are. */
function joined(stretches: readonly Stretch[]): Stretch[] {
  const runs: Stretch[] = [];
  let previousJoins = false;
  for (const stretch of stretches) {
    const joins = stretch.lossSec >= ONE_OFF_JOIN_SEC;
    const last = runs[runs.length - 1];
    if (joins && previousJoins && last) {
      runs[runs.length - 1] = { turnIds: [...last.turnIds, ...stretch.turnIds], lossSec: last.lossSec + stretch.lossSec, fromSec: last.fromSec, toSec: stretch.toSec };
    } else {
      runs.push({ ...stretch });
    }
    previousJoins = joins;
  }
  return runs;
}

const explains = (incident: OneOffIncident) =>
  incident.type === 'offTrack'
  || (incident.type === 'wall' && (incident.forceN ?? 0) >= WALL_IMPACT_N)
  || (incident.type === 'contact' && (incident.forceN ?? 0) >= CAR_CONTACT_N);

/** The worst incident the game logged in the stretch: a wall hit, then contact, then an off. */
function incidentIn(stretch: Stretch, incidents: readonly OneOffIncident[]): OneOffIncident | null {
  const inside = incidents.filter(incident => explains(incident)
    && incident.sec >= stretch.fromSec - INCIDENT_BEFORE_SEC && incident.sec <= stretch.toSec + INCIDENT_AFTER_SEC);
  return inside.toSorted((a, b) => CAUSE_ORDER.indexOf(a.type) - CAUSE_ORDER.indexOf(b.type) || (b.forceN ?? 0) - (a.forceN ?? 0))[0] ?? null;
}

const labelOf = (turnIds: readonly number[], turns: readonly Turn[]) => {
  const labels = turnIds.map(id => turns.find(turn => turn.id === id)?.label ?? `turn ${id + 1}`);
  const first = labels.at(0) ?? '';
  const last = labels.at(-1) ?? first;
  return first === last ? first : `${first}–${last}`;
};

/**
 * The big one-off losses of a session: a spin, an off, a hit. Every racing lap after the first counts, the laps left
 * out of the pace for contact or as off pace included: those are where one-offs happen. Each lap is cut at the turns
 * it entered and each stretch between two cuts is timed against the driver's usual (the median of the counted laps in
 * the same conditions). A stretch losing ONE_OFF_SURE_SEC or more is a one-off; one losing ONE_OFF_MIN_SEC or more is
 * when the game logged a wall hit, contact or an off there. Neighbouring stretches losing ONE_OFF_JOIN_SEC or more are
 * one loss; a lap whose median stretch loses SLOW_LAP_STRETCH_SEC was slow everywhere and has none.
 *
 * Checked on 155 races (2026-12-15): at 2 s, 82% of the losses had a wall hit, contact or an off logged; most of those
 * without were 2–3 s, hence the logged cause asked for below 3 s. A spin breaks the turn's pass, so a stretch with a
 * turn left out runs to the next measured turn (Daytona, laps 3 and 13 at T1).
 */
export function oneOffMistakes(laps: readonly OneOffLap[], incidents: readonly OneOffIncident[], turns: readonly Turn[]): OneOffMistake[] {
  const racing = laps.filter(isRacing);
  const usuals = new Map((['dry', 'wet'] as const).map(group =>
    [group, usualOf(racing.filter(lap => lap.conditionGroup === group && lap.nonRepresentativeReason === null), turns)]));
  return racing.flatMap(lap => {
    const usual = usuals.get(lap.conditionGroup);
    if (!usual) return [];
    const stretches = stretchesOf(lap, usual, turns);
    if ((median(stretches.map(stretch => stretch.lossSec)) ?? 0) >= SLOW_LAP_STRETCH_SEC) return [];
    return joined(stretches).flatMap((run): OneOffMistake[] => {
      if (run.lossSec < ONE_OFF_MIN_SEC) return [];
      const incident = incidentIn(run, incidents);
      if (run.lossSec < ONE_OFF_SURE_SEC && !incident) return [];
      return [{
        lapNumber: lap.lapNumber, lapOrdinal: lap.lapOrdinal, turnIds: run.turnIds, turnLabel: labelOf(run.turnIds, turns),
        lossSec: run.lossSec, cause: incident?.type ?? null, otherDriver: incident?.type === 'contact' ? incident.otherDriver : null,
      }];
    });
  }).sort((a, b) => b.lossSec - a.lossSec);
}
