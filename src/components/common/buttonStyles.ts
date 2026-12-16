/** One focus ring for every control: 2px, offset, in the red text step (DESIGN.md, Focus). */
export const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lmu-accent-text';

/**
 * The ring for a replay chart or map: keyboard focus only. Once a key is pressed Chrome reports
 * :focus-visible after a click as well; replayShortcuts.ts marks clicked surfaces data-pointer-focus.
 */
export const SURFACE_FOCUS_RING = 'focus:outline-none [&:focus-visible:not([data-pointer-focus])]:outline-solid [&:focus-visible:not([data-pointer-focus])]:outline-2 '
  + '[&:focus-visible:not([data-pointer-focus])]:outline-offset-2 [&:focus-visible:not([data-pointer-focus])]:outline-lmu-accent-text';

/**
 * A quiet switch in a card heading (DESIGN.md, Chart switches): mono 10px caps, the pressed one on `lmu-raised`.
 * The chart's choice segments use it; the setup pages have their own, larger switches (`setups/SetupSheetSwitches.tsx`).
 */
export const quietSwitchClass = (pressed: boolean): string =>
  `px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${pressed ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text-soft'} ${FOCUS_RING}`;

/**
 * Primary button (DESIGN.md): red fill, 12px radius, bold uppercase tracked label, 10px x 20px.
 * Disabled reads as a disabled secondary button (card fill, hairline, faint label) rather than fading the red; a running
 * action sets `data-busy="true"` and keeps full strength.
 */
export const PRIMARY_BUTTON =
  `inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-lmu-accent text-lmu-text text-xs font-bold uppercase tracking-wider hover:bg-lmu-accent/90 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:bg-lmu-card disabled:text-lmu-faint disabled:ring-1 disabled:ring-inset disabled:ring-lmu-rule disabled:hover:bg-lmu-card disabled:data-[busy=true]:cursor-default disabled:data-[busy=true]:bg-lmu-accent disabled:data-[busy=true]:text-lmu-text disabled:data-[busy=true]:ring-0 ${FOCUS_RING}`;

/** Secondary button: a neutral 32px `lmu-card` button with a hairline, sentence-case label. */
export const SECONDARY_BUTTON =
  `inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-lmu-card border border-lmu-rule text-lmu-text-soft font-semibold text-xs hover:bg-lmu-card-hover hover:text-lmu-text transition-colors cursor-pointer disabled:cursor-not-allowed disabled:text-lmu-faint disabled:hover:bg-lmu-card disabled:hover:text-lmu-faint ${FOCUS_RING}`;

/** The ring for a focusable table row or list option: the same outline drawn inside it (DESIGN.md, Focus). */
export const ROW_FOCUS_RING = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lmu-accent';

/** An inline text link or text action ("Try again", "Check the results folder"): soft white, underlined in a hairline tone, white on hover. */
export const TEXT_LINK =
  `rounded-sm text-lmu-text-soft underline underline-offset-4 decoration-lmu-rule hover:text-lmu-text hover:decoration-current cursor-pointer ${FOCUS_RING}`;

/** A name that opens its page (a car, a circuit in a row): its own colour, underlined and white on hover only. */
export const NAME_LINK = `rounded-sm hover:text-lmu-text hover:underline underline-offset-4 ${FOCUS_RING}`;
