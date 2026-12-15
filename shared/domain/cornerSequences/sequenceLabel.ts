import type { PlacedTurn } from '../circuitTurns/placeTurns.js';
import { familiarName } from '../circuitTurns/familiarNames.js';
import { describeTurn } from '../circuitTurns/turnLabel.js';

/** A turn's label; a bend no source names goes by its distance from the start line, as the Consistency panel shows it. */
export const turnName = (turn: PlacedTurn): string => describeTurn(turn).label || `km ${(turn.apexM / 1000).toFixed(1)}`;

/** A sequence's label from its turns (exit turns left out by the caller): "T5", or "T5–T6" from its first to last. */
export function sequenceLabel(turns: readonly PlacedTurn[], ids: readonly number[]): string {
  const named = ids.flatMap(id => turns.find(turn => turn.id === id) ?? []);
  if (named.length === 0) return '';
  const first = turnName(named[0]);
  const last = turnName(named[named.length - 1]);
  return first === last ? first : `${first}–${last}`;
}

/** The familiar names of the numbered turns, each once; a turn of no number is already labelled by its name. */
export function numberedTurnNames(layoutKey: string, turns: readonly PlacedTurn[], ids: readonly number[]): string[] {
  return [...new Set(ids.flatMap(id => {
    const turn = turns.find(candidate => candidate.id === id);
    const name = turn?.number === undefined ? undefined : familiarName(layoutKey, turn);
    return name ? [name] : [];
  }))];
}

/**
 * A sequence's turns for its title: the familiar names before the range, "Lesmo 1, Lesmo 2 (T6–T7)"; the range alone
 * where none is named, the labels already are the names (Le Mans), or the names were given before (`except`). Named
 * turns of no number among numbered ones stand on their own, in lap order: "Inner Loop, Carousel (T5)", never a range
 * from a name to a number ("Carousel (Inner Loop–T5)").
 */
export function sequenceTurnsText(layoutKey: string, turns: readonly PlacedTurn[], ids: readonly number[], except: readonly string[] = []): string {
  const placed = ids.flatMap(id => turns.find(turn => turn.id === id) ?? []);
  const mixed = placed.some(turn => turn.number !== undefined) && placed.some(turn => turn.number === undefined && turn.name);
  if (!mixed) return namedRange(layoutKey, turns, ids, except);
  // Runs of numbered turns, each with its names and range, between the named turns of no number.
  const parts: (PlacedTurn | number[])[] = [];
  for (const turn of placed) {
    const last = parts.at(-1);
    if (turn.number === undefined && turn.name) parts.push(turn);
    else if (Array.isArray(last)) last.push(turn.id);
    else parts.push([turn.id]);
  }
  return parts.map(part => (Array.isArray(part) ? namedRange(layoutKey, turns, part, except) : turnName(part))).join(', ');
}

// A bend of neither number nor name ("km 1.1") never ends a range of numbered turns: "Chapel (T14)", not "(km 1.1–T14)".
function namedRange(layoutKey: string, turns: readonly PlacedTurn[], ids: readonly number[], except: readonly string[]): string {
  const numbered = ids.filter(id => turns.find(turn => turn.id === id)?.number !== undefined);
  const range = sequenceLabel(turns, numbered.length ? numbered : ids);
  const names = numberedTurnNames(layoutKey, turns, ids).filter(name => !except.includes(name));
  return names.length ? `${names.join(', ')} (${range})` : range;
}
