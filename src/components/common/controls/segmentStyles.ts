import { FOCUS_RING } from '../buttonStyles.js';

/**
 * Segmented controls (DESIGN.md, Segmented controls): one `lmu-bg` well with a hairline and 12px radius, 36px in a
 * filter row and 32px in a card heading, holding 24px segments 6px apart.
 */
export type SegmentWellSize = 'row' | 'card';

export const segmentWellClass = (size: SegmentWellSize = 'row'): string =>
  `inline-flex items-center gap-1.5 px-1.5 bg-lmu-bg rounded-xl border border-lmu-border shrink-0 box-border ${size === 'row' ? 'h-9' : 'h-8'}`;

/** A view switch's segment: sentence case, the pressed one neutral on `lmu-raised`. It changes the view, never narrows. */
export const viewSegmentClass = (pressed: boolean): string =>
  `h-6 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-[5px] text-xs font-semibold whitespace-nowrap transition-colors ${
    pressed ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text cursor-pointer disabled:text-lmu-faint disabled:hover:text-lmu-faint disabled:cursor-not-allowed'
  } ${FOCUS_RING}`;

/** A filter chip: mono bold caps in its own hairline. Its colour comes from the state classes below. */
export const FILTER_CHIP =
  `h-6 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-[5px] border font-mono text-xs font-bold uppercase tracking-wider leading-none whitespace-nowrap select-none cursor-pointer transition-colors box-border ${FOCUS_RING}`;

/** A chip that is not chosen. */
export const CHIP_IDLE = 'border-lmu-border text-lmu-faint hover:text-lmu-text hover:border-lmu-rule';
/** "All", or a choice that shows rather than narrows: chosen, but neutral. */
export const SEGMENT_RESTING = 'bg-lmu-raised text-lmu-text border-lmu-rule';
/** A choice that narrows the list shows in red, unless it has a hue of its own (session types, car classes). */
export const SEGMENT_NARROWED = 'bg-lmu-accent text-lmu-text border-lmu-accent';
