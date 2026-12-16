/**
 * The data table grammar (DESIGN.md "Data Tables"): one set of classes every data table of the site takes, so a
 * table reads the same on every page. Dense readouts (the replay analysis panels), setup sheets and the live
 * dashboard's 4K panels are their own forms and keep their own sizes.
 */

/** The table: 12px muted text, left-aligned unless a column says otherwise. */
export const TABLE = 'w-full text-left text-xs text-lmu-muted';

/** The Table Header type: 11px bold uppercase, tracked, muted. */
export const TABLE_HEADER_TEXT = 'uppercase tracking-wider text-[11px] font-bold text-lmu-muted';

/** The head of a table in a panel: a recessed band over a hairline. */
export const TABLE_HEAD = `${TABLE_HEADER_TEXT} bg-lmu-bg/80 border-b border-lmu-border`;

/** A header cell in a scroll box: it sticks to the top on the card's surface (the head band would show the rows through). */
export const STICKY_HEADER_CELL = `${TABLE_HEADER_TEXT} sticky top-0 z-10 bg-lmu-card border-b border-lmu-border`;

/** A header cell's padding; body cells take the same side padding, so labels and values share an edge. */
export const HEADER_CELL = 'px-3 py-3';

/** The body: hairline rules between rows. */
export const TABLE_BODY = 'divide-y divide-lmu-border/60';

export type ColumnAlign = 'left' | 'center' | 'right';

export const TEXT_ALIGN: Record<ColumnAlign, string> = { left: 'text-left', center: 'text-center', right: 'text-right' };
