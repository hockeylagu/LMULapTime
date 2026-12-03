# Work queue

Reviewed 2026-10-25 against source, Git and existing observations; no new real-game acceptance was run.
Current implementation belongs in [CODE_MAP](../CODE_MAP.md), not in completed delivery plans.

## Corner analysis and trends

Delivered 2026-11-20: the corner analysis engine (`shared/domain/cornerAnalysis/`: habits against the layout's target,
mistakes against the driver's own usual), the debrief's driving habits and the track page's corner trends. Delivered
2026-11-21 (`031d193a`, plan retired): the habit focus. That is 2 focus corners per layout and car, kept stable from
session to session, measured against a fixed target. It comes with the goal (the next pace level of the Reference
Benchmarks), pins, the reworked engine (only measures that pass `tools/analysis/habitOutcomeCheck.ts` headline) and
the lap view's corner conclusion. Rules, thresholds and their validation sit in the module comments (`habitRules.ts`,
`habitFocus.ts`, `paceGoal.ts`, `cornerPasses.ts`); ownership in [CODE_MAP](../CODE_MAP.md). Open:

- **Drive with it first (driver, 2026-11-21):** nothing more is built until the driver has driven with the focus. Then,
  each on the driver's go:
  - the line on the map for a focus corner: both usual laps between the white lines, coloured by speed, with each
    slowest point's km/h and arc;
  - the target's minimum speed as the live corner speed panel's REF at a focus corner;
  - own potential on the goal line;
  - an exit grip cause;
  - new mistake causes.
- **Ways in to corner trends:** "History here" on the corner card and on the Consistency panel's sequence rows,
  opening the track page on that corner.
- **Engine details still open:**
  - A lap braking more than 60 m before the target (`BRAKE_GAP_MAX_M`) does not count toward "half the laps", so a usual
    54 m early can stay unnamed (Le Mans LMP3, second Mulsanne chicane).
  - "Lift, don't brake" is too rare to check (4 pairs), kept on the driver's answer.
  - "Closer to the inside" is weak on the outcome check (63% / 41%).
  - Exit-only habits ("Losing N km/h out of T2", the apex level) are shown but never picked.
  - The arc is not measured on 21% of focus rows.
- **Accepted for now, to look at again if they bite:**
  - The target counts only sessions with 3 clean laps, so a fast one-lap qualifying is left out.
  - A target with 2 or 3 counted laps gives a noisier usual.
  - Two pins on corners that stopped costing time hide the automatic pick.
  - "Less grip used" is said against a target in another car.
  - "Entry speed lower" points at the turn before.
- **Rule idea (driver, 2026-11-20), needing a fresh blind held-out set:** a gearing check (speed per gear) before gear
  advice. Habits against the quickest driver in the driver's own car were decided against the same day: the class
  fastest stays the target.
- **Road use** (where the car sits between the white lines): road position alone does not carry the time (measured
  2026-11-20), so it is drawn on the map and is no advice line. The arc radius and the sideways g at the slowest point
  pass the check and become the cause under "minimum speed lower". 13 of 34 layouts have 1 or 2 turns with an odd road
  edge, fixed in the track pipeline when a turn matters.

## Live dashboard and learning

Capture, learning lifecycle and the dashboard are implemented. [Live capture format](../LIVE_CAPTURE_FORMAT.md)
owns channels, schema, clocks, recording ownership and correction gates; it supersedes old inventories.
Tyre crossover is locally implemented (wetness-step rule, race plan/MFD, garage check and demo scenarios;
rule in `shared/domain/live/liveTyreCrossover.ts`). Voice integration remains in the voice proposal.
Confirm Slightly wet = 0.125 and the game's tyre-message timing in the next wet race; compare advice and actual
stops/lap times using the race-review skill. Thresholds change only when several races agree.

Keep these outstanding checks separate from implementation status:

- Drive a normal practice/qualifying/race weekend; check session transitions, pause/garage/timing-line
  behavior, HUD/sector agreement, genuine service/refuel/tyre changes and replay isolation.
- Check the passive page from the seat on the 27-inch 1440p display at 50+ inches, including pit
  instructions, class-relevant fuel/VE targets and the full-width pedal trace. Exercise wet-track and
  online forecast states; unobserved states remain untested.
- Verify recording with no dashboard and after reconnect. In isolated private practice/test fixtures,
  check backend recovery and writer failures: bounded queues, readable committed data, explicit gaps
  and strict continuity before resuming. Never fault-inject during a race or write to active recordings.
