---
name: LMU Lap Time Analyzer
description: Post-session telemetry debrief for Le Mans Ultimate, read like a pit wall timing screen.
colors:
  lmu-bg: "#0B0E14"
  lmu-deep: "#060910"
  lmu-dark: "#080A0F"
  lmu-surface: "#080C14"
  lmu-strip: "#0A0E17"
  lmu-badge: "#070C18"
  lmu-card: "#151A23"
  lmu-card-hover: "#1A202C"
  lmu-raised: "oklch(27.9% 0.041 260.031)"
  lmu-border: "#232A36"
  lmu-rule: "oklch(37.2% 0.044 257.287)"
  lmu-rule-strong: "oklch(44.6% 0.043 257.281)"
  lmu-text: "#F8F9FA"
  lmu-text-soft: "oklch(86.9% 0.022 252.894)"
  lmu-muted: "#8D99AE"
  lmu-faint: "#7F8BA1"
  lmu-accent: "#DC3441"
  lmu-accent-text: "#FF4D55"
  lmu-accent-soft: "oklch(80.8% 0.114 19.571)"
  lmu-accent-deep: "oklch(25.8% 0.092 26.042)"
  lmu-gold: "#FFB703"
  lmu-blue: "#219EBC"
  lmu-cyan: "#8ECAE6"
  lmu-green: "#2A9D8F"
  lmu-personal-best: "#FFB703"
  lmu-session-best: "#75B9F5"
  lmu-gain: "oklch(76.5% 0.177 163.223)"
  lmu-loss: "oklch(71.2% 0.194 13.428)"
  lmu-warn: "oklch(82.8% 0.189 84.429)"
  lmu-info: "oklch(74.6% 0.16 232.661)"
  lmu-aqua: "oklch(78.9% 0.154 211.53)"
  lmu-azure: "oklch(70.7% 0.165 254.624)"
  lmu-indigo: "oklch(67.3% 0.182 276.935)"
  lmu-violet: "oklch(70.2% 0.183 293.541)"
  lmu-purple: "oklch(71.4% 0.203 305.504)"
  lmu-orange: "oklch(75% 0.183 55.934)"
  lmu-teal: "oklch(77.7% 0.152 181.912)"
typography:
  brand:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 800
    letterSpacing: "0.025em"
  headline:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 800
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 700
  body:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "10px"
    fontWeight: 700
    letterSpacing: "0.05em"
  table-header:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    letterSpacing: "0.05em"
  field-label:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.05em"
  readout-small:
    fontFamily: "Consolas, monospace"
    fontSize: "11px"
    fontWeight: 700
  readout:
    fontFamily: "Consolas, monospace"
    fontSize: "12px"
    fontWeight: 700
  readout-large:
    fontFamily: "Consolas, monospace"
    fontSize: "18px"
    fontWeight: 800
rounded:
  sm: "4px"
  segment: "5px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  hair: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  2xl: "24px"
components:
  nav-tab:
    textColor: "{colors.lmu-muted}"
    typography: "{typography.title}"
    rounded: "{rounded.lg}"
    padding: "6px 14px"
  nav-tab-active:
    backgroundColor: "{colors.lmu-accent}"
    textColor: "{colors.lmu-text}"
    rounded: "{rounded.lg}"
    padding: "6px 14px"
  button-primary:
    backgroundColor: "{colors.lmu-accent}"
    textColor: "{colors.lmu-text}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    padding: "10px 20px"
  button-primary-disabled:
    backgroundColor: "{colors.lmu-card}"
    textColor: "{colors.lmu-faint}"
    rounded: "{rounded.xl}"
    padding: "10px 20px"
  button-secondary:
    backgroundColor: "{colors.lmu-card}"
    textColor: "{colors.lmu-text-soft}"
    rounded: "{rounded.lg}"
    height: "32px"
    padding: "0 12px"
  button-icon:
    backgroundColor: "{colors.lmu-bg}"
    textColor: "{colors.lmu-muted}"
    rounded: "{rounded.lg}"
    padding: "6px"
  segment-group:
    backgroundColor: "{colors.lmu-bg}"
    rounded: "{rounded.xl}"
    height: "36px"
    padding: "0 6px"
  segment-selected:
    backgroundColor: "{colors.lmu-accent}"
    textColor: "{colors.lmu-text}"
    rounded: "{rounded.segment}"
    height: "24px"
    padding: "0 14px"
  segment-resting:
    backgroundColor: "{colors.lmu-raised}"
    textColor: "{colors.lmu-text}"
    rounded: "{rounded.segment}"
    height: "24px"
    padding: "0 14px"
  panel:
    backgroundColor: "{colors.lmu-card}"
    rounded: "{rounded.2xl}"
    padding: "24px"
  panel-compact:
    backgroundColor: "{colors.lmu-card}"
    rounded: "{rounded.xl}"
    padding: "16px"
  input:
    backgroundColor: "{colors.lmu-bg}"
    textColor: "{colors.lmu-text}"
    rounded: "{rounded.xl}"
    padding: "10px 16px"
  status-pill:
    rounded: "{rounded.sm}"
    typography: "{typography.label}"
    padding: "2px 8px"
  toc-item:
    textColor: "{colors.lmu-muted}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  toc-item-active:
    backgroundColor: "{colors.lmu-card}"
    textColor: "{colors.lmu-text}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  progress-track:
    backgroundColor: "{colors.lmu-border}"
    rounded: "{rounded.full}"
    height: "8px"
---

# Design System: LMU Lap Time Analyzer

## Overview

**Creative North Star: "The Engineer's Pit Wall"**

The interface is the timing screen a race engineer reads after the run. It is dense, precise and quiet. Numbers carry the page, and color only speaks when something changed: a gain, a loss, a warning, the selected thing. The driver sits down after a session to find out where the time went, so every panel answers a question with a figure, and the traces stay one step away for anyone who wants to check the working.

The surface is near-black blue (`lmu-bg`), and content panels are raised by tone rather than by light. A single racing red marks the brand, the active tab and the current selection. Gold, emerald, amber, rose and sky are signal colors with fixed meanings (sectors, gain, warning, loss, data). Type is small and heavily weighted, with uppercase tracked labels over bold monospaced readouts, the way a timing monitor stacks a caption over a value.

Depth is flat and tonal: solid panels on a solid page, with no glass, glow or gradient anywhere in the content. Nothing moves unless the user acts, work is running, or the data itself moves.

**Key Characteristics:**
- Dark only, near-black blue base; no light theme.
- Numbers first: lap times, deltas and units in bold monospace.
- Uppercase, tracked, 10px labels above values.
- One brand red for identity and selection; every other hue is a fixed-meaning signal.
- Flat tonal layering with hairline borders; no glow, no glass.
- Dense desktop layout inside a 1500px column.
- Still at rest: motion reports state, never decorates.

### Motion

Motion reports state and keeps continuity. A driver scrubbing a lap is reading traces, and anything that moves on its own competes with the playhead.

- **Feedback (100–150 ms):** color, border and opacity transitions on hover, press and selection (`transition-colors`, `transition-opacity`). Hover never scales, rotates or lifts a surface. Two exceptions: a chevron may nudge 2–4px toward where it leads, and a tiny target (a map marker, a sparkline dot) may grow to confirm it is under the pointer.
- **Enter (150 ms, ease-out):** overlays arrive with `animate-fade-in` (modals, scrims, full-screen views, inline banners). Anchored menus and popovers use `animate-pop-in`, a fade plus a 4px drop from their anchor. Keyframes live in `src/index.css` (`@theme`). Nothing animates out; a closing overlay unmounts.
- **Loops:** only while work is running: `animate-spin` on a busy control, `animate-pulse` on skeletons, loading text and the scan in progress. A live state (ABS, TC, pit limiter, the selected corner, the car on the map) is shown by fill, rim and position. It does not flash.
- **Content motion:** the playhead, the car on the map and chart updates move because the data moves. They are driven by playback (`requestAnimationFrame`), not by CSS. A progress bar's fill eases to each new value over 300ms.

**The Still Wall Rule.** When the user is not acting and nothing is loading, nothing on screen moves except the data itself.

**The Reduced Motion Rule.** Under `prefers-reduced-motion: reduce`, a global rule in `src/index.css` makes transitions and enter animations instant and stops loops. A spinner keeps turning, slower (2s), so running work still reads as running. JavaScript smooth scrolling checks the same media query.

## Colors

The palette is a cold, near-black instrument panel with one hot brand red and a small set of signal hues that each mean exactly one thing.

There is one color vocabulary: the `lmu-*` tokens in `src/index.css` (`@theme`), mirrored for charts and SVG in `src/utils/themeColors.ts`. It has two layers:

- **Palette:** the hue tokens and families (gold, blue, cyan, green, aqua, azure, indigo, violet, purple, orange, teal, gray). They feed the role layer and the single-place tables (`carClassTone.ts`, `paceCategoryStyles.ts`, `sessionTypeStyles.ts`, the `themeColors.ts` tables). Components never use a hue token.
- **Roles:** tokens named for a meaning, each an alias of a palette value (`--color-lmu-sector-1: var(--color-lmu-gold)`). Components use a role. Two meanings that share a colour get two roles pointing at the same value, so one meaning can be recoloured in one line of `index.css` without touching the other. Signals (gain, loss, warn, info), records, the accent, the text tiers and the surfaces already name their meaning and are used directly.

Raw Tailwind palette classes (`text-emerald-400`, `bg-slate-800`), `white`/`black` utilities and inline hex are not used in components. White and black needs have roles: `lmu-text` for text, `lmu-wash` for hover washes and light hairlines, `lmu-cursor` for the scrub line, `lmu-on-signal` for text on a solid signal fill, `lmu-chip`, `lmu-scrim` and `lmu-shade` for translucent blacks. A new need gets a role in `index.css` first, then the component uses the role.

### Red or blue
Red answers "which one is mine, which one is chosen, what commits": it is a state colour. Blue answers "what is this data": it is never identity or selection. There is no primary blue; pick the blue role by meaning: the primary trace and data highlights are `lmu-info`, the session-best lap `lmu-session-best`, sector 2 `lmu-sector-2`, wet conditions `lmu-wet`, a channel its own role. Short form: red is you and your choices, blue is the data, amber is the other one (rival, baseline), gold is first (S1, P1, personal best), rose and emerald are lost and gained.

### Primary
- **Pit Lane Red** (`lmu-accent`): brand wordmark, active nav tab, selected segment, primary buttons, pit stop badges, focus outlines, scrollbar hover, text selection. The fill is tuned so white text on it passes 4.5:1. Red *text* on a dark surface uses **Pit Lane Red Text** (`lmu-accent-text`), which passes on every surface and on its own 20% tint. **Pit Lane Red Soft** and **Deep** (`lmu-accent-soft`, `lmu-accent-deep`, Tailwind red 300 and 950) exist only to build the race chip. Red is the one "this is selected / this is us" color; its one category use is the race session chip.

### Secondary
- **Sector Gold** (`lmu-sector-1`, palette gold): sector 1. Gold is also `lmu-first` (P1, laps led), `lmu-marker` (the A marker), `lmu-base-lap` and `lmu-partial-lap`, each its own role. Paired with sector 2 and 3 through `SECTOR_COLORS`.
- **Timing Blue** (`lmu-sector-2`, palette blue) and **Pale Timing Cyan** (`lmu-sector-2-text`): sector 2; on a sector 2 tint, the label is `lmu-sector-2-text`.
- **Sector Teal** (`lmu-sector-3`, palette green): sector 3. The same teal is `lmu-lap-faster` in lap comparisons.

### Conditions, energy and work
- **Wet** (`lmu-wet`, the wet-tyre sky, the info family): rain, wet track, wet tyres, the wet compound, wet weather and forecasts, everywhere.
- **Energy** (`lmu-energy`, aqua): Virtual Energy, in the telemetry channel and the strategy cards.
- **Busy:** `lmu-busy` (red) for full-page, 3D and race-map loading; `lmu-busy-inline` (sky) for inline spinners and scan progress.
- **Balance** (`lmu-balance`, sky): the handling balance channel. Its oversteer labels stay warn.
- Channel, corner-phase, HUD, temperature and setup-step roles (`lmu-rpm`, `lmu-yaw-rate`, `lmu-corner-entry`, `lmu-pit-limiter`, `lmu-setup-higher`, …) are listed with their palette values in `src/index.css`.

### Tertiary: lap records
- **Personal Best Gold** (`lmu-personal-best`): a personal record on the same layout and in the same class. It takes precedence when the lap is also the session best.
- **Session Best Sky** (`lmu-session-best`): the selected driver's fastest lap in this session, with its own soft, strong, deep and faded steps for readable timing text and subtle row tints. The distinction is always labeled in text as well as color.

### Signal and data families
Each family has four steps plus a faded one:

| Step | Class form | Role |
|---|---|---|
| soft | `text-lmu-gain-soft` | Secondary text on dark, text on the family's own tint |
| base | `text-lmu-gain` | Primary text, icons, lines, dots |
| strong | `bg-lmu-gain-strong/20`, `border-lmu-gain-strong/40` | Fills and borders, almost always with an opacity modifier |
| deep | `bg-lmu-gain-deep/40` | Tinted wells behind a panel's content |
| faded | `text-lmu-gain-faded` | The base hue at `oklch(62% 0.06 h)`: unselected colored filters, still 4.5:1 on `lmu-bg` |

