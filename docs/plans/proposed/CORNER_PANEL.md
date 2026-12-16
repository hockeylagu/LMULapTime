# Corner panel redesign

**Ready for independent validation, 2026-12-16. Use the [correction pass](#correction-pass) as the acceptance checklist.**
The driver finds a loss in the bottom sequence strip, selects it
and reads the highlighted telemetry. Help them decide what deserves attention and whether it repeats.
With one lap loaded, start with the driver's existing session focus and execution against usual.

Start with the [visual references](corner-panel.html). Open the file locally in a browser, with no server
or build. It contains the two overviews, five workflows and compact overlay. Match its layout,
hierarchy, density and default disclosure states. Only disclosures are interactive. Use this plan for behaviour and calculations,
including the partial-data rules. The [code map](../../CODE_MAP.md#corners-servercorners-shareddomaincorneranalysis-shareddomaincornersequences)
describes the existing implementation. Follow [AGENTS.md](../../../AGENTS.md) and existing
[design conventions](../../../DESIGN.md). This plan supersedes the old phase-card and coloured
history presentation for this work. Use production theme tokens, fonts and controls. The gallery's
sample data, inline styling and arithmetic are illustrative. Do not edit the gallery to match the build.

## Correction pass

Review the working tree including new files under `src/components/replay/corners/`.
The checkboxes below are for independent sign-off. Keep the gallery until the review is complete.
Run `npm test`, `npm run lint` and `npm run build`. For a focused check run
`npm test -- test/components/replay test/utils/cornerAnalysis.test.ts test/server/corners/sessionCornerPasses.test.ts`.
Verify playback in the application on a recorded session with a multi-turn sequence, a linked
baseline and traffic. Check both map and 3D. Component renders and stored pass checks alone
cannot verify cursor movement, keyboard focus or the full replay lifecycle.

### Visual deliverables in priority order

Use the matching gallery headings for each comparison. At 490 × 640 CSS pixels, count the tabs and
header inside the available height. Test with a desktop viewport so the real desktop breakpoints apply.

- [ ] **Consistency · Overview** — Replace the default sector grid, amber banners and repeated
  per-corner tables in `analysis/ConsistencyPanel.tsx`. Lead with Time spread, condition, included/eligible
  count and lap picker. Keep Sequences/Turns. Show one selectable row per segment with a neutral
  proportional bar, average and spread in seconds, descending by spread. With the gallery fixture,
  all eight rows and the collapsed Sector consistency control fit before scrolling. No variance
  percentages or per-input tables in the overview.
- [ ] **Consistency · Selected** — Replace the list with the selected segment, included count, shared
  history, best/median/slowest times with the fastest and slowest lap numbers, then three short rows
  for brake point, minimum speed and throttle variation. Use the same selected view in expanded race.
  Keep the exclusion control reachable even when the filter leaves fewer than two passes.
- [ ] **Technique · Picker** — In `corners/CornerTechniquePanel.tsx`, show one flat row per sequence,
  in track order, with official turns and a chevron. Remove the two-column button grid.
- [ ] **Technique · Selected** — Replace `CornerTechniqueDeck` here. Use full-width Entry, Rotation
  and Exit sections with aligned Measurement, primary lap, baseline driver/lap and Difference columns.
  Show brake point, turn-in and trail distance, then minimum speed, peak yaw and inside margin, then
  full throttle, exit speed and outside margin where measured. Use earlier/later for point differences.
  Show only Measurement and Value when alone. Include sequence identity and net delta when comparing.
  Collapse Timing and geometry. Never squeeze three phase cards side by side.
- [ ] **Single lap · Overview** and **Compare · Overview** — In `corners/CornerInsightOverview.tsx`,
  restore the lap/reference header. Show condition and sequence count when alone, baseline identity
  and whole-lap delta when comparing. Use flat rows separated by hairlines for the two focus cues
  (target cost in s/lap) or three biggest losses (no secondary advice). Show turn ranges and mark
  matching focus corners in both the shortlist and track-order list. Restore the focus legend, aligned
  time and signed delta columns and zero-centred bars sharing one scale. Gains extend left, losses
  right. Leave unavailable bars blank. Include the measured starting straight below the comparison list.
- [ ] **Single lap · Selected** and **Compare · Selected** — Use `CornerPanelHeader` and
  `CornerInsightSelected` to show All sequences, prominent SQ and turn range, lap/reference identity
  and a single focus mark where applicable. Both modes need adjacent sequence time and minimum speed
  with large mono values and their deltas underneath. Name the minimum's turn only when known.
  Single lap shows one concise session cue, speed comparison and frequency, history and collapsed
  class comparison. In Compare restore the proportional entry/exit bar and signed split. For mixed
  signs use a diverging bar around zero. Hide the bar when unreconciled. Show only the strongest
  measured observation by absolute time difference, track order on ties, plus relevant caveats.
  Reuse conclusion data without rendering every line, diagnosis and secondary cause. Keep focus
  and history collapsed with descriptive summaries. Omit empty disclosures.
- [ ] **Race · Expanded review** and **Map and 3D · Compact race overlay** — Give pass context
  its own row with the car ahead and measured gap when available, incident marks, condition and
  recorded pit/stint context. Never infer a stint from incomplete history. In the compact card keep
  the time, minimum, short context, chart and collapsed class detail legible at 288 px. Preserve
  playback controls and the existing overlay switch. Reuse the lap views for race detail where possible.
- [ ] **Every pass history** — In `cornerCard/CornerStrip.tsx`, stretch short series across the
  available plot width. At 490 px the 13-lap fixture fills the plot without scrolling. Restore
  Slower / Usual / Faster, the blue column highlight, outlined selected dot and lap number, and
  selected time, signed deviation and labelled spread below. Give the dot and number one hit area
  and keyboard action per lap. Keep long series scrollable and the compact chart readable. Apply
  the [shared chart rules](#shared-pass-history) everywhere.

### Functional corrections to verify

- [ ] Select by segment kind and stable identity. In Turns mode select the exact turn, including
  the second turn of a sequence. Use a matching turn-pass index for history. Do not use the first
  statistic matching the parent SQ or look up a turn ID in sequence data. Test equal numeric IDs.
- [ ] In lap and race Consistency, unknown current conditions must not default to dry. Keep measured
  absolute values while waiting for metadata. Require verified player identity and matching conditions
  before showing focus, session mistakes or coaching. Check wet laps, missing driver ordinals and rivals.
- [ ] Preserve overview scroll position and return keyboard focus to the invoking row when clearing
  a selection. Disable unavailable history jumps with an explanation. Do not fall back to a lap start.
- [ ] In expanded race review, selecting a row must open the corresponding detail and seek once
  to that pass. Clear a manual hold on driver changes, including A → B → A. Test missing passes,
  switching tabs, the Follow car action and shared cockpit/Technique loading.

### Evidence for independent review

- [ ] Replace tests that require the old default banners, full sector grid or permanent phase cards.
  Preserve coverage for the underlying calculations, filter, disclosures and navigation. Add tests for
  overview versus selected content, keyboard activation, empty states and the chart's point hit targets.
- [ ] Render **all ten** gallery states with production components and current CSS, using deterministic
  fixtures matching the gallery's eight sequences, 13 passes, focus cues and valid baseline. Include
  actual data for the focused player, comparison evidence and traffic. Verify the conditions that make
  those sections appear. Do not use empty hooks or copied mockup markup as proof of a populated state.
- [ ] Provide the reviewer with paired reference/current captures at the same scale, plus the fixture
  or reproducible launch steps, test commands and any known deviations. Check the 350 px lap panel,
  320 px race column and 288 px overlay separately for clipping. Keep captures out of Git. Identify
  synthetic renders separately from actual replay checks. Report unavailable checks explicitly.
- [ ] Stop at **ready for independent validation** after the implementation checks. Keep the plan,
  gallery and work queue entry in place. The reviewer will compare the rendered states and exercise
  the interaction and data rules before acceptance.

## Preserve during implementation

- Keep the bottom telemetry sequence strip's order, delta colours, timing, hover, selection and
  highlighting with the sidebar closed. The neutral chart replaces only the history of **one sequence
  across laps**. Do not recolour the strip of **different sequences on one lap**.
- Keep the map mounted when opening the pane. Preserve resizing, playback controls, trace zoom,
  pedal markers, map layers, 3D framing, looping, slow motion, race follow and the race clock.
  Keep the K shortcut and visibility preference for the compact overlay and its Usual/Compare
  switch when a comparison is loaded. In the panel, loading a baseline selects Compare automatically.
- Preserve existing URLs, lap pickers, deep links and return navigation. Keep lap exclusions,
  individual-turn inspection and the primary/baseline identity. Never change the baseline on a history click.
- Keep parsing, conditions, official timing, stored passes, replay workers and sequence-map construction
  intact. No new recording, schema, endpoint or runtime model is planned. Keep the existing coaching
  rules, threshold values, wording, target selection, focus pins and historical eligibility exceptions.
  The pair shortlist and Compare headline changes below are intentional presentation decisions.
- Do not redesign the debrief, leaderboard, trends or live dashboard. Reuse their existing calculations
  and links. Keep specialist channels available in telemetry. Do not restore the dense technical
  overview to compensate for omitted fields.

## What the driver sees

Keep the bottom sequence strip as the main way to find time and the telemetry traces as the evidence.
At the 490 × 640 px reference size, show the finding before any scrolling. Keep the resizable sidebar.
Allow a long sequence list to scroll with the tabs visible. Leave spare space when there is little to say.

| Context | Overview | Selected sequence |
|---|---|---|
| Insight, single lap | Up to two existing session focus cues, then track order with time and change vs usual | Time and minimum speed vs usual, any measured mistake, one relevant focus cue and pass history. Class comparison collapsed. |
| Insight, compare | Up to three biggest losses with focus marks, then track order with time and signed delta | Net sequence delta, entry/exit only when reconciled, one measured difference and any important caveat. Focus and history collapsed. |
| Race replay | Compact map/3D overlay follows the car. Expand in place of the standings tower. | Current pass vs that car's usual, traffic/incident marks, history and optional class gap. Expanded review offers all three tabs. |
| Consistency | Sequence spread in seconds, largest first, count and lap exclusions. Official turns optional. | Passes in lap order, best/median/slowest, spread of braking, minimum speed and throttle when available. Open a measured pass. Sector summary collapsed. |
| Technique | Short sequence picker, with a prompt to select one | Entry, rotation and exit for this sequence. Show a few measured inputs per phase, with the loaded baseline if present. Single lap shows absolute values. Keep specialist measurements in telemetry. |

Keep SQ labels alongside official turns. Show the exact turn on every coaching cue. A sequence minimum
and a minimum at T2 need separate labels. The initial straight contributes to lap accounting, never to
the corner ranking. No second speed graph, full-lap technical grid, automatic coaching from a single
comparison, or new scoring model. Cross-session progress and pin management stay on Corner Trends.

## Shared pass history

Design selected 2026-12-16. Replace the coloured lap tiles in `CornerStrip` with **one shared deviation
chart** for the corner panel (Insight and selected Consistency), map and 3D Corner Insight in both lap
and race replay. This is one corner across laps. Keep the bottom telemetry strip for navigating different
sequences within one lap unchanged.

- Plot lap numbers in chronological order. Draw a thin neutral stem and dot for each measured pass
  from a dashed **Usual** line. Slower passes rise above it, faster passes fall below it. Use a linear
  seconds scale with the same distance per second in both directions. Keep the scale stable when
  picking another lap in the same series. Label the directions and show a measured zero on the line.
- Use muted grey for the series. Only the selected or followed lap gets blue, an outlined dot and a
  highlighted lap number. No red/green tiles or speed legend. Keep pit-stop dividers and distinguish
  excluded passes with hollow, dim marks. Make traffic, contact and exclusion reasons available on
  hover and keyboard focus. Missing measurements leave gaps.
- Show the usual time, selected lap number, pass time, signed difference from usual and time spread
  (standard deviation) in seconds. Keep the same reference even when the headline compares two laps.
  Use the driver's existing condition-matched pass history and median from Corner Insight. Label the
  condition and separate wet and dry samples. In Consistency, use the filtered spread and sample
  count. Keep the usual line and individual pass deviations fixed. The chart consumes shared results without
  calculating a second median, spread or eligibility rule.
- With fewer than three eligible passes, keep selectable lap numbers and absolute times. Omit the
  reference line and deviations. Show spread from two eligible passes. With none measured, omit the chart.
  This threshold uses the unfiltered eligible set for usual and the active sample set for spread.
- Fit the full chart in the panel. In the current 288 px map/3D card, use the same chart with fewer
  tick labels and a compact readout. Allow the card to grow beyond its current 236 px height as needed.
  Keep the selected lap visible, preserve access to every lap on long stints and avoid covering playback
  controls. Picking a point follows the history navigation rule below.

## Selection and playback

One selection owner per replay workspace. Store the active tab separately from the selection and playback cursor.
Identify a sequence by resolved layout, class, segment kind and ordered official turn IDs in the current map.
Validate boundaries on map refresh. SQ number, car slot and lap number alone are unsafe across sessions.

| Event | Result |
|---|---|
| Open Corners | Insight overview unless a valid explicit corner link or existing selection is present. No automatic pick of the biggest loss. |
| Select from strip, row, focus cue or map | Highlight the interval on map and traces. Issue one seek using the destination rules below. Keep the active tab. Strip navigation works without opening the sidebar. Map selection opens Corners. |
| Open a debrief, trend or leaderboard link | Resolve in the requested lap pair once ready, open Insight at the requested corner. Resolve an official turn to its containing sequence and retain the turn label. An invalid link leaves the overview with a short reason. |
| Click the selected sequence again, use All sequences or clear with Escape | Clear the manual selection and range, restore overview scroll and keyboard focus. Do not seek. Closing the pane alone preserves the tab and selection. |
| Switch tabs, scrub or play | Keep manual selection until explicitly changed. Switching tabs never seeks. Without a selection, the sidebar stays on overview. Compact map/3D overlays follow playback. Manual selection takes priority in an open panel. Avoid simultaneous duplicate cards. |
| Change lap, driver or baseline | Keep tab. Re-resolve the primary selection by identity, including when adding/removing a baseline. Clear if the primary layout, class, grouping or boundaries no longer match. Incompatible baseline disables comparison only. Drop stale values immediately. |
| Pick a history pass | Keep sequence and tab. Change primary lap at that pass's entry, retaining the baseline. In race mode seek the session clock to the pass entry. A deliberate pass pick overrides every automatic seek. |
| Race follow | Follow the current car and clock by default. Manual selection in expanded review holds that sequence. Return to follow explicitly or when changing followed car. Never transfer personal coaching to a rival. |
| Filter consistency | Scope exclusions to session, driver and conditions. Preserve them across tabs for that scope. Recompute only the filtered statistics, never session usual, focus, race history or target. |

### Navigation contract

- Extend `src/utils/telemetryCompareLink.ts` and `ReplayInspectorPage.tsx` together. Keep `corner` as
  the one-based index into the resolved primary layout's corner list. Add optional `turnId` for an
  official placed turn's **internal ID**, including zero. Never derive it from the displayed T number.
  Emit both when the debrief, trends or leaderboard knows the exact turn, otherwise emit only the
  index. Remove stale parameters when building a link. Preserve unrelated query and return state.
- Accept only one value per supplied key, all decimal digits, safe integers, `corner >= 1` and
  `turnId >= 0`. Reject malformed values. Resolve a supplied turn first against the primary layout and
  class. Its unique containing sequence wins over a stale index after regrouping. With official turns
  only, select the turn itself. Never guess from the index if the requested turn is missing or ambiguous.
  Index-only links must be in range. Invalid requests end at the overview with a reason and no seek.
- Resolve a link once after primary placement and comparison loading settle. A failed, removed or
  incompatible baseline must release the pending request. Open the valid primary selection with a
  comparison-unavailable message and retain Retry for load errors. Missing primary placement ends
  the request with its own reason. A manual selection or new navigation cancels any pending link.

### One seek and one Escape action

- The selection owner decides whether to seek. Remove unconditional jump calls from
  `TelemetryCornerStrip` and table/shortcut handlers, and the close-time clear in `ReplayInspectorSidebar`.
  Pass the resolved primary `layoutKey` through `ReplayInspectorModalBody` to the sidebar and map.
- A history pick lands at recorded entry, including in 3D. Convert the replay clock to the destination
  lap clock once. Keep the intent until the correct lap is ready. A missing destination disables the
  jump with a reason. A later request supersedes it.
- A new explicit corner pick in the active lap 3D view uses `cornerFocusRange` (the existing lead-in
  before braking, bounded by entry). Other lap picks use the primary minimum, falling back to entry.
  Expanded race picks use the followed car's pass entry on the current lap when available.
  Rebinding a selection, changing a baseline or camera, or opening a tab never initiates a seek.
  Separate `useCornerFocus` framing, marks and loop updates from seeking. A changed stretch must not
  override a requested landing or cause a second seek. Preserve subsequent loop playback.
- Handle Escape once, in order, skipping inactive states. Dismiss the top dialog/menu, cancel a drag
  or pan, exit fullscreen, clear marker A in the active telemetry scope, clear manual corner selection,
  then fall through to existing replay navigation. Coordinate `useReplayKeys` and
  `useTelemetryStripInteraction` so registration order cannot trigger two actions.

### Race and overlay ownership

- In `race/RaceReplayView.tsx`, expand from the compact card into the right column instead of
  `RaceStandingsTower`. Use the 490 px reference width where space allows, shrinking to the tower's
  320 px width on narrower layouts. Keep the scene, clock, HUD, playback bar and header driver picker
  mounted. Collapse restores standings and follow without moving time. With no car, prompt to follow one.
- Expanded review follows the current pass until a manual pick holds a sequence. Offer **Follow car**
  to release it. A hold keeps the sequence while the clock determines the lap. If the lap has no
  matching pass, show unavailable instead of substituting a nearby lap. A new followed car clears
  the hold and stale measurements. Keep the active tab.
  Insight and Consistency use recorded passes. Only Technique requests the followed lap's trajectory
  for analysis. Reuse the lap resolution and cancellable VCR loading in `view3d/race/useRaceCockpitLap.ts`.
  Share matching cockpit data by session, slot, driver/lap ordinals, source and resolution. Do not
  fetch cockpit extras for Technique. On failure keep pass views available and allow a local retry.
- Render one visible insight at a time. Suppress embedded 3D's compact card while the pane is visible,
  even above 640 px. Keep the existing narrow-scene guard. Fullscreen map/3D may show the compact
  card when the pane is out of view. Suppress both race overlays during expanded review. Keep one
  active K handler and preserve the saved card preference through suppression.

## One calculation for each question

Identical inputs, measurement window and reference must produce the same result everywhere. Share the
actual function and its typed result, including source, scope, units, sample count and availability.
Views select, format and navigate. They must not subtract rounded display values or reimplement thresholds.
Keep server-owned analysis on the server. Move genuinely shared pure math from components to
`shared/domain/` and keep trajectory-only work in `src/utils/`. Import the defining modules directly.

| Question | Calculation owner and consumers |
|---|---|
| Which corner? | Resolve the exact layout with `getCircuitSpecification`. Use `loadLayoutCorners` / `placedLayoutCorners` and the class sequence map for all placements, labels and links. Official turns are the existing fallback without a sequence map. Invalidate all dependent selections and caches on map changes. |
| Where did this lap gain time against another? | `computeLapSegmentComparisons` in `src/utils/cornerAnalysis/segmentComparisons.ts` uses the same cumulative trace as telemetry. Feed one lap-pair result to strip, panel, lap map/3D Compare and leaderboard. Replace the overlay's independent pass subtraction for this headline. Include the initial straight in reconciliation. Keep official lap times authoritative. |
| Which losses lead? | Use the leaderboard's `rankDebriefCorners` with the same pair-only inputs, `comparisonConfidence`, limit and minimum loss on every pair shortlist. Retire the table's separate 0.08 s cutoff in favour of the existing 0.03 s rule. Keep all measured segments in track order below. Session focus has its own ranking. |
| Where within a sequence? | Read entry-to-minimum and minimum-to-exit directly from the unrounded trace. Show only complete reconciled splits. Keep per-turn `cornerLapDifference` / `compareLapTurn` for the strongest measured observation and traffic/ABS notes. Never total those turn findings as the SQ delta. |
| What was measured on this pass? | `fetchSessionSequencePasses` for SQ and `fetchSessionCornerPasses` for official turns. Use `passSec`, `toApexSec`, `fromApexSec` in `turnUsual.ts` for recorded durations. Reuse `indexCornerInsight`, `lapInsightAt` and `cornerInsightAt` for usual, pass history, best and same-session class gap in panel, map, 3D and race. Compare mode uses the lap pair above. |
| What counts as usual? | Extract the existing `lapCounts` and condition grouping from `cornerInsight.ts` for reuse with `COUNTS_IN_CORNERS`, parser flags and shared `median`. Exclude lap one, invalid and pit/out laps and excluded reasons. Retain marked traffic as the existing corner policy specifies. Require three eligible passes per metric for a replay usual, within driver, session, segment and conditions. Class gap compares eligible usuals in the same class and session only. |
| How repeatable? | Reuse `useCornerConsistency`, `passMetrics`, `computeCornerConsistencyStats` and `computeMetricStat`. Population standard deviation in seconds, at least two eligible samples per metric, ties in track order. Reuse this spread in Insight for the identical sample set. Label mean and median distinctly. Fastest/slowest details use those exact passes, leaving missing channels empty. |
| What should I practise? | Reuse `fetchSessionCornerAnalysis`, `analyzeCorners`, `habitFocus`, `cornerConclusion` and debrief wording. The same player, session and turn must yield the same focus, pin, target cost, cue and mistake as the debrief. Preserve race one-offs separately. Use `readCornerTrends` for historical points and references. No page chooses a new target. |
| What inputs changed? | Use the existing segment measurements for lap Technique, 3D driving marks and leaderboard evidence. Use recorded pass metrics for pass distributions. Distinguish brake location on track from distance before each pass's own minimum. Use `lapGapM` for wrapped station differences. Keep the shared signed formatter and noise bands. |

**Important boundary.** A recorded sequence pass, the trace interval and the coaching engine's sum
of representative official turns can cover different stretches. Replay usual is condition-specific.
Coaching uses its existing dry eligible turns and historical trends have qualifying and long-layout
exceptions. Share primitives and eligibility policies where identical, preserve these scopes and label
them. Never substitute a class gap for a target cost, a session median for a loaded baseline, or a
sequence minimum for a turn cue. If the same named measure still disagrees, resolve the discrepancy
in its owner before rollout.

### Precision and physical distances

- Start at `computeLapComparisons` in `src/utils/replayComparison.ts`. It currently rounds both the
  finish-line delta and intermediate samples to milliseconds. Keep the raw values from the existing
  interpolation, with the same start/finish anchors. Feed that one series to telemetry and segmentation.
  Preserve displayed precision and explicit start-line zero. Do not turn an invalid interval into
  evidence for a zero loss. In `src/utils/sessionDebrief.ts`, rank on unrounded loss and priority.
  The 0.030 s threshold includes equality. A 0.0296 s loss may display as +0.030 s in track order
  but does not qualify for the shortlist. Test this distinction on every consumer.
- In `segmentComparisons.ts` retain the original interval boundaries and cumulative trace values
  until reconciliation. Account for every uncovered interval, including initial, intermediate and
  trailing straights shorter than `MIN_STRAIGHT_LENGTH_M` (5 m). Keep these short intervals out of
  the visible strip and shortlist. Include their contribution in the total exactly once. Never assign
  residual time to a neighbouring corner. Use the trace endpoint difference for the comparison total.
- Subtract trace values at the start, primary minimum and end directly. Do not add rounded entry
  and rotation values. Reconcile continuous intervals at full precision (absolute tolerance 0.000001 s).
  Suppress the split for a missing minimum, gaps, overlaps or failed reconciliation. Round only for
  display. A 0.001 s difference between independently displayed terms is acceptable. Apply the
  leaderboard threshold to the same raw delta everywhere, then format with the shared formatter.
- Test the seam before changing distance math. `server/corners/cornerPasses.ts` stores distances
  relative to an unwrapped lap, which can include negative values. Preserve signed subtraction on
  a continuous axis. Use `lapGapM` for cyclic station differences after aligning origins. Never wrap
  an elapsed time. Test both sides of the line and ordinary mid-lap measurements.

### Shared data, sample isolation and refresh

1. Use the resolved primary `LayoutCorners.kind` for the default pass request. If the class has no
   sequence map, explicitly request official turns and turn passes, even if a different class in the
   same replay has sequences. Label the fallback as turns. Respect an explicit Turns choice in
   Consistency. A network error or pending rebuild is not evidence that a map is absent.
2. Reuse an in-flight or loaded all-car response for matching session, segment kind and map generation.
   Use a scoped request when only that driver is needed and no compatible response exists. Never
   use a driver-only result as the field. Before `computeCornerConsistencyStats`, resolve the driver's
   slot through the session roster and restrict passes, lap metadata and contacts to that slot and
   the relevant class map. Match segment membership and the selected condition. A slot of zero is
   valid. Never select the first returned car or join the field on lap number alone. Keep other cars
   separate for traffic labels and same-class comparisons.
3. Build **eligible** samples from the shared corner rule. Keep traffic when allowed and retain
   `nonRepresentativeReason` plus pass marks for explanatory text. Exclude the opposite condition
   from chart points and aggregates. A missing lap record cannot qualify as dry. Keep same-condition
   excluded passes inspectable. Use the existing population standard deviation from two values,
   independent of the three-value usual gate. Add a median to the statistic using the shared helper.
4. Build **included** samples by subtracting the user's exclusions from eligible samples. Replace
   the blanket reason exclusion in `useConsistencyLapSelection` for corners. Key manual choices by
   session, driver and condition. Re-inclusion restores only eligible passes. Filtered spread, ranking,
   counts and best/median/slowest use included samples. The chart line, signed deviations and scale
   stay tied to the original series. Preserve the separate sector/lap pace policy. No filtered set
   feeds coaching or class comparisons.
5. Select fastest and slowest passes by time, earliest lap on ties. Return nullable channel values
   for those passes. Remove the unrelated extrema fallback from `applyTimeRelativeBestWorst`. Calculate
   per-metric spread and count from present measurements only. A missing value stays missing.
6. On `onSequenceMapsChanged`, advance a shared generation, evict affected cached results and
   notify mounted consumers including `useLapSegments`, `useCornerInsightIndex`, consistency and
   conclusions. Reload layout and pass data together. Cancel or discard stale resolutions, including
   writes to the cache. Old cleanup must never delete a newer pending request. Revalidate the held
   selection against the new map before displaying it. A blank/loading state must not trigger a seek.

## Partial data

| Situation | Behaviour |
|---|---|
| Loading, unavailable or failed | Render ready sections independently. Show local loading status, the supplied unavailable reason or the API error with Retry. Ignore cancelled and stale requests. No previous lap's values during a switch. |
| Only one pass, or two | Show absolute time, available speeds and history. Say how many of three eligible passes are available for usual. Two allow spread. One allows no spread. Never show a zero delta for missing history. |
| No focus, rival, class reference or player evidence | Omit the corresponding section. Keep actual measurements. No player advice on another driver or dry coaching presented as wet advice. No qualifying loss means a quiet summary and the full list. |
| Baseline fails or is incompatible | Compute primary-only segments for navigation. Suppress pair deltas, shortlist and comparison cues, explain why and allow retry or removal. Never display a self-comparison as a zero gap. |
| Compatible trajectories but missing pass record | Keep the trace delta and ranking. Omit unavailable pass-based evidence only. |
| Missing sequence map, geometry or replay | Use verified official turns if available. Without reliable placement keep the rest of telemetry usable and explain why corner navigation is unavailable. Recorded passes can still be reviewed without a linked trace. |
| Missing channels, flat turns, traffic or incidents | Omit unavailable detail, use a dash for missing table cells, retain measured zero. Say “No braking” only with evidence. Keep compromised passes inspectable and marked, with their eligibility unchanged. |

## Implementation checklist

Work in order. Check off a phase when its acceptance checks pass. Paths under the replay feature
are relative to [src/components/replay](../../../src/components/replay/). Use synthetic fixtures in
the matching test directories. No local game installation or personal replay belongs in the fixtures.

### 0. Lock the integration contracts

- [ ] Add failing tests for the navigation and race rules before changing the existing wiring.
  Cover a legacy index, turn ID zero, valid turn with stale index, ambiguous membership, malformed,
  duplicate and out-of-range parameters, missing placement and failed or removed baseline.
- [ ] **Pass when** the tests distinguish a deliberate history entry from a minimum or 3D lead-in,
  require one action per Escape, and cover expand/collapse with the same race clock. The expected
  outcomes are fixed above. Make these tests green in phases 2 and 4.

### 1. Establish the shared measurements

- [ ] Characterise the same lap pair and counted passes in `test/utils/cornerAnalysis.test.ts`,
  `test/utils/sessionDebrief.test.ts`, `test/components/replay/cornerCard/cornerInsight.test.ts` and
  `test/utils/consistency/cornerConsistency.test.ts`. Capture intentional differences in timing windows.
- [ ] Apply the ownership table above. Start with `inspector/useLapSegments.ts`, `cornerCard/cornerInsight.ts`,
  `analysis/useCornerConsistency.ts` and `src/components/leaderboard/debrief/loadLapDebrief.ts`.
  Share requests by scope, reuse trajectories, invalidate on map changes and load detailed evidence lazily.
- [ ] **Pass when** the same inputs produce identical pair rankings and deltas across consumers.
  Test 0.029, 0.0296 and 0.030 s, a 4 m hidden straight, entry loss with net gain, seam distances,
  rounding drift, missing phases and resolution changes. Verify no requests per row or playback tick.
- [ ] **Isolation checks** include two cars with identical lap and segment numbers, two classes with
  only one mapped, wet/dry transitions, traffic, null channels on the fastest pass and a late response
  after a map rebuild. Verify actual refresh while mounted and no stale cache on remount.

### 2. Coordinate selection

- [ ] Centralise selection in `inspector/ReplayInspectorContent.tsx`. Connect sidebar, strip, map,
  history and links to the same transitions. Separate selecting a location from requesting a seek.
- [ ] **Pass when** each event in the selection table has a regression test. Include selecting twice,
  Escape precedence, focus restoration, closed pane, late loads, changing baseline, class/layout changes
  and history seeking once to entry. Preserve the active tab across compatible changes. Verify
  `useCornerFocus` never overrides a history seek after the destination trajectory loads.

### 3. Deliver Insight and the shared history

- [ ] Replace the default `analysis/CornerSpeedTable.tsx` and `analysis/CornerApexChart.tsx` composition
  in `inspector/ReplayInspectorSidebar.tsx`. Reuse `analysis/conclusion/` for evidence and coaching.
  Retire unused presentation components only after checking their other callers.
- [ ] Build one responsive history component at the existing `cornerCard/CornerStrip.tsx` boundary.
  Use it in Insight, both modes of `CornerInsightCard.tsx` and selected Consistency. Keep the active
  point in view with horizontal navigation on long stints. Never aggregate away selectable laps.
- [ ] **Pass when** opening both overviews, selecting a sequence, switching references and returning
  preserve the intended context. Check focus and cost against the debrief. Test zero through three
  passes, a flat series, outliers, wet/dry, stopped or excluded passes, missing metrics and retry.

### 4. Deliver Consistency, Technique and race integration

- [ ] Adapt `analysis/ConsistencyPanel.tsx` and the lap selector. Build the short Technique picker
  and selected measurement rows. Use absolute measurements without a baseline, including for a rival.
- [ ] Connect `cornerCard/LapCornerCard.tsx` and `cornerCard/RaceCornerCard.tsx` to the same chart.
  Provide an explicit expand/collapse action on the race card. Expanded review follows the current
  car until manual selection. Collapsing returns to follow without resetting playback.
- [ ] **Pass when** an identical fixture has the same deviations and unfiltered spread in all views.
  Check filtering leaves usual unchanged, pit separators, keyboard picks, race clock seeks, rival
  isolation, no duplicate overlays and no loss of map/3D controls. Test embedded 3D above 640 px,
  fullscreen, race tower restoration, cockpit request sharing, failed Technique loading and switching
  drivers mid-request. Run the existing lap and race card tests.

### 5. Implementation checks and independent acceptance

- [ ] Compare the five workflows with the gallery at 490 × 640 px, narrower resizable widths and
  288 px overlays. Verify no horizontal page overflow, clipped controls or obscured playback.
  Exercise each partial-data row and confirm no stale lap or driver appears during changes.
- [ ] Run `npm run lint`, `npm run build` and `npm test` with zero errors or warnings. If implementation
  affects API performance, follow the repository's before/after endpoint benchmark workflow.
- [ ] Update DESIGN and CODE_MAP for verified behaviour. Remove conflicting descriptions of the old
  phase cards and coloured pass strip. Hand off the [review evidence](#evidence-for-independent-review).
- [ ] **Reviewer only, after independent validation** — Record remaining real-replay checks in the
  [work queue](../README.md). Retire the plan and gallery together under the
  [documentation policy](../../DOCUMENTATION.md) once accepted and continuing requirements are preserved.
