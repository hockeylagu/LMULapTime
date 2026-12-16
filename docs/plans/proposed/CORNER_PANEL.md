# Corner panel redesign

Ready for implementation, 2026-12-16. The driver finds a loss in the bottom sequence strip, selects it
and reads the highlighted telemetry. Help them decide what deserves attention and whether it repeats.
With one lap loaded, start with the driver's existing session focus and execution against usual.

Start with the [visual references](corner-panel.html). Open the file locally in a browser, with no server
or build. It contains the two overviews, five workflows and compact overlay. The examples illustrate
hierarchy and density. Only disclosures are interactive. Use this plan for behaviour and calculations,
including the partial-data rules. The [code map](../../CODE_MAP.md#corners-servercorners-shareddomaincorneranalysis-shareddomaincornersequences)
describes the existing implementation. Follow [AGENTS.md](../../../AGENTS.md) and existing
[design conventions](../../../DESIGN.md). This plan supersedes the old phase-card and coloured
history presentation for this work. The checklist below tracks future work.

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
| Race replay | Keep the compact map/3D overlay following the selected car. No full sidebar forced over the race. | Current pass vs that car's usual, traffic/incident marks, history and optional class gap. Expand on demand using the same views for that driver. |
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
  condition and separate wet and dry samples. In Consistency, exclusions affect the displayed spread
  and sample count only. Keep the usual line fixed. The chart consumes shared results without
  calculating a second median, spread or eligibility rule.
- With fewer than three eligible passes, keep selectable lap numbers and absolute times. Omit the
  reference line and deviations. Show spread from two eligible passes. With none measured, omit the chart.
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
| Select from strip, row, focus cue or map | Use the same selection, highlight the interval on map and traces, seek once to the sequence minimum as today, or entry if unmeasured. Keep the active tab. Preserve strip navigation with the sidebar closed. Map selection opens Corners. |
| Open a debrief, trend or leaderboard link | Resolve in the requested lap pair once ready, open Insight at the requested corner. Resolve an official turn to its containing sequence and retain the turn label. An invalid link leaves the overview with a short reason. |
| Click the selected sequence again, use All sequences or Escape | Clear the manual selection and range, restore overview scroll and keyboard focus. Do not seek. Escape dismisses an open dialog or fullscreen first. Closing the pane alone preserves selection. |
| Switch tabs, scrub or play | Keep manual selection until explicitly changed. Switching tabs never seeks. Without a selection, the sidebar stays on overview. Compact map/3D overlays follow playback. Manual selection takes priority in an open panel. Avoid simultaneous duplicate cards. |
| Change lap, driver or baseline | Keep tab. Re-resolve the primary selection by identity, including when adding/removing a baseline. Clear if the primary layout, class, grouping or boundaries no longer match. Incompatible baseline disables comparison only. Drop stale values immediately. |
| Pick a history pass | Keep sequence and tab. Change primary lap at that pass's entry, retaining the baseline. In race mode seek the session clock to that pass. A deliberate pass pick must win over the normal minimum-speed seek. |
| Race follow | Follow the current car and clock by default. Manual selection in expanded review holds that sequence. Return to follow explicitly or when changing followed car. Never transfer personal coaching to a rival. |
| Filter consistency | Scope exclusions to session, driver and conditions. Preserve them across tabs for that scope. Recompute only the filtered statistics, never session usual, focus, race history or target. |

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
| Where within a sequence? | Reuse the trace's phase intervals. For the compact split combine entry and rotation through the minimum, then exit. Only show for complete contiguous coverage that sums to the headline within rounding. Keep per-turn `cornerLapDifference` / `compareLapTurn` for the strongest measured observation and traffic/ABS notes. Never total those turn findings as the SQ delta. |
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

## Partial data

| Situation | Behaviour |
|---|---|
| Loading, unavailable or failed | Render ready sections independently. Show local loading status, the supplied unavailable reason or the API error with Retry. Ignore cancelled and stale requests. No previous lap's values during a switch. |
| Only one pass, or two | Show absolute time, available speeds and history. Say how many of three eligible passes are available for usual. Two allow spread. One allows no spread. Never show a zero delta for missing history. |
| No focus, rival, class reference or player evidence | Omit the corresponding section. Keep actual measurements. No player advice on another driver or dry coaching presented as wet advice. No qualifying loss means a quiet summary and the full list. |
| Missing baseline pass or incompatible boundaries | Keep the selected lap and valid measurements. Show why the requested comparison is unavailable, suppress that delta and its ranking. If both trajectories are compatible, a missing pass record alone only removes pass-based explanations. |
| Missing sequence map, geometry or replay | Use verified official turns if available. Without reliable placement keep the rest of telemetry usable and explain why corner navigation is unavailable. Recorded passes can still be reviewed without a linked trace. |
| Missing channels, flat turns, traffic or incidents | Omit unavailable detail, use a dash for missing table cells, retain measured zero. Say “No braking” only with evidence. Keep compromised passes inspectable and marked, with their eligibility unchanged. |

## Implementation checklist

Work in order. Check off a phase when its acceptance checks pass. Paths under the replay feature
are relative to [src/components/replay](../../../src/components/replay/). Use synthetic fixtures in
the matching test directories. No local game installation or personal replay belongs in the fixtures.

### 1. Establish the shared measurements

- [ ] Characterise the same lap pair and counted passes in `test/utils/cornerAnalysis.test.ts`,
  `test/utils/sessionDebrief.test.ts`, `test/components/replay/cornerCard/cornerInsight.test.ts` and
  `test/utils/consistency/cornerConsistency.test.ts`. Capture intentional differences in timing windows.
- [ ] Apply the ownership table above. Start with `inspector/useLapSegments.ts`, `cornerCard/cornerInsight.ts`,
  `analysis/useCornerConsistency.ts` and `src/components/leaderboard/debrief/loadLapDebrief.ts`.
  Share requests by scope, reuse trajectories, invalidate on map changes and load detailed evidence lazily.
- [ ] **Pass when** the same inputs produce identical pair rankings and deltas across consumers.
  Test 0.029/0.030 s, net gains with an entry loss, line wrap, initial straight, missing phases, changed
  grouping and resolution. Reconcile before display rounding. Verify no requests per row or per playback tick.

### 2. Coordinate selection

- [ ] Centralise selection in `inspector/ReplayInspectorContent.tsx`. Connect sidebar, strip, map,
  history and links to the same transitions. Separate selecting a location from requesting a seek.
- [ ] **Pass when** each event in the selection table has a regression test. Include selecting twice,
  Escape precedence, focus restoration, closed pane, late loads, changing baseline, class/layout changes
  and history seeking once to entry. Preserve the active tab across compatible changes.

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
  isolation, no duplicate overlays and no loss of map/3D controls. Run the existing lap and race card tests.

### 5. Verify and close

- [ ] Compare the five workflows with the gallery at 490 × 640 px, narrower resizable widths and
  288 px overlays. Verify no horizontal page overflow, clipped controls or obscured playback.
  Exercise each partial-data row and confirm no stale lap or driver appears during changes.
- [ ] Run `npm run lint`, `npm run build` and `npm test` with zero errors or warnings. If implementation
  affects API performance, follow the repository's before/after endpoint benchmark workflow.
- [ ] Update DESIGN and CODE_MAP for delivered behaviour. Move remaining real-replay checks to the
  [work queue](../README.md). Retire the plan and gallery together under the
  [documentation policy](../../DOCUMENTATION.md) once their continuing requirements are preserved.