Most families use Tailwind v4's 300/400/500/950 steps. Retune a role in `src/index.css`, never in a component.

- **Signals**, one fixed meaning each:
  - **Gain** (`lmu-gain`, emerald): time gained, clean laps, positive trends, places won.
  - **Loss** (`lmu-loss`, rose): time lost, penalties, incidents, places lost.
  - **Warn** (`lmu-warn`, amber): warnings, moderate deltas, inferred or uncertain values, the baseline trace, the rival.
  - **Info** (`lmu-info`, sky): the primary telemetry trace and informational highlights inside data views. Not for identity or decoration.
- **Data categories**, for telemetry channels, pace categories, session types and conditions (car classes have their own fixed hues, see Car class): **Aqua** (cyan), **Azure** (blue), **Indigo**, **Violet**, **Purple**, **Orange**, **Teal**. They separate categories and carry no judgement. Purple means best lap and alien pace; it is never a session color.

Telemetry, map, wheel-corner and pace-category colors used by charts and SVG are fixed lookup tables in `src/utils/themeColors.ts` (`TELEMETRY_COLORS`, `MAP_COLORS`, `WHEEL_CORNER_COLORS`, `PACE_CHART_COLORS`, `SECTOR_COLORS`, `CHART_COLORS`). Use them by name; never pick a new hue inline for a channel that already has one.

### Neutral
- **Pit Wall Black** (`lmu-bg`): page background and inset wells (inputs, segment groups, icon buttons, the benchmark ladder).
- **Deep Tarmac** (`lmu-deep`, `lmu-dark`, `lmu-surface`, `lmu-strip`, `lmu-badge`): the recessed steps below the page: map canvases, strips, badge wells, table stripes, and the text on a solid signal fill.
- **Garage Panel** (`lmu-card`): raised content panels and secondary buttons. **Garage Panel Hover** (`lmu-card-hover`, class `lmu-cardHover`) is its hover step.
- **Raised Chip** (`lmu-raised`): chips, keycaps, progress tracks, neutral pills and the resting selected state of neutral toggles.
- **Hairline** (`lmu-border`): panel borders, dividers and table rules, often at 40–70% opacity. **Rule** (`lmu-rule`) and **Rule Strong** (`lmu-rule-strong`) are the visible borders of controls and their hover step.
- **Text tiers**, brightest first:
  - **Grid White** (`lmu-text`): primary text and values, driver and track names.
  - **Soft White** (`lmu-text-soft`): secondary values, card headers and body copy that should recede slightly.
  - **Telemetry Grey** (`lmu-muted`): labels and secondary text. It is the most used text color in the app.
  - **Faint Grey** (`lmu-faint`): tertiary captions, separators and off states.

  Every tier passes 4.5:1 on `lmu-bg` and `lmu-card`. `lmu-faint` drops to 4.26:1 on solid `lmu-raised`, so on a raised chip use `lmu-muted` or brighter.

The root declares `color-scheme: dark` (`src/index.css`), so native scrollbars and form controls render dark without per-component styling. Dropdown lists are drawn by the app (see Dropdowns), never by the browser.

### Contrast
| Pair | Ratio |
|---|---|
| `lmu-text` on `lmu-card` | 16.6 |
| `lmu-muted` on `lmu-card` | 6.1 |
| `lmu-faint` on `lmu-card` | 5.1 |
| `lmu-accent-text` on `lmu-card` | 5.9 |
| White on `lmu-accent` | 4.55 |
| Signal base and soft steps on `lmu-card` | 5.6 or more |
| `lmu-accent-soft` on the race chip | 9 |

Two cases fail and must not be used:
- **Strong step as text.** Loss, azure, indigo, violet and purple fall to 3.8–4.6:1 when the `-strong` step is used for text. Use the base or soft step.
- **White on a solid strong fill.** Sky and rose fills fail with white text. A solid signal fill carries `lmu-deep` text, like a flag on a timing board.

### Named Rules
**The Signal Rule.** Every signal family means one fixed thing: gain is time gained, loss is time lost, warn is a warning or an uncertain value, info is data, and the sector roles are sectors 1, 2 and 3. Data families only separate categories. Never use a signal color decoratively, and never let two signals trade meanings between views. A scale label or legend is neutral text; the channel's color lives on its trace or swatch.

**The One Red Rule.** Pit Lane Red marks identity and the current selection. A screen shows it on the active tab, the selected control, your own row and at most a handful of alerts. It never fills a panel. Identity is red, never gold or amber: gold belongs to P1 and personal bests, amber to the rival.