- Check current wheel channels against native telemetry and producer definitions, accounting for
  corner order, source cadence, finite/unavailable values and normalization version. Reintroduced
  camber/toe/deflection/lateral channels need physical frame/units validation, not just nonzero values.
- Compare game frame-time/CPU/disk with and without capture using matched conditions. Synthetic
  benchmark headroom and zero reported drops do not establish actual game overhead.
- Collect multiple independent compatible sessions and run `npm run learning:evaluate`. Check exact
  cohorts, chronological holdout, prospective improvement, current-run XML patch trust, activation,
  fallback and withdrawal. Offline holdouts alone do not prove real-world correction improvement.

For each acceptance run, identify commit, game/XML patch, exact layout/car/driver/compound and
recording IDs; record what passed and what remains. Keep a concise conclusion with the requirement,
not a permanent per-drive report. Damage/weather learning and automatic recording eviction remain
separate future work; diagnostic deletion is manual.

### Tyre follow-up

Per-wheel learned garage wear and live `mWear` tread are implemented (`70591550`, `5b976287`), with
one-session practice acceptance. Review the next race using
`npx tsx tools/analysis/evaluateTyreWear.ts`: preserve per-wheel/cohort isolation, the Portimao
regression within 0.02 of actual flag tread and comparison against the old rule. Check no condition
request at plain lap crossings and native/live per-wheel agreement within 0.001 per lap. Incident
wear is already in current tread; do not extrapolate a spin as ordinary lap wear. Wet wear,
fresh-tyre pace and two-tyre changes are not part of this delivered scope.

### Agreed next direction, not fresh delivery claims

Prioritize deterministic saving targets (finish reserve versus avoiding a stop), fuel-ratio guidance
for VE cars, tyre/set coverage and MFD-versus-intended service checks, including early/emergency
stops and penalties. Retain insufficient-confidence states. Post-qualifying, pre-race and post-race
screen refinements remain proposals: qualifying results may be provisional, garage settings should
be checked against targets, and official XML owns final results. Multi-stint comparison and duplicate
nearby-car traffic views are deferred. Strategy calls speak on the real dashboard in the browser voice
(2026-11-22), with the voice on/off and volume in Settings and the calls in the debrief, plus incident, yellow,
multiclass traffic, rejoin and clock calls from every car in shared memory; the rest is the
[voice calls plan](proposed/LIVE_VOICE_CALLS.md).

### Offline preview

Open Settings -> Live Dashboard -> Open demo, or `/live?demo=1`. It uses production
components with labeled sample data; it checks presentation, not ingestion or strategy validity.
Inspect normal, pit, damage, unavailable, session-transition and finish states through the scenario
selector. Keep cockpit feedback authoritative over screenshot approval.

Hypercar deployment advice is built live (2026-10-27): in race, practice and qualifying, for a hybrid car, never in the garage
(`strategy.deployment`, `shared/domain/live/energy/`). In a race it replaces the mid-stint fuel-ratio column of the plan with a
signed adjustment, the current → target setting, battery charge and the time until it reaches the range edge; the ratio then rides
with the next stop's MFD values (`MFD · RATIO 0.95`). In practice and qualifying the timing row takes the race plan's columns: estimated lap, then delta, session best (laps left in qualifying) and the same deployment cell side by side, each on the race cell's lines; without a battery the two timing blocks are centred (driver, 2026-10-27). As
the pit approaches, refuel/ratio, tyres and stop time take over the race columns. In the demo, the Hypercar class adds the advice to race, practice and qualifying scenarios on track: sample laps
shaped on the Spa practice (map 2 of 0..10, charging) run through the same controller and the real views.

**Controller.** `DeploymentGuidance` reads every scoring reading (about 5 Hz, with the car reading of the last 0.5 s), over
an explicit ascending list of allowed settings, and picks the adjacent one (non-uniform steps included, endpoints
respected). Inside a lap the charge swings far more than it changes over one (Spa practice 2026-10-27: 52% at the line,
6% before the next one), so trend and level always span exactly one lap of track: the rate is the charge now against the
same track point one lap ago, the level is the time-weighted average over that lap. Its goal is a long edge-to-edge cycle,
not holding 50%: deplete on one setting until the lap average nears the 20% edge, charge on the next lower one up to the
80% edge, then switch back (8-30 laps between changes in simulation). The advice comes the moment the lap average, carried
forward half a lap to now (it lags the charge by half a lap; Daytona 2026-11-05), is one lap from an edge at the current rate, anywhere on the lap, and latches one adjacent target until a change is observed;
ignored advice withdraws once the lap average is back inside 30-70% with the edge more than two laps away. The detail line
shows the time until the edge (`BATT 62% · 80% IN 6:00`), and the note counts down to the next change (`60 kW IN 4:00`, `MAP 3 IN 5:00` without a plugin list,
the time until it is advised) in the last 3 laps before it (driver chose the clock over laps, 2026-10-27). A changed setting clears the measurement and waits one full lap of track on the new setting.
Readings that do not move forward (lap distance dips below zero just after the line) are skipped; a jump of half a lap
and the pit lane start the measurement again. These margins are tuning, not calibrated vehicle limits (driver confirmed
20-80%, 2026-10-27, and asked for the faster continuous reaction the same day). Replayed over the Spa practice recording
it advised map 2 → 3 at 647 s, mid-lap, where the lap-boundary version only counted down at the 685 s line.

