import type { SetupSetting } from '../../shared/packageContract/index.js';
import type { SetupLabelSource } from '../../shared/types/cars/setupDefinition.js';
import { tidySetupLabel } from '../../shared/domain/setups/setupView.js';

/**
 * A label a stored driven setup of the car showed for a setting at a position, how many positions the setting had
 * in that recording (its last position less its first, plus one) and the game's caption for the setting there.
 */
export interface StoredLabel { position: number; label: string; count: number; caption?: string | null; }

/** Writes a position's value (`first + step * position`) as the stored labels of the setting do. */
type ValueWriter = (value: number) => string;

/** Scales tried, in order, from the definition's units (metres, fractions, newtons per metre) to the label's. */
const SCALES = [1, 100, 1000, 10, 0.1, 0.01, 0.001] as const;

/**
 * A number written with fixed decimals as C's printf writes a double, which is how the stored labels read: the value
 * as computed (`first + step * n`, float error included), a half that the double holds exactly to the even digit
 * (48.25 reads "48.2", 48.75 "48.8", while 45.85, held a hair above, reads "45.9": the stored brake balances), and a
 * value a hair under zero keeps its sign ("-0.00 deg" toe).
 */
function fixed(value: number, decimals: number): string {
  const scaled = value * 10 ** decimals;
  const floor = Math.floor(scaled);
  const whole = scaled - floor === 0.5 ? (floor % 2 === 0 ? floor : floor + 1) : Math.round(scaled);
  const text = (Math.abs(whole) / 10 ** decimals).toFixed(decimals);
  return whole < 0 || (whole === 0 && value < 0) ? `-${text}` : text;
}

const NUMBER = /^(.*?)(-?\d+)(?:\.(\d+))?(.*)$/;
const SPLIT = /^(\d+)(?:\.(\d+))?:(\d+)(?:\.(\d+))?$/;

/** The ways a label could write a value: a number with its decimals, scale, text before and after; or a front:rear split of a fraction. */
function writers(label: string): ValueWriter[] {
  const split = SPLIT.exec(label);
  if (split) {
    const decimals = (split[2] ?? '').length;
    // The game writes the rear share and gives the front the rest of 100 ("51.8:48.2" for a rear 0.4825).
    const rest = (share: string) => (100 - Number(share)).toFixed(decimals);
    return [
      value => { const rear = fixed(value * 100, decimals); return `${rest(rear)}:${rear}`; },
      value => { const front = fixed(value * 100, decimals); return `${front}:${rest(front)}`; },
    ];
  }
  const number = NUMBER.exec(label);
  if (!number) return [];
  const [, prefix, , fraction = '', suffix] = number;
  return SCALES.map(scale => (value: number) => `${prefix}${fixed(value * scale, fraction.length)}${suffix}`);
}

/**
 * How the car's stored labels write a setting's value, learned from them and checked on every one: null unless the
 * setting has a first value and a step and the stored labels cover at least two positions (one point does not check
 * the step), and one way of writing the value gives every stored label exactly.
 */
export function storedLabelWriter(setting: Pick<SetupSetting, 'first' | 'step'>,
  stored: readonly Pick<StoredLabel, 'position' | 'label'>[]): ((position: number) => string) | null {
  const { first, step } = setting;
  if (first === null || step === null || new Set(stored.map(pair => pair.position)).size < 2) return null;
  const value = (position: number) => first + step * position;
  const writer = writers(stored[0].label).find(write => stored.every(pair => write(value(pair.position)) === pair.label));
  return writer ? position => writer(value(position)) : null;
}

/** One trailing bracketed part of a label (" (3.8 laps)"). */
const TRAILING_BRACKET = /\s\([^()]*\)$/;

/**
 * How the car's stored labels write a setting's value (`storedLabelWriter`); when no writer gives them exactly, one
 * that gives every stored label without its trailing bracketed part: a part that reads otherwise from one recording to
 * the next at the same position (fuel's laps, from the recording's track) is left out, the value alone written.
 */
export function positionWriter(setting: Pick<SetupSetting, 'first' | 'step'>,
  stored: readonly Pick<StoredLabel, 'position' | 'label'>[]): ((position: number) => string) | null {
  return storedLabelWriter(setting, stored)
    ?? storedLabelWriter(setting, stored.map(pair => ({ position: pair.position, label: pair.label.replace(TRAILING_BRACKET, '') })));
}

/**
 * Each position's text and where it comes from: the package's own label (trimmed, as stored labels are); else the
 * value written as the car's stored labels write it (`positionWriter`); else the label a stored setup showed at
 * that position; else the bare place, "7 of 12". Never a guess. Each tidied as a view's labels are (`tidySetupLabel`). Only recordings with the definition's number of
 * positions count: a setting whose range changed with a game update labels its positions otherwise (a brake pressure
 * of 21 positions read "78 kgf (98%)" where the 26 of today read "78 kgf (87%)"), so the others are left out.
 */
export function positionLabels(setting: SetupSetting, count: number, recorded: readonly StoredLabel[]): { labels: string[]; sources: SetupLabelSource[] } {
  const stored = recorded.filter(pair => pair.count === count);
  const packaged = new Map<number, string>();
  for (const label of setting.labels) {
    const text = label.text?.trim();
    if (text) packaged.set(label.position, text);
  }
  const seen = new Map<number, string>();
  for (const pair of stored) if (!seen.has(pair.position)) seen.set(pair.position, pair.label);
  const derive = positionWriter(setting, stored);
  const labels: string[] = [], sources: SetupLabelSource[] = [];
  for (let position = 0; position < count; position++) {
    const own = packaged.get(position), learned = seen.get(position);
    if (own !== undefined) { labels.push(own); sources.push('package'); }
    else if (derive) { labels.push(derive(position)); sources.push('derived'); }
    else if (learned !== undefined) { labels.push(learned); sources.push('seen'); }
    else { labels.push(`${position + 1} of ${count}`); sources.push('position'); }
  }
  return { labels: labels.map(tidySetupLabel), sources };
}
