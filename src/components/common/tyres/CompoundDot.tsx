import React from 'react';
import type { SetupWheel } from '../../../../shared/types/cars/carSetup.js';

/** Each compound's ring and letter colour, by the compound's first letter. */
const COMPOUND_STYLES: Record<string, string | undefined> = {
  S: 'border-lmu-muted text-lmu-text-soft',
  M: 'border-lmu-warn text-lmu-warn',
  H: 'border-lmu-loss-strong text-lmu-loss',
  W: 'border-lmu-info text-lmu-info',
};

/** The ring an unknown compound takes in the setup square: the faint role around a "?". */
const UNKNOWN_STYLE = 'border-lmu-faint text-lmu-faint';

// 10px mono glyphs (6x6px in Consolas) match the 18x18px inner ring parity so letters centre cleanly; text-box trims
// Consolas's tall ascent/descent padding to cap height.
const RING = 'inline-flex items-center justify-center w-5 h-5 rounded-full border text-[10px] font-medium font-mono leading-none [text-box:trim-both_cap_alphabetic]';

const letterOf = (compound: string): string => compound.trim().charAt(0).toUpperCase();

/** The indicator knows the compound (soft, medium, hard or wet, by its first letter). */
export const isKnownCompound = (compound: string): boolean => COMPOUND_STYLES[letterOf(compound)] !== undefined;

export interface CompoundDotProps {
  /** The compound's name ("Medium", "Soft"); the ring shows its first letter. */
  compound: string;
  /** The hover; the compound when absent. */
  title?: string;
  /** What screen readers hear ("Front left: 98% Medium"); without it the indicator is plain text, its letter. */
  label?: string;
}

/**
 * The app's tyre indicator, as the lap table shows a lap's compound: a 20px ring in the compound's colour around its
 * letter, the compound on hover. Nothing for a compound it does not know (`isKnownCompound`).
 */
export const CompoundDot: React.FC<CompoundDotProps> = ({ compound, title, label }) => {
  const letter = letterOf(compound);
  const style = COMPOUND_STYLES[letter];
  if (!style) return null;
  return (
    <span className={`${RING} ${style}`} title={title ?? compound} role={label ? 'img' : undefined} aria-label={label}>
      {letter}
    </span>
  );
};

/** A tyre label's compound: its last word ("98% Medium" is a used Medium). */
const compoundOfLabel = (label: string): string => label.trim().split(/\s+/).pop() ?? '';

const WHEEL_NAMES: Record<SetupWheel, string> = { FL: 'Front left', FR: 'Front right', RL: 'Rear left', RR: 'Rear right' };
const SQUARE: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

/** A wheel's indicator text: its wheel and whole label ("Front left: 98% Medium"). */
export const wheelCompoundText = (wheel: SetupWheel, label: string | undefined): string => `${WHEEL_NAMES[wheel]}: ${label ?? 'not on this setup'}`;

/** One wheel's indicator of the square: its compound's ring, or a faint ring around "?" (`CompoundSquare`). */
export const WheelCompound: React.FC<{ wheel: SetupWheel; label: string | undefined }> = ({ wheel, label }) => {
  const text = wheelCompoundText(wheel, label);
  const compound = label ? compoundOfLabel(label) : '';
  return isKnownCompound(compound)
    ? <CompoundDot compound={compound} title={text} label={text} />
    : <span className={`${RING} ${UNKNOWN_STYLE}`} title={text} role="img" aria-label={text}>?</span>;
};

/**
 * The four wheels' compounds as a 2x2 square of the tyre indicator, 2px apart, as seen from above: front left and
 * front right on top, rear left and rear right under them. Each indicator's hover and screen-reader text is its wheel
 * and whole label ("Front left: 98% Medium"). A compound the indicator does not know, or a wheel the setup lacks, is
 * a faint ring around "?".
 */
export const CompoundSquare: React.FC<{ wheels: Partial<Record<SetupWheel, string>> }> = ({ wheels }) => (
  <span role="group" aria-label="Tyre compounds" className="inline-grid grid-cols-2 gap-0.5" data-testid="compound-square">
    {SQUARE.map(wheel => <WheelCompound key={wheel} wheel={wheel} label={wheels[wheel]} />)}
  </span>
);