**The Meaning Before Calm Rule.** When removing color, keep every distinction a color draws: two states that had two colors keep two looks (a replay with the car's own telemetry keeps a green glyph with the trace cut out, a replay only keeps the white one). Only a color that separates nothing may go neutral. Headers, icons and names that separate nothing are neutral.

**The No Dimmed Text Rule.** Never dim text with `opacity-*` to show an off, unselected or secondary state. Step down a text tier instead (`lmu-faint` for off), or fade a colored control through its family's `faded` step, full color when selected or hovered.

## Typography

**Display / Body Font:** Segoe UI (`system-ui`, then `sans-serif` off Windows)
**Readout Font:** Consolas (then `monospace`)

**Character:** A plain Windows UI face in heavy weights over a stark monospace: the faces LMU's own platform renders, with zero web fonts. It is utilitarian by design; the character comes from weight, case and tracking, not from a display face. The mono stack names Consolas first so a bare `monospace` never triggers the browsers' 13px generic-monospace sizing quirk; SVG text sets `fontFamily="Consolas, monospace"` for the same reason.

### Hierarchy
- **Brand** (800, 18px, uppercase, 0.025em tracking): the navbar wordmark only.
- **Page Title** (600–800, 30px): the circuit title on session and track detail.
- **Headline** (800, 18px, tight tracking): page and modal headers such as "Welcome back".
- **Panel Heading** (700, 14px, uppercase, tracked, with a 16px icon): the heading over a panel's hairline.
- **Title** (600–700, 14–16px): card titles, track names, nav tabs.
- **Body** (400–500, 12px, 1.5 line height): descriptions, helper text and debrief prose. It is the default text size across the app. Expanded event prose runs at 13px on a 20px line.
- **Label** (700, 10px, uppercase, 0.05em tracking): captions above values, pills and badges (`READOUT_LABEL` in `common/labelStyles.ts`, the one spelling of it).
- **Field Label** (600, 11px, uppercase, 0.05em tracking, muted): the caption over a form field, one step above the Label (`FIELD_LABEL`). Help text under a field is 11px muted sentence case.
- **Table Header** (600–700, 11px, uppercase, 0.05em tracking, muted): every data table's column labels, including sort buttons.
- **Readout** (monospace 700, 12px; **Readout Small** 11px in dense tables and chips): lap times, deltas, positions, counts and units. **Readout Large** (monospace 800, 18px and up) is for headline values: 20px on track summary cards, 24px for a finishing position, 28px for a ranked-list leader, 30px for a session's best lap.

### Named Rules
**The Readout Rule.** Every number a driver compares (lap time, delta, position, speed, temperature, percentage) is set in `font-mono` with its unit. A percentage closes up (`12.3%`); other units take a space (`12.3 L`, `208 km/h`). Counts take the reader's thousands separator (`formatNumber`). Prose numbers in a sentence may stay proportional.

**The 10px Floor.** No text renders below 10px, and sizes stay on the ramp: 10, 11, 12 (`text-xs`), 13 for expanded event prose, 14 (`text-sm`) and up. Off-ramp sizes (`text-[9px]`, `text-[10.5px]`, `text-[13.5px]`) are drift. SVG labels follow the same floor at their rendered scale (the friction circle's 128-unit viewBox draws at 116px, so its labels are 11 units). Where 10px does not fit, restructure the element instead of shrinking the text. Modal labels and explanatory text use at least 11px.

**The Label Rule.** Uppercase text always carries `tracking-wider`; caps without tracking read cramped at 10–12px.

## Layout

Desktop only and dense. The design width is 1500px: content sits in a centered 1500px column (`max-w-[1500px]`) with 32px side gutters (`px-8`), and the sticky navbar spans the full width with its contents in the same column. The column stays 1500px on wider monitors so one screen holds one question, and a little vertical scrolling beats spreading data left and right. Below the floor (`min-w-[1480px]` on the app root, a 1500px window less its scrollbar) the page scrolls sideways instead of reflowing. The one exception is the telemetry studio (`/telemetry`), a wide workspace designed for a minimum 1920px viewport.

The live dashboard (`/live`) is a separate surface with its own scale: a read-only 2560 x 1440 stage read from the seat at 50 inches or more, with 32px as the type floor, no controls while driving, and values that never move. The Timing Sheet Rule and the small type scale below do not apply to it; its rules are in the surface brief (`.impeccable/surfaces/src-components-live.md`).

Spacing is tight and follows Tailwind's 4px scale, with half steps. Gaps between inline items are 4–8px (`gap-1`, `gap-1.5`, `gap-2`, the three most used values). Groups are 12–16px apart and panel padding is 16–24px. Chips and badges use 2px vertical padding. Laptops, tablets and phones are not the audience: new work needs no `sm`/`md`/`lg` variants, and the existing ones are inert above the floor.

Toolbars sit directly on the page surface, not in a panel. Wide tables scroll horizontally inside their panel rather than widening the column.

A long page of independent sections (Settings) uses a two-column layout: a 240px sticky table of contents on the left (`sticky top-[84px]`, clearing the navbar, with a hairline right border) and a single stack of 16px-radius panels 24px apart on the right. Each section has an id, `scroll-mt-[84px]` and a heading that takes focus when jumped to, and the open section is kept in the URL (`?section=`). Sections are not tabs: everything stays on one scrolling page, and search filters the stack and the table of contents together.

**The Timing Sheet Rule.** Density is a feature. Prefer rows, tables and label-over-value stacks to spacious cards. Reach for whitespace only to separate questions, not to decorate an answer.

**The One Anchor Rule.** A circuit's page anchors on its outline and benchmark ladder in the header; summaries below are unboxed figures on shared columns, not another grid of tiles.

## Elevation & Depth

Flat and tonal. Depth comes from stepping between the neutral surfaces: the deep tones sit below the page, `lmu-bg` is the page and the inset well, and `lmu-card` panels sit above it, each edged with a `lmu-border` hairline. Hover lifts a surface one tonal step (`lmu-card-hover`, or `white/5–10` over a panel) rather than adding a shadow. Selection is shown by fill and border (solid red, or a signal tint with its rim), never by a glow. The playhead is a plain white line.

### Shadow Vocabulary
These are the only shadows the app uses:
- **Marker lift** (`shadow-marker-lift`, defined in `src/index.css`, `drop-shadow-*` on SVG): only where a marker or cursor readout floats over busy geometry, the track map or a telemetry trace.
- **Overlay** (`shadow-lg` to `shadow-2xl`): popovers, dropdowns, tooltips, modals, toasts and the controls floating over the map, which genuinely sit above the page.

### Named Rules
**The Flat Wall Rule.** Content panels are solid, opaque and shadowless. Blur is allowed on the sticky navbar and on overlays (modal scrims, tooltips, popovers, map overlays) only, never over data. No glow halos, no gradient panels, no decorative light, no inset tiles behind outlines.

## Shapes

Soft, consistent rectangles. The radius grows with the size of the thing: 4px (`rounded`) for status pills and small badges, 5px for segment buttons, 6–8px (`rounded-md`, `rounded-lg`) for icon and secondary buttons and nav tabs, 12px (`rounded-xl`) for text inputs, primary buttons, control wells and tiles nested in a panel, and 16px (`rounded-2xl`) for every card on the page. `rounded-full` is for status dots, progress tracks and avatars only.

Borders are 1px hairlines in `lmu-border` (often at 40–70% opacity) or in a signal color at 20–40% opacity for tinted chips. Track outlines and maps are drawn line work (`MAP_COLORS`), never filled illustration, and sit on the panel without a tile.

## Components

### Focus
Every interactive control shows a 2px outline on keyboard focus: `FOCUS_RING` (`common/buttonStyles.ts`, `outline-offset-2` in `lmu-accent-text`), imported, never typed out. A focusable table row or list option draws it inside itself in `lmu-accent` (`ROW_FOCUS_RING`, `-outline-offset-2`), so the table's edge never clips it. A replay chart or map uses `SURFACE_FOCUS_RING` (`common/buttonStyles.ts`): the same outline on keyboard focus only, never after a click on the surface. A dropdown trigger takes the same outline as a button; its open list keeps focus on the trigger, so the outline stays where the keyboard is. Mouse focus on buttons shows nothing extra; text fields show the outline on any focus, as browsers treat them. Never use `focus:outline-none` without a replacement.

### Buttons
Compact and assertive.
The shared class strings live in `common/buttonStyles.ts` (`PRIMARY_BUTTON`, `SECONDARY_BUTTON`, `FOCUS_RING`); use them rather than restating the utilities.
- **Primary:** Pit Lane Red fill, 12px radius, white 12px bold uppercase label with 0.05em tracking, 10px × 20px padding. Hover softens the fill to 90%. Disabled reads as a disabled secondary button (`lmu-card` fill, an inset `lmu-rule` hairline, `lmu-faint` text, not-allowed cursor) rather than a faded red or a tinted fill that reads as another role (driver, 2026-12-02). One per panel at most: it is the action that commits (Save Key).
- **Secondary:** a neutral 32px `lmu-card` button, 12px horizontal padding, 8px radius, an `lmu-rule` border, semibold 12px sentence-case `lmu-text-soft` label, lifting to `lmu-card-hover` and white on hover. Disabled drops the label to `lmu-faint`. It is the default action button: header actions, jump buttons (related session, rules, Compare Laps), Retry, Update, Clear and the confirm and cancel pair. An icon carries color only when it has meaning (a session type dot).
- **External link:** the secondary shape with a `lmu-border` hairline, muted text and an external-link icon, brightening on hover. An inline external link is `lmu-text-soft` text with a 12px icon that underlines on hover ("View sheet").
- **Quiet outlined:** hairline border, muted semibold 12px text, white text and `lmu-rule` border on hover ("Where's the time?", the leaderboard "Compare").
- **Icon button** (`common/controls/IconButton.tsx`): every icon-only close, dismiss or remove control: a square muted glyph, white on an `lmu-raised` fill on hover; 24px in a row or a compact readout, 28px in a panel heading, 32px in a dialog heading. Its hover names it.
- **Text links** (`TEXT_LINK`, `NAME_LINK` in `common/buttonStyles.ts`): an inline link or text action ("Try again", "Check the results folder in Settings") is soft white, underlined in the `lmu-rule` tone, white on hover. A name that opens its page (a car in a row) keeps its own colour and underlines only on hover.
- **Icon:** a 6px-padded square on `lmu-bg` with a hairline border and muted icon. On hover it fills red (destructive or primary) or lifts one tonal step (neutral).
- **Tinted:** a signal color at 10% background, 20% border and its text step (`bg-lmu-accent/10 border-lmu-accent/20 text-lmu-accent-text`), filling solid on hover. (The replay action is not tinted: see Replay action.)
- **Busy:** a running action stays at full strength with a default cursor and a spinning icon rather than fading.

### Segmented Controls
Every choice of a few and every filter row control is built from `common/controls/`: `segmentStyles.ts`, `SegmentedControl.tsx`, `ToggleChip.tsx` and `SearchField.tsx`.
- **The well** (`segmentWellClass`): `lmu-bg`, a hairline and a 12px radius, 6px side padding, segments 6px apart. 36px in a filter row (`row`), 32px in a card heading (`card`). Segments are 24px with a 5px radius.
- **Two faces.** A filter is a **filter chip** (`FILTER_CHIP`): monospace bold uppercase 12px in its own hairline (session type, car class, the car page's setups, cached replays, the track page's car models, the builder's choices, the setup switches). A view switch is a **view segment** (`SegmentedControl`, `viewSegmentClass`): sentence case semibold 12px with no hairline, an optional icon, icon-only for the grid/table switch (sessions view, chart view, the track chart's metric, the leaderboard's scope, the compare picker's "laps from"). A disabled segment drops to `lmu-faint` and says why in its hover.
- **Red means the list is narrowed.** A selected filter chip that narrows is solid red with white text (`SEGMENT_NARROWED`). A selected "All", and a chip that shows rather than narrows (setup switches, the builder's choices), rests neutral (`SEGMENT_RESTING`: `lmu-raised` fill, `lmu-rule` hairline, white text).
- **Replay action** (`common/replay/`): one glyph everywhere a replay opens (dashboard hero, session header, session rows and cards, lap rows, the Has Replay filter). A neutral `lmu-card` button with a hairline and a white bold label; the glyph carries the meaning. A replay only is the solid white play triangle, "Replay". A replay with the car's own telemetry is the same triangle in gain green with a trace knocked out of it, "Replay + telemetry" with the label in the same `lmu-gain`. Rows use the compact 28px icon button, headers the 32px labelled one. Processing, queued and failed keep the shape, muted, with their own icon. A partly failed replay that still opens keeps its normal button and says what is missing in the tooltip.
- **Views and toggles are neutral.** A view segment, an on/off `ToggleChip` (Hide Empty, Has Replay: a 36px chip of its own with an icon and a count) and the current page are `lmu-raised` when on, never red.
- **Search** (`SearchField`): every free-text filter (sessions, settings, cached replays) is the 36px well's fill, hairline and radius with the glass inside on the left and a clear control once something is typed.
- **Quiet switches** (`quietSwitchClass`): a chart's or a tile's own choices in its heading (the pace chart's axis and period, the dashboard's Laps/Km) are 10px mono segments with no well.
- **Off filter chips** have a hairline and `lmu-faint` text at full opacity, brightening to white on hover.
- **Colored filters** keep their color when selected (car class, session type); off, they fade to the family's `faded` step with a 30% border and no fill, returning to full color on hover. Session type pills show the dot when off and the chip when chosen, so the filter doubles as the legend.
- Filter buttons expose `aria-pressed`.

### Status Pills & Badges
- **Style:** 4px radius, 2px × 8px padding, 10–12px bold label, the family's `strong` step at about 15–20% background with a 30% border and its `soft` or base step as text.
- **Session type chip** (`common/sessionTypeStyles.ts`), rising with the stakes: practice neutral (`lmu-raised` chip, muted dot), qualifying amber (`lmu-warn` tint), race red (`lmu-accent-deep` 60% fill, `lmu-accent-soft` text, `lmu-accent` 70% border, reading at least as strong as qualifying). Warm-up and other types stay neutral. The chip (R1, Q1, P1) has a 34px minimum width so names line up.
- **Lap status** (`LapStatusBadge`): the canonical lap status. Pit stop is red (`lmu-pit-stop`), out lap is cyan (`lmu-out-lap`); start, pit and out icons are neutral, valid is gain, an inferred lap reads "Incomplete" in warn and a partial lap reads it in gold (`lmu-partial-lap`), told apart by icon and color. Reuse it rather than re-deriving it.
- **Pace badge** (`PaceBadge`, `PACE_CATEGORY_STYLES`): flat and identical everywhere: a 6px dot and the category name in its pace color, the percentage in muted mono, no box, fill or emoji. It never wraps (the lap table reserves 176px for it). It shares its dot with the benchmark ladder and ranked lists.
- **Car class** (`CarClassBadge`): fixed per-class colors, always beside the class name: Hypercar loss rose, LMP2 info sky, LMP3 purple, GT3 gain emerald, GTE warn amber, unknown muted. The race map, minimap, standings tower and the Cars page take the same hues: `common/carClassTone.ts` is every class colour, the badge's included. These are accepted as they are: LMP3 purple is its badge's colour, not a best-lap mark. The ELMS corner fades with its pill.
- **Identity tags:** your row carries a filled red "You" tag; the rival an outlined amber "Rival" tag. In classifications "(You)" is muted text.
- **Safety badges:** independent compact badges so penalties never hide contacts or track limits: amber for reported contacts (no blame inferred), neutral for cleared track limits, amber for warnings, rose for serious track limits (from 0.75 points, `utils/trackLimits.ts`) and issued penalties. A clean record is a quiet emerald check and label. Each badge has an accessible name and a full event tooltip.
- **Empty session:** an amber-text chip on a rim, with no row tint.
- **Habit tags** (`HABIT_TAG`, `SlippingTag`, `FocusTag` in `common/HabitTags.tsx`): 10px bold caps on a 4px rim, the same in the debrief, the corner trends and the lap view's corner conclusion. Slipping is the amber warning tag. A focus corner is a neutral `lmu-raised` chip with a muted target (the rules' pick) or pin (the driver's), never amber and with no row tint or side rule; it sits beside the corner's name once, and the opened row keeps only the pin button. An opened corner trends row reads like the lap table's expanded row: a recessed `lmu-bg/60` band under the corner name, the habit in 13px prose.

### Cards / Panels
- **Corner Style:** 16px for every card that sits on the page, section panels and compact dashboard tiles alike; 12px for tiles nested inside a panel (stat tiles), cards in a list or grid, and tooltips.
- **Background:** solid `lmu-card` with a 1px `lmu-border` hairline.
- **Heading:** a 14px uppercase tracked heading with a 16px muted icon over an `lmu-border/60` hairline; a muted count beside it where there is one ("Laps 42"), a 12px muted subtitle under it and actions on the right. Every section panel of an analysis page is `SectionCard` (`common/layout/SectionCard.tsx`); build new ones from it, never a hand-rolled shell. The icon is never red.
- **Signal rim:** a card with one meaning takes a 30% rim of that signal (the rival card is `lmu-warn-strong/30`).
- **Clickable card:** hover steps to `lmu-cardHover` with an `lmu-rule` border; no lift, no translate. Cards that navigate are native links with a visible focus outline.
- **Internal Padding:** 24px (top-level) or 16px (compact), with 12–16px between groups. The heading sits 12px over its hairline and 16px over the body; a compact card tightens that to 6px and 8px. There is no 20px panel: emphasis comes from a signal rim, not padding. The one exception is the dashboard hero, which is a page hero rather than a section panel and keeps its own 20px.
- **Compact is for tiles and the car pages' panels.** A full-page panel (the setups page's sheet and comparison, the setup builder, the session's setup dialog) is a regular `SectionCard`, 24px padding and the 12/16px heading, never compact (driver, 2026-12-02: the setup card header "looks crowded"). A heading's actions are buttons or switch wells, never a bare text link: the dialog's "Car setups" is a secondary button.
- **Header icons are neutral.** The compact dashboard tiles and the Cars page's top panels are `SectionCard compact`, so they carry the same Panel Heading and muted icon as every section panel; a dashboard tile fills its row's height and its show-all toggle (`ShowAllToggle`) sits at its foot.

### Summary Figures
The label-over-value stack, unboxed. `SummaryStat`: a 10px muted uppercase label, a white mono value, a muted hint and an optional signal mark (`WinMark`), on shared columns with no tile around each figure. Color only for signals (gain for a sub-best potential, clean race or very steady consistency, warn and loss when scattered, gold for P1, PB and laps led, gain or loss for places). The headline value is a large white mono readout (personal-best gold when it is one) with its pace badge beside it; when it opens telemetry it is a link with a muted chevron that brightens on hover. Best sectors (`S1 / S2 / S3`) sit in neutral mono on the right of the `Session summary` card header. When the player earns a win, pole or new lap PB, a restrained gold checkered panel (Victory first, angled P1 number plate, single 580 ms arrival sweep under `prefers-reduced-motion: no-preference`) anchors the left; race P2–P5 use silver, bronze or blue angled plates (with a three-step podium icon for P2–P3) kept distinct from a simultaneous gold PB. True pace PB, consistency best and Clean race attach as inline marks under their figures. In a race, the result is a second row of figures under a hairline on the same columns (finish, places, peak, laps led, pit stops, incidents, track limits). Up to three earned session highlights sit in a right column with a left rule; when there are none, the metrics use the full width with no empty placeholder.

On the **Dashboard**, the latest-session hero reuses the same victory/PB panels and angled plates (without repeating previous-best finish or visible `was` text, which stays on delta hover) and places up to three short highlight rows beside the circuit and car. The **Totals** tile rotates three global career facts per reload from the player's history pool, revealing the rest when `Show All Driving Stats` is expanded.

**Ranked list** (`RankedList`): the first item is a headline (value in 28px mono extrabold, the name in white, one muted detail line); the rest are quiet numbered rows (`lmu-faint` numbers, `lmu-text-soft` names and values). A "most driven" order is not a podium, so ranks take no gold, silver or bronze. On a pace headline, the percentage carries the category color and the category name stays soft white.

**Panel rows** (`carsPanelRows.ts`, the Cars page's Laps by class and Strongest and weakest circuits): two stacked compact cards read as one small table. Each has a 24px header line (10px muted uppercase) over 28px rows with `lmu-border/60` hairlines and a 64px class badge column, in the same class order, and each body holds the header plus six rows whatever it shows, so the cards stay equal and the row above the list keeps one height in every class. A row that selects (a class) is a full-row button with `aria-pressed`, a `lmu-cardHover` hover and the focus outline; unselected rows go quiet (muted figure, bar at 40%). Bars in these panels are neutral `lmu-muted`: the badge carries the class hue. The car page's Latest sessions uses the same rows (twelve of them, each a link to its session) beside the pace chart, and the two cards end flush.

**Chart switches** (`CarsPaceChart.tsx`): a chart's own choices sit in the card heading as quiet mono 10px segments (`aria-pressed`, the pressed one on `lmu-raised`), one group per choice with a hairline between groups: the horizontal axis (Date, Sessions), then the period. Switching never moves the card: the plot, the note under it and the figure row keep their heights, and only the labels that name the unit change (driving day or session).

**Setup switches** (`setups/SetupSheetSwitches.tsx`: `SetupSwitch`, `SetupSwitchWell`): the setup pages' on/off switches (the builder's Symmetric, Changes only, All settings; the sheet's Differences only with its count, All settings) are toggled often, so they take the filter chip in a 32px card well (see Segmented Controls), not the chart switches' quiet segments; pressed rests neutral, never red, since they show values rather than narrow a list (driver, 2026-12-02: "i find them small").

### Benchmark Ladder
`common/BenchmarkLadder.tsx` is the one way the app shows a layout's benchmark pace, always under the circuit name (session header, track header): six equal rungs in an `lmu-bg` well split by hairlines, Alien to Offline. Each rung has a dot and label in its pace category color (the label muted unless it is the current band), the target time in white mono and the percent in `lmu-faint`. The band the best lap falls in takes the category's tint fill and `aria-current`. There are no other tiles or grids for benchmark targets.

### Data Tables
Every data table (lap table, classification, session list, leaderboard, cars, car circuits, car setups, the settings scroll boxes) shares one grammar, built from `common/table/`: the classes in `tableStyles.ts`, the header cell `SortHeaderCell.tsx` and `TablePagination.tsx`. Dense readout panels (replay analysis), setup sheets, the live dashboard's 4K panels and tooltips are their own forms.
- **Table and head:** `TABLE` (12px muted text), a `TABLE_HEAD` band (`lmu-bg/80` over a hairline), `HEADER_CELL` padding (12px sides, the body cells' side padding too, so labels and figures share an edge) and `TABLE_BODY` hairlines at `lmu-border/60`. A table in a capped scroll box drops the band: each header cell sticks on `lmu-card` (`STICKY_HEADER_CELL`).
- **Headers:** 11px bold uppercase tracked muted (Table Header) with `scope="col"`; sort buttons inherit it.
- **Sorting:** a sortable column's label is a button in its th (`SortHeaderCell`), with `aria-sort` on every sortable column (`none` when another sorts). Only the sorted column shows its mark: the label turns white with the direction arrow. The others show a muted double arrow on hover or keyboard focus only; its room is kept, so nothing moves, and on a right-aligned column it sits before the label, so the label keeps the figures' edge. A click on another column sorts it in its own first direction (`nextTableSort`): names A to Z, times and positions quickest first, counts, sizes and dates the most and latest first; a second click turns it. A board that ranks one way only (the leaderboard) keeps its direction. Where a page also has a sort dropdown (Cars), the two are one sort: the dropdown picks a column in its first direction, a header click moves the dropdown, and the active option says the current direction.
- **Rows:** hairline rules, hover tint one step up. Rows take focus and open or select on Enter or Space, with the inset 2px `lmu-accent` outline.
- **Order:** position reads first, then the lead figure (lap time bold at 14px, the pace badge beside it), then right-aligned 12px mono gaps, then secondary columns (sectors in soft text at a consistent 128px width), then status and resources. Optional columns extend the horizontal scroll.
- **Marks:** your row is the identity red (`lmu-accent/10` tint, rank in `lmu-accent-text`, filled "You" tag). The rival row has no tint, only its amber tag. The selected driver's session best is sky (`lmu-session-best` text, `lmu-session-best-strong/10` row tint); a personal best is gold and takes precedence; a sector best takes its sector color and says so to screen readers. P1 is gold; the best lap in a session list is white.
- **Positions:** in multiclass, the class position is the primary 14px bold white readout with the overall rank in muted 11px parentheses on the same line, for example P2 (P12), hidden when equal; the tooltip explains it, and sorting by position follows the class positions shown. A race finish reads `P7 +3`, the change in gain or loss, `±0` muted. The classification follows the session type: a race shows +/- and the time or gap to the winner; practice and qualifying drop +/- and show the best lap's gap to the fastest (in class when multiclass).
- **Measured vs uncertain:** invalid and inferred lap times stay white and italic, inferred ones keep their approximation marker. A sector sum slower than the recorded best carries an explanation rather than altering the measured time. Missing values are explicit text, never zero.
- **Columns explain themselves:** a label whose measure is not obvious (Gap, Vs You, Best S1, Vs alien target, Theoretical best, Race pace) carries a tooltip. Truncated names carry their full text as a tooltip; long names wrap with automatic text direction.
- **Expanded row:** a compact two-column debrief in 13px prose on a 20px line with sentence-case headings. Position changes and pit activity lead; recorded clocks align beside their event. Headings and prose stay neutral; gains keep green emphasis, and contacts, penalties, lost places and actionable track limits use small colored icons rather than colored paragraphs. Pit, conditions and traffic use muted icons. Pace exclusions and conditions sit in a muted footer. Estimated pit loss and likely repairs are worded as estimates.
- **Row actions:** one visible action per row (a small outlined "Compare"); secondary icon actions appear on row hover or focus, always on coarse pointers, and a lap already in use keeps its ticked icon. Your own row shows its icons all the time. While other drivers' laps are in the comparison, a small bar sticks to the bottom of the board ("N laps from the board in the comparison · Go to compare").
- **Collapse:** drivers a compact board hides fold into a quiet left-aligned "N more drivers" link.
- **Pagination** (`common/table/TablePagination.tsx`): every paged list, never "Show more": under a hairline, "1–25 of 219 sessions" in muted text with mono numbers, then prev/next and a page window in 28px mono steps; one page shows the range alone. Sessions page 25 rows, the compare lap picker the server's 50 (held while a page loads), cached replays 200; a change of filter or sort goes back to page 1.
- **Class groups and laps bars** (car list): one table for every class, each class a group row (`lmu-bg/50`, its badge, then "N of M driven" and its totals in muted text). A car's laps lead its row as an 8px bar in the class color beside the bold mono figure, all bars on one scale, the most driven car of the page. Cars not driven follow the driven ones in muted text with one "Not driven yet" cell.
- **Gap and holder** (car page circuits): a comparison against another car is two columns, never one: the right-aligned mono gap (sortable, empty where this car holds the best), then the holder left-aligned as its logo and name linking to its page, or "Your best" on the same left edge. The car's own lap is gold only where it is the class best. Both columns are left out when the driver has driven only that car in its class.

### Setup Sheet
`setups/SetupSheet.tsx`: a car setup read like a printed sheet, never like the garage screen. The same sheet serves the session's setup dialog (the debrief's "View setup") and the car's setups page (`/car/:id/setups`), one setup or two side by side.
- **Layout:** the setting groups in garage order split over panes of about equal height (`splitPanes`, groups never broken): three panes for one setup, two for a pair, 24px apart. Each pane is one table, so its value columns line up from group to group; each group is a 10px muted caps heading over a hairline, then 28px rows of 12px text on `lmu-border/40` rules, one row height everywhere (driver, 2026-12-01: "keep the 12px but maybe a little more padding"; 14px text was tried and made a comparison pane wider than its column). Names are sans; values are the game's own labels in mono with tabular figures. With a pair, the two heads sit side by side over the sheet, above a hairline, free of the value columns: each an "A" or "B" tag (a 20px `lmu-raised` chip, 11px bold mono `lmu-text`), the circuit short name (or the file's or saved setup's name), its whole facts line (names, last driven, Fixed or Open, latest session) and a remove × at the end.
- **One value edge (one setup):** the setup's values take four columns: a whole-car value spans them, an axle two, a wheel one. Every value cell starts with the wheel marker's width (`F`, `R`, `FL`… in 10px faint caps, the whole word for screen readers; kept blank on a whole-car value) and the meter's, so in a pane every value starts at the same x.
- **Nothing is cut:** neither a setting's name nor a value wraps or truncates (names and values are no-wrap; the name column keeps its whole text and takes the spare room, values stay on one edge per pane). What gives way instead is a comparison head's facts line (a file's folder, a saved setup's circuit) and a file's or saved setup's name, which truncate with the whole text on hover. A name carries a hover only where it adds something (a row the car cannot adjust: "…: not adjustable on this car"; a row a fixed setup session locked: "…: locked by the fixed setup session"). The pane count is static (three for one setup, two for a pair, one fewer when a row shows four wheels), checked at the 1500px column with "All settings" on: no pane's table is wider than its pane. A pair stays at two panes: its pairs do not fit three (an axle row of pairs needs more than a third of the column).
- **Per-wheel rows:** one row. Front and rear when left and right read the same on both axles in every setup shown, else the four wheels, so a pair always lines its slots up.
- **Tyre compound:** the Compound row is one square per setup, never text and never front and rear (driver, 2026-12-01: "tyre compound should use our tire indicator, car be 4 dots too, front and rear is not ok for the setup", "the 4 tire can be square to remove the label", then "instead of dots use the tire indicator in the setup compound"): four of the lap table's own tyre indicators (`common/tyres/CompoundDot.tsx`, the one component both use: the 20px ring in the compound's colour around its mono letter) 2px apart, front left and front right on top, rear left and rear right under them, with no wheel marker and no percentage. Each indicator's hover and screen-reader text is its wheel and whole label ("Front left: 98% Medium"), so a used tyre's wear is in the hover. A compound the indicator does not know, or a wheel the setup lacks, is the same ring in `lmu-faint` around "?" with the text in the hover. No meter. It is the sheet's one taller row (56px for the 42px square, so it clears the row hairlines; the builder's 48px square of triggers takes the same 56px; every other row stays 28px, the name centred on the square). The compound is the setup (driver, 2026-12-03): a wheel that differs marks the whole row, on the car's page as in a session pair.
- **No duplicate compounds:** a setup with the per-wheel compound never shows the one-position "Front compound" and "Rear compound" readouts, not even with "All settings" (driver, 2026-12-01: "duplicates of compounds?"): they repeat the wheels or contradict them (Medium on the axle while the wheels carry Wet), and the per-wheel entry is the tyre on the car. A setup without it keeps them, hidden with the rows not adjustable. A one-position setting stays hidden by default even when the recording flags it free.
- **Range:** a value's place ("Position 24 of 30", from the first position) is its hover. A setting of three or more positions also carries a hairline meter before its value (`setups/SetupMeter.tsx`): a 20px `lmu-faint` hairline (3:1 or more on the card) with a 2px `lmu-muted` tick at the position, 10px clear of the value. It is neutral and quiet, never a control, and rows the car cannot adjust have none; without a meter its width stays, so values keep their edge. The meter is one component: dropping it leaves the rows as they are. A value whose range is not known (a setup file's setting that no driven setup of the car has) shows its label alone: no meter (its width stays), no position on hover (the hover says the range is not known), and its row is never taken as not adjustable, so it shows without "All settings". No range is ever guessed.
- **Adjustable first:** only settings the car can change show. The "All settings" switch (named so on 2026-12-02: "Show fixed" was unclear beside fixed setup sessions) adds the one-position ones in `lmu-faint`, name and value, the name's hover "…: not adjustable on this car", and the rows a fixed setup session locked (below). Comparing two setups, "All settings" adds only those rows that read differently: the rest read the same in both and say nothing, so a muted line counts them ("Not shown: 12 settings not adjustable or locked, the same in both.").
- **Fixed setups trimmed:** a driven setup whose session fixed the setup shows by default only what the session left free (`freeKeys`, the recording's free settings; `isLockedSetting` in `shared/domain/setups/setupLocks.ts`): a setting it locked hides exactly like one the car cannot change, and "All settings" shows the whole setup, the locked rows in `lmu-faint` (name and value, the meter kept) with the hover "…: locked by the fixed setup session" (driver, 2026-12-01: "we have too much value there for the fixed setup race vs a open setup one", "in fixed we should what can be modified by default and with the toggle we can see the whole setup"). It applies on the session's setup dialog and on the car's setups page, alone or compared; a fixed saved setup (a copy of a fixed setup session's setup, 2026-12-02) trims the same way by the free settings it keeps; a setup file, an open saved setup, an open setup and a fixed one whose free settings are not known (its recording gone before they were kept) are always whole. In a pair a row shows by default when either side could change it. When rows hidden by default differ, the pair never "reads the same": one soft line says "The settings either setup could change read the same, but N hidden settings differ: "All settings" shows them." (or "N hidden settings differ too" beside shown differences), and "Differences only" without "All settings" says "No setting either setup could change differs." Per-run rows never count as a difference. The rule follows each recording's own flags, so an older recording can lock what a newer one frees: the brake ducts are locked in fixed recordings before the game's 2026-09-22 update and free after it (docs/analysis/TELEMETRY_ANALYSIS.md).
- **Readouts:** a setting with one position in both setups (fuel in litres beside a fuel ratio, a fixed part) is a readout, never a difference: no run change, no mark, hidden by "Differences only". The rule lives once, in `compareSetups`.
- **Not in the game's garage:** the planned pit stops and each stop's fuel (`VM_NUM_PITSTOPS`, `VM_PITSTOP_1` to `_3`, `isNotInGarageKey` in `shared/domain/setups/setupKeys.ts`) are recorded but the game's garage does not show them (driver, 2026-12-02: "the stop fuel i cannot see them in the game, even the planned pit stop"). On the sheet, a comparison and the session's setup dialog they show only with "All settings", faint like a row not adjustable, the name's hover "…: not shown in the game's garage"; they are never a difference (`compareSetups` leaves them out: no mark, no count, no run change, never under "Differences only"). The builder never shows or sets them.
- **Top speed per gear:** information, not a setting (driver, 2026-12-01: "the top speed per gear is cool info but not a setup per say?"), so never a row. Removed from the sheet, the comparison and the builder for now (driver, 2026-12-02: "remove the top speed per gear in the setup for now, we will check where we put it if we do"); the server still reads and stores each driven setup's gear top speeds (the API's `gears`), so they can return elsewhere.
- **Fuel names:** on a car with virtual energy the fuel setting reads "Fuel ratio" and the one-position litres "Fuel"; without it the litres read "Fuel".
- **Switches:** "Differences only" (pairs) and "All settings" sit in the card heading as setup switches (above).
- **Setting explanations** (`setups/SettingName.tsx`, wording in `shared/domain/setups/settingExplanations.ts`; driver, 2026-12-02: "Explanations only on hover of a setting's name"): a setting's name opens a small panel on a 400 ms hover, keyboard focus (the name is a tab stop) or a click (kept open until a second click, a press outside or Escape); Escape closes it. No icon per row and nothing moves: the name's `cursor-help` is the only hint. The panel is the dropdown panel (`lmu-card`, hairline, 8px corners, 288px wide, 12px text): the name in semibold white, what the setting is in `lmu-text-soft`, then one line per direction in physical words ("Stiffer:", "More to the rear:", never "higher" or a label's number, since some cars count down as a setting stiffens) with the label in semibold `lmu-text`, then "Works with: …" muted; the row's own note ("…: not adjustable on this car", "…: locked by the fixed setup session", "…: not shown in the game's garage", the builder's compound hint) is its last muted line over a hairline, so each name has one hover. The same panel serves the sheet, the comparison and the builder. Wording is fixed and reviewed, says "tends to", makes no lap-time claim and uses only effects SETUP_EFFECTS.md §10 marks true; a setting with nothing established says only what it is; a setting with no entry keeps its plain name with the note as its native hover.
- **Setup reading:** how a setup drives (bars against the default setups) was removed on 2026-12-03 and is parked; see "Parked: balance model" in [the work queue](docs/plans/README.md#parked-balance-model).
- **No controls:** nothing on the sheet suggests a value can be changed here: no sliders, steppers or inputs. Changing a setup is the setup builder's (below), reached by "Edit".
- **Setup names** (`setups/SetupNames.tsx`): when a driven setup reads the same as one of the car's saved setups or one of the game's setup files, its names are the first fact in a single setup's head (before the date, same middle dot): the saved names first behind a 12px keeping icon (Bookmark), then the file names behind a 12px file icon, each kind its first name in `lmu-text-soft` sans (never mono), truncating, and "+N" for more. The hover lists every name under "Reads the same as this setup", one line per kind ("Saved setup: ...", "Setup file: ..."); screen readers hear the same lines. The facts after it never shrink or wrap. A comparison head carries them the same way, first in its facts line. Nothing renders without a name.
- **A saved setup's head:** a saved setup opened in the sheet is titled by its name, as a file is, and its facts line reads "Saved setup · circuit short name (the full name on hover, the part that gives way) · Race or Qualifying · Dry or Wet · Fixed or Open · saved date" (Fixed or Open with its rule on hover), the keeping icon before "Saved setup" in `lmu-text-soft`, the date in the Last driven style. A comparison head shows the same whole line. Its note, when it has one, is one muted 12px paragraph between the heading and the sheet in the single view, line breaks kept, never cut; not in a comparison.
- **Edit and Delete** (the flow of 2026-12-02, driver: "the save a copy should be a edit, we have the section to make the save in another name/override, the track is duplicated. it seems like all this flow is patched together and not planned together"): one verb to get into the builder and one way out of it. Any setup shown alone (a driven setup, a game file or one of the driver's setups) has a secondary "Edit" (a vertical sliders icon, a link to the builder, only for a car the data package has a setup definition for) after the switches in the card heading; its hover says what a save does (a driven setup or a file stays as it is, a new setup of the driver's is kept). One of the driver's setups also has "Delete", which asks in place (Inline confirm): "Remove this saved copy? Driven setups and setup files are untouched.", gives focus back to "Delete" on cancel and goes back to the car's default setup after. There is no save form, copy, duplicate or details action on the sheet: naming, retagging, moving to another track and saving under another name are all the builder's. A saved setup whose identity or values changed adds "Edited <date>" after its saved date. None shows in a comparison.
- **A setup file's head:** a file opened in the sheet (alone, or beside a driven setup or another file) is titled by its name where a driven setup shows its circuit (truncating in a comparison head, the whole name on hover), and its facts line reads "Setup file · folder · saved date": the 12px file icon and "Setup file" in `lmu-text-soft`, the folder in muted text (the part that gives way), the date in the Last driven style, mono with tabular figures.

**The Neutral Difference Rule.** Two setups mark what differs (`compareSetups`, by label) by text tier and one neutral accent, never by a signal colour: gain, loss and warn keep their meanings (time), red stays selection, and neither setup is better. The accent is `lmu-info` (data): the 6px dot in the name's fixed gutter of a differing row. A differing pair's arrow and step count take their direction's colour (`stepsTone`), so up and down read apart at a glance: up `lmu-orange`, down (and a difference with no count) `lmu-info`; warm and cool, neither one good or bad. The builder's step counts follow the same two colours. Two setups that read the same say so in one line and mark nothing. What is set per run (the load: fuel, virtual energy, the planned stops' fuel; driver, 2026-12-03: brake balance, traction control and the other cockpit adjustments are the setup) is not the setup: on a car's setups page (`perRunApart`) a per-run row looks like any other row (no quiet tier, no line under the sheet explaining it: driver, 2026-12-03, "if we only have one muted row then this line is useless and don't bother putting the fuel in muted"), but never takes the dot, the accent or a count, is hidden by "Differences only", and two setups that differ only per run read the same; a driven setup's per-run values are its latest run's. In the session's setup dialog the per-run values are that run's and stay in the normal tier.

**Comparison rows** (`setups/SetupPairPane.tsx`; driver, 2026-12-01, on two Spa setups with "Differences only": "in the compare setup it's impossible to see clearly whats is different without really go row by row"): the values pair by position, not by setup. Each position (one value, F then R, or the four wheels) reads A's value, an arrow, B's value, then the steps between them: `F 5.3 → 5.0 cm −3`. The unit is said once, after B's value, when both share it (a word in brackets such as "1 (soft)" is no unit). The steps are B's stored position less A's, with a sign (`+7`, `−3`, the minus sign), only after a differing pair whose two ranges are known and the same: a file's or saved setup's unknown range, or two ranges that differ, give no count. Each value of a differing pair keeps its own 20px meter (driver: "Keep the meter"), so it reads meter, value, arrow, meter, value. Each pane is one table with five columns per position (marker, A, arrow, B, steps), so A's values, the arrows, B's values and the counts line up from row to row; an axle's rear sits in the rear left wheel's columns in a pane that shows four wheels. A setup difference with a known count reads A's value and B's clicks from it (`F 5.0 cm +3`): B's value is on hover (and said to screen readers) and is A's meter's faint tick; a per-run difference reads A's value alone, B's on hover, never a count; a difference no count can say (an unknown or changed range, a compound, a text-only value, a fixed or locked row) still reads A, arrow, B (driver, 2026-12-02: "only have one value and the others are seen through the + and -, on hover we have the value"). A position both setups read the same shows its value once (A's, with its unit), `lmu-muted`, no meter, no arrow, across the A, arrow and B columns, so the B side, the arrows and the counts are drawn only where the setups differ, and a differing row sits on a faint `lmu-raised`/40 band (driver, 2026-12-02: "the compare is very hard to read at glance"). Tiers: in a differing row a differing pair is `lmu-text` bold with the accent arrow; a row that reads the same (shown when "Differences only" is off) has its name `lmu-muted`; fixed and locked rows stay `lmu-faint`. The compound row reads A's square, arrow, B's square, or one square when both read the same. Rows stay 28px of 12px text (driver: "keep the 12px but maybe a little more padding"), nothing is cut (driver: "Don't ellipsis the label for the setup screen"). A row only a setup file or saved setup has beside a driven setup is a setting the recording does not carry (the Oreca 07's front third spring): the driven side reads a quiet "not recorded" (`lmu-muted` sans, the hover says the recording does not carry this setting), the row is never marked or counted, and the file still names the driven setup (driver, 2026-12-01: "Match on recorded settings"). The single-setup view is unchanged.

**Session setup (debrief):** the session's setup is not a page section (driver, 2026-12-01: "the setup should not be section as a whole but can be in the race strategy, as a button, same for the quali it would make sense there"). In the debrief's side pane a secondary "View setup" button (no icon, like "View full strategy") opens it: in a race it sits beside "View full strategy" on the Race strategy block's button row (alone there when the strategy failed to read); where the pane has no Race strategy block (qualifying, practice with a replay, a race with no strategy) a "Setup" block in the same 14px semibold white heading as "Race strategy" and "Radio" carries one muted 12px line of facts, the rule "Fixed setup" or "Open setup" (hover hint) and the main run's names (`SetupNames`), then the button. A race waits for its strategy before showing the Setup block, so the button never moves. No setup recorded, still loading, or a failed read: no button and no block (the debrief carries on). The debrief only shows for the player and for a session with a replay or a race, so a session without it shows no setup on its page; the car's setups page still has it. The dialog is built like the strategy dialog (portal, scrim, `useModalFocus`, `role="dialog"`, `aria-modal`, labelled by its "Setup" title, Escape and the close control close it, focus returns to the button), up to 1440px wide and 90% of the viewport high, its body scrolling inside. Its heading holds the facts line ("Run 2 of 3, the most laps · 18 laps · Fixed setup · names · setup changed in run 2"), the "All settings" switch, the "Car setups" link and the close control; opening focuses the first control, "All settings". The body is the main run's sheet, then one line per other run on a hairline: run, start time and laps in mono, then its changes from the main run as "Name before → after" (the axle or wheel named), setup changes in `lmu-text`, then a muted "Per run:" and the per-run changes (the load) in `lmu-text` like the others; "Same setup" in soft text when no setup setting changed. Each change is a no-wrap unit, so a line breaks only between changes. The per-run values are that run's and stay in the normal tier.

**Car Setups card:** one list with a filter (driver, 2026-12-02: "one list + filter", replacing three areas the same day), `car-detail/CarSetupsCard.tsx`. The heading carries Compare (secondary, enabled at two ticks) and "New setup" (secondary, Plus icon, `setups/NewSetupButton.tsx`; disabled with the reason on hover for a car the data package has no setup definition for). Over the table, the filter control (`CarSetupsFilterPills` in `CarSetupsList.tsx`): All, Mine, Driven, Game files, each with its count, a selected kind red as any narrowing filter, All resting neutral. One table (`CarSetupsList.tsx`, rows in `CarSetupRows.tsx`, the model in `carSetupList.ts`), latest first by each row's own date (a setup of the driver's by its last change, a driven setup by its last run, a file by its last write). Columns: Compare, Name (the driver's setup or the file's name with its note icon; a driven setup by the names it reads as, `SetupNames`, else a muted "Driven setup"), Kind (Mine, Driven, Game file, muted, its meaning on hover), Circuit (short name, full name on hover; driven setups numbered "#1", "#2" oldest first where one circuit name has more than one; a dash for a file), Rule (Fixed or Open; a dash for a file), Details (muted line: "Race · Dry · from Setup file X"; "3 sessions · first Nov 20, 2026"; "Folder Bahrain"), Date (a driven setup's is the link to its latest session), Driven (runs of the driven setups that read the same, or a muted "Not driven"), and an unlabelled Edit column (the builder on the driver's setup; on a driven setup or a file, the builder on a copy, `CopyEditLink.tsx`; none without a definition). A row opens its setup in the sheet. Two Compare ticks are shared over every row in any mix and stay when the filter hides their row; a third box is disabled, the reason in its accessible name. A filter with nothing to show says what it lacks and how to get one ("None yet: start a new setup, or choose Edit on a driven setup or a game file."). The card loads on its own request, with whether the car has a setup definition.

### Setup Builder
`setups/builder/` (`/car/:carId/setups/new` and `/car/:carId/setups/edit?setup=<slot>`, the slot as the setups page writes it: `saved:<id>`, a driven setup's id or `file:<folder>/<name>`): one page that edits a setup's identity and its values. Decisions of the driver, 2026-12-01 and 2026-12-02, and how they were built:
- **One flow** (2026-12-02, driver: "the save a copy should be a edit, we have the section to make the save in another name/override, the track is duplicated. it seems like all this flow is patched together and not planned together"): a setup has an identity (name, track, session tag, conditions tag, note, fixed or open) and values, and the builder edits both. One verb gets in, "Edit" (or "New setup"); one gets out, "Save". "New setup" opens the car's defaults, unnamed. "Edit" on one of the driver's setups opens its identity and values. "Edit" on a driven setup opens its values and its track, named after it ("Spa, 30 Nov": the circuit's short name and its last drive) with its latest session and conditions; a driven setup of a fixed setup session opens fixed. "Edit" on a game file opens its values, named after the file, on the track a new setup starts on (a file names only the game's folder, never a layout). A driven setup or a file is never changed: the card heading reads "New setup" and, muted, "based on Spa, 30 Nov" or "based on game file <name>" (for a new one its start: "based on the game's Barcelona setup", the setup file's name on hover, or "every setting at the car's default"); one of the driver's setups reads "Editing <name>". Nothing is saved until Save.
- **New setup** (driver, 2026-12-02: "we should have a button to create a new setup, default to a track but should be able to change the track"): every setting at the car's default position (the package definition's `defaultPosition`, the first without one; `defaultSetupRecord` in `shared/domain/setups/setupDefaults.ts`, the one rule for the server and the builder), symmetric, each wheel's compound its axle's default where the package lists them. Its start is those defaults, so nothing reads "default" and a change counts against them; once named it saves even with nothing changed.
- **Start from** (2026-12-03): a new setup starts from the track's setup the game ships, picked in a "Start from" segment well in the identity row after Conditions: Defaults (the definition's defaults above), Game (the game's own setup for the track) or Coach Dave (Coach Dave Academy's race setup the game ships), from the package's `trackDefaults` on the track's layout (the setup naming the layout, else its kind's "Default" setup). Game is chosen until the driver picks; a start the track lacks is disabled, "No Coach Dave setup for this car at Spa" on hover. A pick moves every value the driver has not touched to that start, touched ones stay; "Symmetric" follows the start (off while a left and right value differ). The change marks, the count and Reset read against the chosen start. On another track the untouched values move to that track's setup of the pick; where it lacks the pick, the game's, then the defaults, said in one muted line under the row ("No Coach Dave setup for this car at Bahrain: started from the game's setup."). A save stores the values only (from the car's defaults, every value off them): no record of the start is kept.
- **Identity, in the heading** (`BuilderIdentity.tsx`), always in view at the top of the card, over a hairline: one row of 36px controls on fixed widths, each under its 11px Field Label: Name (text field, 80 characters, the placeholder "Name of the setup"), Track (the filter-size shared `Select`, a map pin icon, every layout by short name with the full name on hover, layouts never merged; the circuits the car drove on unknown tracks too), Session (Qualifying | Race) and Conditions (Dry | Wet) as segment wells whose chosen segment rests neutral (`SEGMENT_RESTING`: a choice, not a filter), then Start from (Defaults | Game | Coach Dave) only for a new setup, then Rule (Fixed | Open, its rule on hover) only for a setup a fixed setup session's free settings came with. Under it the optional note, one line that grows by its handle (2000 characters, line breaks kept). The card heading's quiet switches stay "Symmetric", "Changes only" and "All settings".
- **Track, once:** the track is the setup's circuit and the layout its definition is read on: there is no other track control. It opens on the setup's circuit (a driven setup's, a saved setup's), or for a new setup and a game file on the circuit of the car's latest session, else of the driver's latest session, else the first of the list (`CarSetups.latestCircuit`). Another track loads the definition on its layout (`?layout=`, the tyre compound lists follow the track) and keeps the values by their positions (`rebaseBuilder`); a new setup's untouched values take its start there (Start from). A save on a track whose list lacks a picked compound is refused by name.
- **Fixed stays fixed** (driver, 2026-12-02: "if we edit a fixed setup we can only edit the fixed setup values"): a setup of a fixed setup session (a driven one, or one of the driver's setups made from it) keeps the session's free settings and opens fixed: only those values have steppers; a locked row is a faint readout, hidden until "All settings", its name's hover "…: locked by the fixed setup session". The heading's Rule (only for a setup with free settings) turns it open, which unlocks every value; fixed again, a locked value goes back to the setup's. The rule is saved with the setup; the server refuses a locked value of a fixed setup in plain words. A new setup and one based on a game file are open.
- **The sheet, editable:** one page, the setting groups in garage order in panes (`splitPanes`), 28px rows of 12px text, nothing cut or ellipsised. Two panes, one when a row shows the four wheels. Each pane is one table with three columns per position: the wheel marker, the value now, the steps (as wide as "default" whether a value moved or not, so a change never shifts a column). The value now is the stepper: the value, then 24px < and > (Lucide chevrons) side by side after it, so the pointer stays in one place to go down and up as in the game's garage (mouse only, out of the tab order, named "Lower …" and "Raise …", disabled at the range's ends); the value is the one keyboard stop per value, a spin button (arrows one position, Page Up and Down a tenth of the range, Home and End its ends; its accessible name says the setting and the axle or wheel, its value text the label). The meter moves with the value; a shorter faint tick marks the start's place (`SetupMeter`'s `start`). The hover of the value and of both buttons is always its place in the range, never a count of steps (the count is beside it): "Front: position 25 of 30; start 3.9 deg (position 24)".
- **The change:** a value off the start shows only the value now and the signed count of positions moved ("+1", "−3" with a real minus) in its direction's colour (`stepsTone`: up `lmu-orange`, down `lmu-info`), the row's name bold with the info dot; never green or red. The start is in words in the value's accessible description ("Was 3.9 deg"); the value's and the buttons' hover is its place in the range. The count is the row's reset: a button with no chrome of its own (the count's text, the `lmu-raised` hover and the focus ring), named "Was 3.9 deg. Click to go back"; a click, Enter or Space brings the row back. A value the start lacks that the driver set reads "changed" the same way. No other per-row control; the footer's Reset takes every row back. Unchanged values show the stepper alone.
- **Which settings change:** every setting of the car's setup definition (the data package's) with more than one position. The fuel steps like any other setting: fuel level or ratio and virtual energy (driver, 2026-12-02: "the fuel can be changed for a setup", reversing the 2026-12-01 "kept from the start"); a fuel capacity only where the definition gives it more than one position. The planned pit stops and each stop's fuel are not in the game's garage (driver, 2026-12-02): never a row of the builder, never set by it; a setup that has their lines keeps them as they are, and a new setup has none. A setting the start has that the definition lacks, or has at one position, is a readout of the start (its meter, no control, soft text). Per-run settings (the load: fuel, virtual energy) read like any other row (name `lmu-text-soft`, value `lmu-text`, the step count in its direction's colour), never take the change dot and are counted apart in the footer ("· 2 per-run values"); brake balance, the TC maps and the other cockpit adjustments are setup and count as setting changes (driver, 2026-12-03). No line under the sheet explains the per-run rows.
- **Tyre compounds:** picked per wheel from the car's axle list, the package's labels of the definition's front and rear compound settings (a wheel's stored position indexes its tyre set, not the list: position 0 reads Medium in one setup and Wet in another, so a wheel's compound is matched to a choice by its label, the wear prefix of "98% Medium" left out; a label no choice names stays until the driver picks one). The row is the sheet's square of the four tyres, front left and front right over rear left and rear right (driver, 2026-12-02: "the tyre dropdowns should stay in a square and on click we see the values"): each tyre is a shared Select whose trigger is the tyre indicator alone in a 24px round target (`size="indicator"`: no name, caption or chevron; aria-labels "Front left tyre compound" and so on). A click, or Enter, Space or Arrow Down, opens its list, the axle's compounds, each the indicator and the name, the one now ticked (a start compound the list lacks shows as it is, with nothing ticked); a wheel with no list is its indicator as a read-only readout in the same place. The row is 48px for the square. Each wheel on its own, Symmetric does not apply to compounds; the hover of a tyre is "Front left: Wet, was 98% Medium". A changed row adds "changed" after the square, its reset like the count of the other rows, the start's compounds in its hover and name ("Was front left Medium. Click to go back"); the compound is setup: a changed row takes the change dot and counts as one setting changed. A saved wheel carries the plain compound name. Where the track picks the compounds, the lists are the ones of the start's layout (a driven or saved start's; a setup file's start, which names no layout, has the car's base lists), with no control of their own; a save on another circuit refuses, by name and circuit, a picked compound that circuit's list lacks. While the package has no compound list for the car (today's package has none), the row is the start's square, "kept from the start", the reason on hover ("no tyre compound list for this car yet").
- **Symmetric:** one quiet switch in the heading with "Changes only" and "All settings", on as the start was. On, a per-wheel row reads front and rear and the right wheel follows the left; off, the four wheels step apart. Switching on when sides differ takes the left side's values for both (said in its hover). A row whose sides still read apart shows the four wheels.
- **A setting the saved setup lacks** (the Oreca 07's front third spring, which the telemetry does not carry) takes the car's default, its steps column reading a muted "default" with the hover "default, not from the source", until the driver touches it; then it is the driver's value and is saved.
- **Labels:** the package's own text where it has one; else the value written as this car's stored driven setups write that setting, learned from them and checked against every stored pair (at least two positions); when no way of writing gives the stored labels whole, the same check on the labels without one trailing bracketed part, and then every position reads the value alone (fuel's "8.0L (3.8 laps)", whose laps follow the recording's track, gives "46.0L" at every position; a start's own label stays until its value moves); else the label a stored setup showed there; else the bare place, "7 of 12". Never a guessed label.
- **Footer and saving:** held at the bottom of the window (sticky `lmu-card` bar, 16px radius, `lmu-rule` hairline, `shadow-xl`): the count of changed settings in mono, "Reset" (every value back to the start; the identity stays) and the primary "Save". On one of the driver's setups "Save" overwrites it, identity and values together in one request, and a secondary "Save as new" before it keeps another setup (its name must not be taken on that track: the server's name rule decides); on a new setup, or one based on a driven setup or a file, "Save" alone creates one of the driver's setups. No confirmation and no form: the name is already in the heading. Save is disabled with the reason on hover ("Name the setup first", "Nothing changed yet" for an unchanged setup of the driver's, values out of range), and while the name is empty that reason also shows in muted 11px text before the buttons. A server refusal (a name taken on the track, a compound the track lacks, a locked value of a fixed setup, a bad name) shows in the server's words as a loss alert beside the buttons. While saving the primary reads "Saving" with a spinner. A save opens the saved setup on the setups page.
- **Leaving with unsaved changes** (a value, Symmetric, the identity or the rule) asks once, in place in the footer ("Leave without saving? The changes are dropped." with Leave and Cancel), for any in-app link (the navigation bar, the page's Back link); reloading or closing the tab gets the browser's own question. The browser's Back button leaves without asking: the app's `BrowserRouter` cannot hold it (`useBlocker` needs a data router).
- **Upgrades:** none offered: the game picks the upgrade levels per track, so the builder shows the definition on its track.
- **Caveats in one muted line under the sheet:** the car's versions served by another definition (their ranges may differ).
- States: loading, error with retry, unknown setup, and a car with no definition ("No setup definition for this car", why, a way back).

### Stored Records (Settings)
What the app keeps (cached replays) reads as a log inside its panel. It follows the data table grammar, with no cards per item.
- **Scroll box table** (`settings/replays/ReplayCacheTable.tsx`): a capped height (448px) that scrolls inside the panel, between top and bottom hairlines with no side border. The 11px Table Header sticks to the top on `lmu-card`. Every column sorts, as every data table does (above). Pages of 200 follow the box. A column whose meaning is not obvious explains itself in a tooltip and to screen readers. The name column takes the free width and truncates in the middle of a long filename so its date and suffix stay readable, with the full name as a tooltip. Figures are right-aligned 12px mono, with a value ladder: counts and durations in white, sizes in soft white, dates in muted.
- **State words, not badges:** the source column reads "Archived" in semibold gain (the cache holds the only copy, which counts as a kept asset) or "On disk" in muted. The version reads muted, "v behind" in semibold warn while a re-decode is due, or "v · kept" muted for an archived replay that can't be decoded again.
- **Filter row:** the shared search field. Next to it are filter chips with a count in each (All, On disk, Archived, Outdated), and on the right a polite muted mono result line.

### Inputs / Fields
- **Style:** `lmu-bg` well, hairline border, 12px radius, 12–14px white text (mono for paths), an optional leading muted icon.
- **Focus:** the shared 2px `FOCUS_RING` outline alone (see Focus); the input hairline stays at its resting color so focus never draws a double border.
- **Selects:** see Dropdowns.
- **Field label and status** (`settings/PathField.tsx`): the 11px Field Label on the left, with one status on the right: "Detected" in gain with a check, "Not found" in warn with an alert, or, once the value is edited, muted "Changed, save to check" with a Reset link. A field the server rejects takes an `lmu-loss` border and the reason under it in loss with an icon, and the typed value is kept. 11px muted help text closes the field.
- **Search:** the shared `SearchField` (see Segmented Controls), in the settings side panel too; there a polite line under it counts the matches ("2 of 6 sections match").
- **Toolbar** (`SessionFilterParts.tsx`): two rows. Row one finds and orders (search, track select, sort, view mode); row two narrows (class, session type, toggles) and ends with a neutral "Clear filters" shown only while something narrows the list.

### Navigation
A sticky top bar: `lmu-card` at 75% opacity with a blur (the one sanctioned blur on chrome) and a hairline bottom border, laid out as a three-column grid with equal sides so the tabs sit on the page's true center line.
- **Brand:** a 40px red-tinted gauge tile (it deepens on hover; the wordmark never changes color) and the uppercase wordmark with "Lap Time" in red.
- **Tabs:** a group in an inset `lmu-bg` well with a 12px radius; tabs are 32px, 14px medium with a 16px icon. Active is solid red with white text; inactive is muted, lifting to `lmu-raised/60` on hover.
- **Status:** 32px chips and the refresh button in the same well, muted, lifting to white with an `lmu-rule` border on hover (never red). The sessions dot is gain when LMU results exist and warn when none do; while a scan runs the film icon pulses and the refresh icon spins in `lmu-info`.
- **Links:** titles that navigate (the circuit title) are native React Router links with a visible focus outline and keep the car-class context. A listed car's name (with its logo) is a link to its page, outside the class badge and never inside another control; any other car stays plain text.

### Dropdowns
One family for every control that opens a list or panel from a trigger (`common/dropdown/`). This section defines the maintained visual rules; the shared components and their tests define current behavior.
- **Trigger:** `lmu-bg` well, `lmu-border` hairline, 8px radius, 32px high with 10px side padding, 12px semibold white text. An optional leading muted icon and a muted caption ("Sort:", "History:") precede the value; one muted 14px chevron ends it. Hover and the open state lift the fill to `lmu-card` and the hairline to `lmu-rule`; red is kept for keyboard focus. Disabled text drops to `lmu-faint`; loading swaps the chevron for a spinner.
- **Filter-row trigger:** the same surface at 36px with a 12px radius and 12px side padding, level with the session search field: the sort and track dropdowns of the dashboard, Tracks and track-session filter rows.
- **Compact trigger:** the same surface at 24px and 11px text, only where a row cannot take 32px: trace title rows and the telemetry toolbar (preset, steering scale, Beaten rivals).
- **Panel:** opaque `lmu-card`, hairline, 8px radius, `shadow-xl`, 4px from the trigger, `animate-pop-in`. Option lists take a 4px inset; informational and settings panels (Info, Map layers, resolution) a 12–16px one. Lists cap at 288px with the thin dark scrollbar and keep the active option in view.
- **Options:** rows at least 32px high with 10px side padding and 12px text, `lmu-text-soft` at rest. Hover, the keyboard-active row and the selected row take the `lmu-raised` fill; the selected row is also white, semibold and carries a white check, so selection never rests on color alone. Multi-choice lists use native checkboxes instead of checks. Group captions are 10px uppercase muted. A trailing figure (a lap time, a channel count) is muted mono.
- **Type:** sans for names and words; mono only for times, speeds, counts and scale values.
- **Semantic color** stays on what it measures (gain times, invalid and traffic badges, the driver and lap flag icons, the native telemetry rate); the control chrome stays neutral.
- **Single choice is a `Select`,** never a native `<select>`: the list looks the same in every browser, escapes clipped toolbars and stays inside the open dialog or expanded map. Escape closes only the list.
- **Exceptions:** the map's Layers trigger stays a 28px icon button to match the map toolbar. The telemetry header's Info and the toolbar's sample-rate readout (100Hz) are quiet text buttons that open a popover, not dropdowns: no well, no chevron. A tyre of the setup builder's compound square is a Select with the 24px `indicator` trigger: the tyre indicator alone, round, no well or chevron, the `lmu-raised` lift on hover and while open. Their panels follow the family.

### Section Navigation
The table of contents beside a long page (`settings/SettingsSidebar.tsx`). Items are 12px medium text with a 16px icon, 8px × 12px padding and a 6px radius. Muted at rest, they lift to white over `lmu-card/60` on hover. The current section takes an `lmu-card` fill, white text, a 2px Pit Lane Red left edge and a red icon (`aria-current="location"`), which counts as a selection under the One Red Rule. A scrollspy tracks the section in view, and a click pins it until the scroll settles.

### Confirmations & Feedback
- **Inline confirm** (`settings/controls/InlineConfirm.tsx`): a destructive or irreversible action asks in place of the button that started it. The button swaps for a soft-white question ("Clear 42 parsed sessions?") and a secondary confirm and Cancel pair. Focus lands on Cancel, Escape cancels, and focus returns to the trigger. Confirms do not open a modal.
- **Feedback message** (`FeedbackMessage` in `settings/SettingsPanel.tsx`): the result of an action sits under its control as 12px semibold text with a 16px icon: gain with a check for success (`role="status"`), loss with an alert for failure (`role="alert"`). Long server messages wrap.
- **Setup banner:** when required folders are missing, a 12px-radius `lmu-card` strip over the page names them, with a warn icon and an underlined white link that jumps to the field to fix. It is not a red alert.
- **Change summaries:** counts of what an update did read as colored words: "+3 new" gain, "2 updated" warn, "1 removed" loss. In the list below, each row has a matching 10px colored label, the old value muted and struck through, an arrow, and the new value in white mono.

### Progress
Running work (`settings/replays/ReplayProgress.tsx`) sits in an `lmu-bg` well with an 8px radius and 16px padding: a 10px Label and a white mono count ("12 / 40"), then an 8px full-round track in `lmu-border/50` with an `lmu-info` fill, then the current file in 11px muted mono with its percent in info, and the stage in 10px muted sans. The bar shows only while work runs. At rest, one quiet muted line says what is left ("Replay upgrade: nothing to do.").

### Dialogs
Every dialog is `common/modal/Modal.tsx`: mounted on the body with `animate-fade-in` over a blurred 75% black scrim, above the page and the expanded replay, under dropdown lists. The panel is a `SectionCard` (setup, race strategy) or `MODAL_PANEL` (card fill, hairline, 16px radius), and its heading ends with the one close control (a 32px `IconButton`); there is no second Close button in a footer. A dialog whose height changes as it is used (the compare lap picker) sits at the top so its heading stays put. Opening focuses the first control, makes the background inert and locks scrolling; Tab stays inside; Escape (which never reaches the page's own shortcuts) and a click on the scrim close; closing restores focus, interaction and scrolling. In circuit information, an 18px semibold title and flat specification columns separated by rules; restrained cyan marks specifications and data provenance, timing-gate labels take the sector gold and timing blue, and corner names are plain wrapping text.

### Signed Differences
`src/utils/format/signedFormat.ts` prints every difference: `formatSigned(value, digits, unit)` gives `+0.426`, `−0.184` (the real minus sign) and `±0.000` for a value that reads zero at the digits shown. `signedTone` colours it from the printed value, so a difference that reads zero is never green or red: lower is better for times, gaps and costs, higher for speeds. A table with a noise band (the replay corner table's 1 km/h and 0.02 s) keeps its band and prints with the same signs. Signed measurements (g, yaw rate, steering) and text drawn into the 3D scene are not differences and keep their own forms.

### Async States
- **Loading:** skeletons and loading text pulse; a polite status region (`role="status"`) announces progress, completion and unavailable results.
- **Errors** (`common/LoadError.tsx`): a part that fails shows the server's message (`ApiError`) with "Try again" in its own place, and the rest of the page keeps working: a red notice when the part has nothing to show, an amber one when a refresh failed and the last answer stays on screen. A page that cannot load at all uses `MessageCard`. A failed action keeps its context and says so under it.
- **Loading data:** a part's request is `useRequest` (`src/api/useRequest.ts`): the answer, error and loading state belong to one request, `refresh` reloads it while keeping the answer shown, `keepPrevious` keeps the last answer while another request loads.
- **Empty:** centered muted text at 48px vertical padding inside the same panel shell (`common/layout/MessageCard.tsx`, also the shell of a page that failed to load or was not found), worded plainly ("only you so far", "of N drivers" below ten).
- **Session debrief:** the player’s driving habits and race strategy recap load independently below Session Summary. The main pane opens with the goal in one line (the pace badge of the level now, an arrow, the badge of the level above and the seconds to find in mono, "0.76 s to find"; the percent of the benchmark target on hover; green "top level" at the top), then the focus for the next session: 2 corners, one row each, beside a small map of the circuit (144px, the outline in faint, each focus corner's stretch drawn thick in light slate (text soft: no colour, as amber reads as a warning and gold as a best; chosen by the driver over white, teal and cyan) from its braking through every one of its turns and a short exit, with a dark pin at the turn the advice is at and a label outside the bend naming that turn, "T1", never a list number that could read as a turn: a dark tag with a grey outline and soft text, never gold or a filled colour, so the slate stays the corners' own; no map without the layout's geometry; the frame is fixed with room for the labels, so every circuit draws them at one size). Pointing anywhere in a corner's row, its details too, brings its stretch out on the map in full white and fades the other, its tag outlined lighter. A row is one corner as the analysis measures it: its first line is the corner's name in white as the link to telemetry (a sequence is named by all its turns, the bends taken flat after it too, so the advice's turn is always in its name: "Campus / Paul Frère, Blanchimont (T14–T17)"; the hover says which bends are flat), the stretch the map draws, with the corner's cost this session in mono on the right (last session → this one on hover) beside a small line of its last 5 sessions' costs (its end dot green when the cost came down by 0.05 s or more since last session, red only when it went up by 0.15 s or more, soft otherwise, so a progression never reads overly negative; the corner trends line follows the same colours; the cost alone without earlier sessions), so it never disagrees with "Last try". Its second line is the one thing to do, the line to take into the car, and it always names its turn, the one the map pins: in a sequence the advice is at a later turn than the first almost half the time (47% of 693 focus sequences on 23 layouts, 2026-12-14). It is the try, said with its turn ("Turn in 21 m earlier for T1", "Get closer to the inside at the apex of T2"), else the headline ("Carry 7 km/h more through T12"), then the speed it is for, "→ min 165 km/h (you 142)" (the target's minimum speed in mono, "exit" in place of "min" for a slow exit, never "apex": a chicane has no one apex; the driver's speed muted; no turn after it, the sentence says it). A Details toggle sits at the right. Details open in place under a left rule: the speeds, the driver's then the target's ("Min 96 → 100 km/h · Exit 148 → 154 km/h"), the kind of loss, the habit's gap then → now, what else was measured in muted text, the habit's name (a dotted underline says it explains itself on hover) with its share of laps, and "Compare vs" the earlier session. Corners that left the focus lately follow under "No longer in your top 2" (a muted heading: leaving is not fixing), each with its cost line. The driver compared with is "target", never a name. A place on the road is said in words ("a little closer", "closer", "much closer"), with its metres on hover; a focus row says the result of the last try under its second line as "Last try: … · the corner is 0.06 s quicker" or "· no gain in the corner yet". The arc and the grip only name the kind of loss; the advice is always something done or seen. A corner the driver pinned says "Your pick" with an Unpin text button; a corner whose cost sits above its recent level carries an amber "Slipping" tag. The side pane keeps the strategy recap and, in a race, its 3 biggest mistakes (a spin, an off, a hit; what counts on hover on the Mistakes heading), collapsed to keep the card short: the heading with their cost together in white mono on the right, then one line saying where they were in race order ("T1 twice, T3") with a Details toggle. Details open one line each under a left rule, the biggest first: the lap as the link to replay it against the usual one, where, what happened (its meaning on hover), "Lap 13 · T1 · hit the wall", its cost in white mono to a tenth on the right. The full strategy opens in a dialog.

### Telemetry Traces & Track Map (signature)

- **Fullscreen GPS HUD:** retain colored column headers for fast scanning (user preference, 2026-10-08): sky speed, green throttle, red brake, indigo steering, amber delta/G-force, cyan line separation and purple status. Use existing semantic tokens. This is an intentional exception to neutral ordinary labels; do not remove these colors in a polish pass.
- **Charts:** Recharts on the dark base with horizontal `CHART_COLORS.grid` gridlines only and `lmu-muted` axes; 2px traces with small unringed dots (the ring and a 4px point show only on hover); averages as a thinner dashed line of their series, or `lmu-muted` when they average several; an opaque tooltip marking each value with a short stroke of its line color over white text. Headings are short (Lap trends, Class positions, Tire wear, Fuel & energy); the metric controls carry the detail.
- **Dashboard recent form:** pace history uses a 96px `lmu-info` trace with a faint 5% area fill, no redundant trajectory label or endpoint dates (circuit, lap time, percentage and session time sit on point hover). The trend badge carries direction: green for improvement, neutral for slower or steady pace. A recent slowdown does not color the entire history as a loss or grade the driver's overall pace.
- **Series hues:** every series takes the hue it has elsewhere: sectors in `SECTOR_COLORS`, tyres in `WHEEL_CORNER_COLORS`, channels in `TELEMETRY_COLORS` (speed sky, baseline amber, throttle emerald, brake red, steering indigo), fuel and virtual energy as in the replay telemetry.
- **Positions chart:** you in red, the field in thin `lmu-muted` lines; hovering or focusing a legend name lifts that driver out in white.
- **Legend:** you first, then measured series, then averages; labels are `lmu-text-soft` native toggle buttons with `aria-pressed`, the swatch carrying the color.
- **Strips:** telemetry strip gridlines take the channel color dimmed, while scale labels stay `lmu-muted` at full strength (`TelemetryStaticTrace`).
- **Map:** road surface and boundaries in `MAP_COLORS` line work, racing lines colored by speed, pedal or lateral G; monospace labels obey the 10px floor.

### Telemetry Studio
- Telemetry header: track/layout leads, with primary and baseline driver/lap controls grouped beside it. Event, split, replay filename, duration and file size live in the Info disclosure; weather and temperatures stay visible under the track name. Back is the single page exit; playback groups rewind, play/pause and a speed dropdown. The lap dropdown sits between square previous/next buttons in the same well and hairline. Telemetry is a wide workspace designed for a minimum 1920px viewport.
- Telemetry charts, GPS map, HUD and corner phases share flat panes with compact toolbars and simple dividers, rather than nested cards. Trace and sector colors stay semantic. Toolbar sector times use sector 1 gold, sector 2 blue, and sector 3 teal only for session-best splits; other splits stay white. The toolbar lap time is gold only for the recorded personal-best replay/lap on the same layout and class, session-best blue otherwise, and white for ordinary laps; no Fastest Lap badge.
- Telemetry channels reserve a compact 24px title row: plain colored names at the left, legends and controls at the right. Below it, traces and scale ticks share one plotting area, filling its height with a 6px bottom inset. SVG viewBoxes match each channel’s actual numeric scale; speed ticks use the path’s computed maximum. Live readings appear only on the scrub cursor; status and source indicators remain beside the channel name. Scrub readouts keep one vertical position below the upper scale label throughout the lap, switching sides only near the right edge.
- The telemetry resolution popover uses flat fidelity statistics and explanatory text. Mode/source options use a shared neutral selected treatment; channel and source identity do not introduce saturated card fills.
- The telemetry preset editor uses flat channel rows, neutral selected presets and controls, and sans-serif UI copy. Color stays on channel identifiers and traces; category labels stay neutral. The apply button does not use telemetry blue as a primary action color. Compare-to-your-best is a neutral action, with gain colors reserved for measured gains.
- The telemetry preset dropdown follows the neutral editor selection treatment: white checkmarks, muted management links and a neutral edit action, with no telemetry-blue fills or borders.
- Telemetry drag controls use “Move cursor” and “Zoom range” under a quiet “Drag:” label. “Full lap” stays beside them, disabled at full view; it restores the range without resetting playback. A zoomed view shows its duration, with frame bounds in a tooltip.
- Fullscreen trace sector lines always appear when timing data is available in the visible range. Map Layers independently controls sector markers, turns and the start/finish line. Map sector markers use canonical layout gates or recorded replay crossings. Timing lap selectors sit over their data columns; the baseline has a direct remove action.
- The fullscreen trace uses inset 2px red top-corner marks for keyboard focus rather than an outer outline, keeping the indication visible at the viewport edge without enclosing the plotted data.
- Map sector badges sit outside the road edge with a screen-space gap that grows at overview zoom. A dashed connector preserves the exact timing cut. Sector labels move outward to avoid visible braking boards; the boards keep their canonical positions.
- Map Layers orders surfaces first (track, kerbs, runoff, pit lane), then timing/navigation (start/finish, sectors, turns, Pedal Points, centerline), then braking markers and their sub-options. Pedal Points appears here in both normal and fullscreen views, retaining one shared state; the mode bars only select coloring and overlays. Quiet dividers separate the groups and fit/reset actions.
- The timing panel has one header line: the collapse chevron fills the row-label column, then the lap selectors over their time columns. Without a baseline, the second column is a “+ Compare” secondary button, not a dropdown. While comparing, a dot in the lap’s map colour (primary blue, baseline amber) replaces the role words, which stay in the accessible name; the × to remove the comparison sits beside the baseline selector, leaving “Delta” over its values.
- The fullscreen map uses one exit control: the fullscreen toggle becomes × at the far right of the top-right toolbar. The zoom readout sits directly beside + and −. Escape remains available.
- Pedal legends, readouts and primary pedal-point markers use `TELEMETRY_COLORS.throttle` (green) and `.brake` (red), matching the traces and full-input map colors. The map's intensity gradients still convey pedal input; baseline pedal-point markers retain their lighter tints and dashed treatment.
- Resolution choices use semantic color sparingly: cyan Standard, green High, violet Full Raw; the selected source uses amber Native telemetry or cyan VCR. Selected options retain aria-pressed, with softly tinted backgrounds and borders. Raw and active sample figures reflect those roles.
- Under a corner's phase cards the lap view says what the corner analysis concludes there, in two parts with the same 10px bold muted uppercase label. With a baseline lap, “This lap vs baseline” first: one line per part of a turn where either lap loses time, the time in mono at the left (rose when the shown lap loses, green when it gains), where in muted text (“into T8”), then what the slower lap did in white with that lap as the subject (“This lap braked 12 m earlier”, “The baseline was 4 km/h slower at the slowest point”), the kind of loss in soft text and “Also:” with the other measures in muted text on its own line; a car close ahead or much longer ABS on the losing lap reads above the lines in soft amber. It describes two laps and never advises: no “Try:” there. Then “Your session vs target”: a small muted heading with the corner's cost a lap in mono on the right (and the neutral Focus corner tag, see Habit tags), the habit in white at 13px, the amber “Try:” line with the speed in mono, the kind of loss and what else was measured in soft and muted text, the habit's name with its share of laps, and a last line “This lap” with what the shown lap lost against the driver's usual in rose mono. It shows on the driver's own laps only; another driver's lap has no such block.
- Corner analysis uses “Lap analysis” without a baseline and “vs Baseline” when comparing. Selected rows and phase headings use neutral emphasis, with a red selected flag and small aqua/violet/teal phase icons for orientation. Measured gains/losses, track usage warnings and handling bands retain semantic colors; active overlay labels match their event colors on neutral backgrounds. Phase metrics appear once in the three-column breakdown, without a duplicate summary strip. The speed profile's apex marker is neutral.
- Ghost sync on the 2D and 3D map reads Distance, Time or From A in the map mode bar; V cycles it, and From A needs marker A, which X or the trace's Set A / Move A / Clear A control drops.

### Race Replay & Corner Card
- **Race mode** (`replay/race/`): every car of the session on one clock, at least 1480px wide and the full window high. The lap view's header without its lap controls (the driver picker follows a car), the 2D map or 3D view on `lmu-deep` in the middle, a standings tower on the right and a 56px playback bar along the bottom, both on `lmu-strip` behind a hairline.
- **Standings tower:** 11px uppercase muted column headers, then 12px rows: position in mono, a 4px bar and car number in the class hue, the name (extrabold for you, with a small red-tinted "You" tag), laps and gap in mono, a retirement in loss soft. A car in the pits or out of the race steps down to `lmu-faint` with its class hue at the `faded` step, never an opacity fade. Rows tint on hover to `lmu-card`; a double click follows the car and keeps the map on it. It refreshes at the pose rate (ten times a second of replay time), not every frame.
- **Playback bar:** 32px `lmu-card` play and Skip to start buttons, mono speed steps (the selected one on `lmu-card` in white, others muted), the session timeline with the followed car's lap ticks and incidents, and the clock in soft mono at the right. The incident picker jumps to just before the incident.
- **Corner card** (`replay/cornerCard/`): a 288 × 236px overlay under the map's minimap, `lmu-strip` at 95% with a hairline and a 12px radius. Two headline figures in 16px semibold mono (Time as elapsed / pass time, Min speed), each over its change against the car's usual in gain or loss mono ("vs usual" in muted sans). Below a hairline, Gain to find in loss mono with the corner's rank, Entry and Exit split in mono, and what the faster car does in two clamped lines. A compare lap swaps "usual" for that lap ("vs #7 L12"). Along the bottom, a 28px strip with one cell per lap against the usual (green faster, red slower, grey around it, dim when the lap does not count), the current lap outlined and a divider after each pit stop; a cell click goes to that pass. K shows or hides the card.

### Track Cards & Headers
- **Track card:** one panel shell with a 128px circuit outline in a left column beside the title (16px semibold), session metadata and timing columns on a fixed 3:2 grid; the personal best in gold with its xs pace badge, the theoretical time in soft white; sector splits in three equal left-aligned columns below; one divider above the car inventory, a wrapping line of neutral 11px names. "Last driven" sits under the counts when known. No trophies, no bordered chips.
- **Track header:** a 160px outline column (128px minimum height) spanning the full height beside the 30px title, the car-class selection top right, an optional car-model selection beneath, then the benchmark ladder. Summary cards below are 20px semibold mono values without icons.
- **Session header:** one meta line (session type chip, date, mode, duration, conditions as quiet text, a hue only for wet and rain) over the circuit title, which hovers without gold, then the ladder. Rules & Config and the driver picker sit on the right as one row of 32px controls.

### Car Cards & Headers
- **Car outline** (`vehicle/CarOutline.tsx`): the car's side view from the package, front to the right, drawn as line work like a track outline: no fill, no tile, the package's own non-scaling strokes (1.6px silhouette, 1.1px detail) in `currentColor`. Every outline shares one box in millimetres with the ground at its foot, so outlines drawn at one width keep the cars' real proportions (a GT3 stands taller than a Hypercar). It is decorative: the name beside it is the label.
- **Car card** (car list): the 96px `lmu-strip` picture slot of a car with an outline holds the brand logo and the outline as one centred pair, no rule between them (driver, 2026-12-01: "Without the border", then "Less space between"): the 48px brand logo, a 20px gap, then the outline at 224px wide (a 4-per-row card leaves the pair 28px a side) in `lmu-muted`, or `lmu-faint` for a car not driven yet. The name stands alone, no mark before it. A car without an outline keeps the 48px brand logo alone, centred in the whole slot.
- **Car header** (car page): the picture column widens from 160px to 320px for the outline at its full width, in the same roles (muted, faint when not driven); the brand logo becomes a 28px mark before the model, ahead of the class badge. Without an outline the column stays 160px with the 80px brand logo. The column keeps its 112px minimum height, so the header's height does not change.

### Circuit names
- **Short name everywhere:** any text that names a circuit layout shows its short name ("Bahrain Outer", "Le Mans", "Portimão"): cards, tables, lists, dropdown options and their chosen value, chips, chart tooltips and legends, session, lap, replay and comparison headers, notes, sentences, `aria-label`s and the tab title. Lists and dropdowns ordered by circuit sort by the short name, and search finds a circuit by it.
- **Full name in one place:** the circuit's own page. The track header shows the full name beside the circuit info button (no subtitle line), and the circuit info modal lists the short name among its facts.
- **Hover:** an element showing a short name carries the full name in its `title`; one whose `title` is already a sentence keeps the full name in it. Hover text anywhere else uses the short name.
- **Not circuit names:** benchmark sheet names shown as data in Settings, file names and paths, URL paths and query values (links keep the full name), the game's own track name on the live bar until the layout is identified, official corner names, and anything the server stores.
- **Mods:** a track the definitions do not know reads as its display name, and its page shows no short-name line or fact.
- **Source:** always `getCircuitSpecification(...).shortName` (`shared/domain/circuitDefinitions.ts`), from a layout key when the data has one, else venue and course; never a cut display string.

## Do's and Don'ts

### Do:
- **Do** set every comparable number in `font-mono` with its unit (The Readout Rule).
- **Do** use the semantic roles: `lmu-gain`, `lmu-loss`, `lmu-warn` (warning or uncertain), `lmu-info` (data), and gold/blue/teal for S1/S2/S3.
- **Do** take channel, map, wheel and opponent colors from `src/utils/themeColors.ts` by name.
- **Do** separate surfaces by tone and a `lmu-border` hairline.
- **Do** put a 10px uppercase tracked label above a bold readout for key figures.
- **Do** give every interactive control a visible `focus-visible` outline (2px, `lmu-accent-text`).
- **Do** mark inferred, estimated or partial values visibly (amber, an icon or wording). Never present them like measured values.
- **Do** show the server's error message with a way to try again, in the place that failed.
- **Do** confirm a destructive action inline, in place of its button, with Cancel focused; never with a modal.
- **Do** use `PRIMARY_BUTTON`, `SECONDARY_BUTTON` and `FOCUS_RING` from `common/buttonStyles.ts`; a disabled primary reads as a disabled secondary, it never fades the red.
- **Do** reuse the canonical pieces (`LapStatusBadge`, `PaceBadge`, `BenchmarkLadder`, `ReplayLaunchButton`, `common/controls/`, `common/table/`, `common/modal/`) instead of re-deriving them.

### Don't:
- **Don't** render any text below 10px.
- **Don't** add glass (`backdrop-blur`) to content panels, glow halos, blurred color blobs or gradient panels; blur is for the navbar and overlays only.
- **Don't** use Pit Lane Red as a panel fill or a decorative accent; it marks brand, identity and selection.
- **Don't** mark your own row or name in gold or amber; gold is P1 and personal bests, amber is the rival.
- **Don't** use raw Tailwind palette classes (`text-emerald-400`, `bg-slate-800`) or introduce a new hue for something that already has a role; add a role to `tailwind.config.js` first.
- **Don't** dim text with `opacity-*`; step down a text tier or use the `faded` step.
- **Don't** box every figure in its own tile, or add a second grid of benchmark targets beside the ladder.
- **Don't** add a light theme.
- **Don't** add web fonts; Segoe UI and Consolas are the rendered fonts, and the app loads nothing from a font CDN.
- **Don't** use emoji in the UI; stored tags that carry them are stripped where shown.
- **Don't** loop an animation that is not waiting on work, and don't scale, rotate or lift on hover (The Still Wall Rule).
