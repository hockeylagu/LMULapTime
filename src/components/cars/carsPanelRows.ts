/** The small tables of the Cars page's right-hand cards share one row system: a header line, then 28px rows with hairlines. */

/** A column-header line over the rows, exactly 24px with its text near the bottom (no line between it and the first row). */
export const PANEL_HEADER = 'h-6 pb-1.5 text-[10px] leading-[18px] font-bold uppercase tracking-wider text-lmu-muted';

/** The rows of one table: hairlines between them. */
export const PANEL_ROWS = 'divide-y divide-lmu-border/60';

/** One data row, content centred vertically: 28px with its hairline inside (border-box), so rows sit on a 28px pitch. */
export const PANEL_ROW = 'h-7 items-center';

/**
 * The body of a card: the header line plus six rows (24 + 6 x 28 = 192px, six being the number of classes), as a
 * minimum, so a class with few circuits keeps the card as tall as the all-classes view.
 */
export const PANEL_BODY = 'min-h-48';
