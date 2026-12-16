import React, { useId, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { SetupMeter } from '../SetupMeter.js';
import type { BuilderCell } from './builderSheet.js';

export interface BuilderStepperProps {
  cell: BuilderCell & { key: string; count: number };
  /** The value's accessible name ("Camber, front"). */
  name: string;
  /** The label's text tier. */
  tone: string;
  /** The start's value in words once the value moved ("Was 3.9 deg"); null otherwise. */
  was: string | null;
  /** Moves the value by positions from what it is when the step lands (two quick clicks are two steps). */
  onStep: (key: string, delta: number) => void;
  /** Puts the value at a position (Home, End). */
  onSet: (key: string, position: number) => void;
}

// 24px hit targets inside the 28px row.
const STEP_BUTTON = `inline-flex size-6 shrink-0 items-center justify-center rounded border border-lmu-rule text-lmu-text-soft transition-colors cursor-pointer hover:border-lmu-muted hover:text-lmu-text disabled:cursor-not-allowed disabled:border-lmu-border disabled:text-lmu-faint/60 disabled:hover:border-lmu-border disabled:hover:text-lmu-faint/60`;

/** The keys of a focused value: arrows one position, Page Up and Down a tenth of the range, Home and End its ends. */
function keyMove(key: string, count: number): { delta: number } | { position: number } | null {
  const page = Math.max(1, Math.round(count / 10));
  switch (key) {
    case 'ArrowUp': case 'ArrowRight': return { delta: 1 };
    case 'ArrowDown': case 'ArrowLeft': return { delta: -1 };
    case 'PageUp': return { delta: page };
    case 'PageDown': return { delta: -page };
    case 'Home': return { position: 0 };
    case 'End': return { position: count - 1 };
    default: return null;
  }
}

/**
 * One editable value: the value itself one keyboard stop as a spin button (arrow keys, Page Up and Down, Home and End),
 * with its meter (the start a faint tick) and the label it reads now, then < and > side by side after it (mouse, out of
 * the tab order) at the column's right edge, so the pointer stays in one place to go down and up, as the game's garage does,
 * and the buttons of every row of a column line up; a click on one keeps the keyboard on the value. The hover of the value and of the
 * buttons is its place in the range ("Front: position 24 of 30; start 3.9 deg (position 16)"); the start's value, once moved
 * from, is also the value's accessible description.
 */
export const BuilderStepper: React.FC<BuilderStepperProps> = ({ cell, name, tone, was, onStep, onSet }) => {
  const wasId = useId();
  const value = useRef<HTMLSpanElement>(null);
  // A click on < or > leaves the keyboard on the value, so the arrow keys carry on from the mouse.
  const step = (delta: number) => { onStep(cell.key, delta); value.current?.focus(); };
  return (
    <span className="flex w-full items-center justify-between gap-3 whitespace-nowrap" data-testid="builder-stepper">
      <span ref={value} role="spinbutton" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={cell.count - 1} aria-valuenow={cell.position}
        aria-valuetext={cell.label} aria-describedby={was ? wasId : undefined} title={cell.title} data-testid="builder-value"
        onKeyDown={event => {
          const move = keyMove(event.key, cell.count);
          if (move === null) return;
          event.preventDefault();
          if ('delta' in move) onStep(cell.key, move.delta);
          else onSet(cell.key, move.position);
        }}
        className={`inline-flex items-center rounded px-0.5 cursor-default ${FOCUS_RING}`}>
        <SetupMeter meter={cell.meter} />
        <span className={`font-mono tabular-nums ${tone}`}>{cell.label}</span>
      </span>
      {was && <span id={wasId} className="sr-only">{was}</span>}
      <span className="inline-flex items-center gap-0.5">
        <button type="button" tabIndex={-1} aria-label={`Lower ${name}`} title={cell.title} disabled={cell.position <= 0} onMouseDown={event => event.preventDefault()} onClick={() => step(-1)}
          className={STEP_BUTTON} data-testid="builder-step-down"><ChevronLeft className="size-3.5" aria-hidden="true" /></button>
        <button type="button" tabIndex={-1} aria-label={`Raise ${name}`} title={cell.title} disabled={cell.position >= cell.count - 1} onMouseDown={event => event.preventDefault()} onClick={() => step(1)}
          className={STEP_BUTTON} data-testid="builder-step-up"><ChevronRight className="size-3.5" aria-hidden="true" /></button>
      </span>
    </span>
  );
};
