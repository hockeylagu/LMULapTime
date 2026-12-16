/**
 * Every signed difference the app prints (DESIGN.md, Signed differences): `+0.426` over, `−0.184` (the real minus
 * sign) under, `±0.000` for a value that reads zero at the digits shown. The tone follows the printed value, so a
 * difference that reads zero is never coloured.
 */

export type SignedTone = 'gain' | 'loss' | 'even';

/** The value as it reads at `digits` decimals: -0.0004 at 3 digits is 0. */
const shown = (value: number, digits: number): number => {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
};

/** `value` at `digits` decimals with its sign, then `unit` (`'s'`, `' s'`, `'m'`) when given. */
export function formatSigned(value: number, digits: number, unit = ''): string {
  const rounded = shown(value, digits);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '±';
  return `${sign}${Math.abs(rounded).toFixed(digits)}${unit}`;
}

/**
 * Whether the difference, as printed at `digits` decimals, is a gain: below zero for a time, a gap or a distance
 * lost (`lowerIsBetter`, the default), above zero for a speed.
 */
export function signedTone(value: number, digits: number, lowerIsBetter = true): SignedTone {
  const rounded = shown(value, digits);
  if (rounded === 0) return 'even';
  return (rounded < 0) === lowerIsBetter ? 'gain' : 'loss';
}

/** The text colour of each tone. */
export const SIGNED_TONE_TEXT: Record<SignedTone, string> = {
  gain: 'text-lmu-gain',
  loss: 'text-lmu-loss',
  even: 'text-lmu-text-soft',
};