**Feeding it.** `LiveStrategyTracker` passes `DeploymentTracker` every scoring reading (session clock, distance driven,
lap length, pit lane) with the battery charge and the current setting of the latest car reading. Only the pit lane breaks
the measurement; yellow, safety-car and invalid laps count, unlike fuel/VE use (`lapExcluded`). The settings are the data plugin's `deploymentKw` for the car
([plugin setup](../PLUGINS.md)) when its length is `motorMapMax + 1` (index i is `deploymentKw[i]`), shown in kW; otherwise
the game's map positions 0..`motorMapMax`, shown as `MAP 6 → 5`. Never treat a map index as kW without the list. A new
session or car starts a fresh controller. Measuring or missing data shows no adjustment; a car with no battery charge (no hybrid system, even a Hypercar such as the Valkyrie, Glickenhaus or Vanwall) gets no deployment section at all.

**Mapping (confirmed in the Spa practice, 2026-10-27, Peugeot 9x8).** The decode (`rf2Decode.ts`) reads rFactor 2's
telemetry fields: `motorMap` is the setting, 0..`motorMapMax` (10 on the 9x8, higher deploys more); `batteryChargeFraction`
(0..1) and `soc` (percent) carry the same charge; `electricBoostMotorState` reads 1 inactive, 2 propulsion, 3 regen (4 once
at the start). Raw values stay recorded (capture channels `battery_charge_fraction`, `soc_raw`, `motor_map`,
`motor_map_max`, `electric_motor_state`, `regen_raw` from recording version 4, [format](../LIVE_CAPTURE_FORMAT.md);
the `hybrid` diagnostics record served the Spa check and is removed). Still open:

1. That map i shows `deploymentKw[i]` on the MFD. The lists come from the game's motor files since plugin personal-v18
   (9x8: map 2 is 40 kW, map 3 60 kW); the next hybrid session should read kW on the dashboard and match the MFD. The
   negative `regen` minimum shrinks with the map (map 2 about -39, map 3 -59, higher -137): possibly the motor's kW at
   the moment, unconfirmed.
2. A GT3 gets no `hybrid` and no deployment cell (not driven since).
3. The advice over a long stint: switch timing near the 20/80% edges. The in-lap low can sit far below the lap average
   (Spa: 6% with a 30% average), which the 20% edge on the average does not guard.

The voice call ("Set deployment 40.") is built in [Live voice calls](proposed/LIVE_VOICE_CALLS.md) (2026-11-22).

