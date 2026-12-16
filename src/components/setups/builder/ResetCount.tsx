import React from 'react';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import type { BuilderRow } from './builderSheet.js';

export interface ResetCountProps {
  row: BuilderRow;
  /** What it reads: the signed count ("+1", "−3") or "changed". */
  text: string;
  /** The start in words ("Was 3.9 deg"). */
  was: string;
  /** The count's colour by its direction (`stepsTone`). */
  tone: string;
  /** Mono figures, for a count. */
  mono?: boolean;
  onReset: (row: BuilderRow) => void;
}

/**
 * A changed row's reset, which reads as its change: a button with no chrome of its own (the count's text, its direction's
 * colour), the start and "Click to go back" its hover and accessible name. A click, Enter or
 * Space puts the row back to the start.
 */
export const ResetCount: React.FC<ResetCountProps> = ({ row, text, was, tone, mono = false, onReset }) => {
  const name = `${was}. Click to go back`;
  return (
    <button type="button" onClick={() => onReset(row)} title={name} aria-label={name} data-testid="builder-steps"
      className={`whitespace-nowrap rounded px-0.5 ${mono ? 'font-mono tabular-nums' : ''} ${tone} cursor-pointer transition-colors hover:bg-lmu-raised hover:text-lmu-text ${FOCUS_RING}`}>
      {text}
    </button>
  );
};