VE remains measured independently. The [official energy guide](https://guide.lemansultimate.com/hc/en-gb/articles/13152376674191-What-is-Virtual-Energy-NRG)
describes VE as a combined allowance and hybrid power as replacing combustion power while reducing
fuel use. Do not infer a fixed VE saving/penalty from a deployment-map change. Compare observed VE
and fuel per clean lap after settling, controlling layout, car, conditions and pace; only then use
that evidence in the next-stop load and fuel-ratio estimates. The deployment advice makes no VE effect claim.

## Peripheral acceptance

Done 2026-11-24: the optional Simagic integration passed its hardware gate in real LMU + SimPro
events (driver-confirmed: the mapped wheel preset switches as intended). Nothing open;
[plugin setup](../PLUGINS.md) owns operation.

## Analysis backlog

- Reconcile class/overall ranking, sorting and gain in session standings; test differing class and
  overall gains and unknowns. Review canonical class identity through `shared/domain/lapPlaces.ts`.
- Verify keyboard/focus/Escape layering in session detail and fullscreen replay with real recordings.
  The user deferred 200% zoom acceptance on 2026-10-10. The removed turn selector is not a pending task.
- Profile broad count/special-best work in `server/core/sessionSummaries/comparisonQueries.ts` with
  paired query plans and matching datasets; preserve condition/eligibility distinctions and bounded hydration.
- Measure cold/warm startup, track-package validation and telemetry preparation before changing
  cache retention. Keep work guards that prevent duplicate I/O or protect source ownership.
- Do not replace `sameCar` in leaderboard/reference-lap logic with equality until all relevant model
  producers demonstrably share canonical exact identity; resolve differences at source boundaries.
- Pit repair benefit remains an inference limitation pending trustworthy recorded evidence.

## 3D replay

[3D replay](proposed/REPLAY_3D.md): lap and race views share one scene on personal-v31, day and night in one continuous scene;
the performance goal is met. Open: the incident replays (next UX pick), the 10 vs 20 Hz pose check, the night performance
review, parked fidelity items and the night leftovers.

## Cars and setups (on hold)

The driver stopped this work on 2026-12-03 ("i dont have enough expertise and we are doing yoyo"); nothing here starts
until he restarts it. What is built is in [DESIGN.md](../../DESIGN.md) and the Cars, Car page, Car setups and Setup
review rows of the [code map](../CODE_MAP.md); the `.svm` contract is [SVM_FORMAT](../SVM_FORMAT.md), the setting
evidence [SETUP_EFFECTS](../analysis/SETUP_EFFECTS.md).

Left:
- **Export**: write a new `.svm` into the game's settings folder, never over a file the app did not write; round-trips
  byte-identical apart from the name, BMW M4 GT3 first. A driven Oreca 07 cannot state its front third spring.
- **Definitions without a package**: a shipped ranges file plus ranges learned here; settle its shape, stored or
  computed, and what the builder shows with no source.
- **Compare pickers**: "Compare with" from the session's setup dialog and a setup's page, with quick picks.
- **Rules in the app**: only when several setup reviews agree (the skill's agreement rule), coaching priority form,
  fixed wording.
- **Package requests**: car facts and a full-detail picture; neither asked for yet.
- **3D showroom** on the car page, on the replay renderer and the usual 3D controls.
- Smaller, "not now": top speed per gear, dry/wet split of the circuits table, builder speed (hold-to-repeat, typed
  values, Ctrl+S).

Decisions that hold (driver, 2026-12-01/02): game values only through the package, except per-car setup ranges and
steps, which may ship as a file generated here (labels and gear ratios stay package-only; Simulator Controller is
precedent, never a source); setup wording is fixed, says "tends to" and uses only claims SETUP_EFFECTS §10 marks true;
about drivability, not lap time, GT3s first; no text summary of a setup (five tries removed); a missing car fact shows
no row; the car picture is the package's outline until a full-detail one is asked for.

### Parked: balance model

The setup reading (bars against the default setups, f3d0f464c removed it) was a diff, not a measure. Its replacement,
front share of roll stiffness `(k_spring + k_bar)·t²/2` from the `.hdv`, ordered "safe" right within a car (18 of 20
pairs) but has no scale across cars: where the anti-roll bar acts is in no file. Next check if restarted: the share
against the understeer estimate on the 24 driven setups. Schema 34 reverted as pipeline commit 0f90107; subset in
`F:/LMUTrackPipeline/pipeline-data/review/schema34-subset/`; proof scripts in `docs/local/setup-balance-proof/`; the
full plan in Git history (1d088b0ce, `docs/plans/proposed/SETUP_BALANCE_MODEL.md`).

## Unstarted proposals

- Rival duel: two cars' corner passes over the same laps, on the corner passes and sequences already built
  (corner insight delivered 2026-11-19; see [code map](../CODE_MAP.md#3-life-of-a-replay-lap-vcr--telemetry-studio)).
- [Live voice calls](proposed/LIVE_VOICE_CALLS.md): the driver's call decisions and questions, phrasing and
  timing rules; steps 1b-4 built in George's prepared clips, next the live yellow test with the voice on.
- [Live wetness projection](proposed/LIVE_WETNESS_PROJECTION.md): when the track will reach the next wetness step,
  wetting from rain intensity and drying after it stops, timed from the steps; tyre crossover timing first, then
  pace and fuel. Starts by recording the rain unrounded.
- [Further replay preparation](proposed/REPLAY_STORAGE_DESIGN.md): storage size takes priority; measure
  before revisiting prepared views or grouped columns. One pattern for a car over time: the native lap cache in the
  replay's codec, race positions and poses derived from the laps on demand, any stored derived result disposable.
