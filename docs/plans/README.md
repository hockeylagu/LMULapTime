# Work queue

Current implementation and ownership are in the [code map](../CODE_MAP.md).

## Corner analysis and trends

- [Corner panel correction pass](proposed/CORNER_PANEL.md#correction-pass) — ready for independent validation.
  Compare the [ten approved views](proposed/corner-panel.html) with the implementation and verify
  selection, condition isolation and playback on recorded sessions before acceptance.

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
  pass the check and become the cause under "minimum speed lower". The November check found odd road edges on 13 of 34 layouts examined.
  Correct affected turns in the track pipeline.

## Live dashboard

Use the [race review watch list](../evidence/RACE_REVIEW_LOG.md#plan-and-fuel) after each event.
Change crossover thresholds only when several races agree. For radio checks see
[voice calls](proposed/LIVE_VOICE_CALLS.md#open).

Still to verify in the game

- Pause, HUD/sector agreement, and that watching a replay records nothing.
- The page from the seat (27-inch 1440p at 50+ inches): pit instructions, fuel/VE targets, the pedal trace.
- Recording with no dashboard open; writer failures (bounded queues, explicit gaps) in private practice only, never a
  race.
- Game frame time, CPU and disk with and without capture, in matched conditions.

Automatic recording eviction remains separate future work; diagnostic deletion is manual.

### Strategy follow-ups

Check saving targets for finish reserve versus avoiding a stop, tyre sets and planned service
against the MFD, including early stops and penalties. Keep explicit low-confidence states.
Proposed screen changes cover provisional qualifying results, garage settings against targets
and post-race results from official XML. Multi-stint comparison and duplicate traffic views are deferred.

### Offline preview

Open Settings -> Live Dashboard -> Open demo, or `/live?demo=1`. It uses production
components with labeled sample data; it checks presentation, not ingestion or strategy validity.
Inspect normal, pit, damage, unavailable, session-transition and finish states through the scenario
selector. Keep cockpit feedback authoritative over screenshot approval.

### Hypercar deployment

At the next hybrid race

1. Check that map i reads `deploymentKw[i]` on the MFD (9x8: map 2 = 40 kW, map 3 = 60 kW).
2. Check the earlier advice against when the driver changes (Daytona: 4 → 9 and 26 → 29 laps), and the in-lap low
   against the 20 % edge on the lap average (Spa practice: 6 % with a 30 % average).

VE remains measured independently. The [official energy guide](https://guide.lemansultimate.com/hc/en-gb/articles/13152376674191-What-is-Virtual-Energy-NRG)
describes VE as a combined allowance and hybrid power as replacing combustion power while reducing
fuel use. Do not infer a fixed VE saving/penalty from a deployment-map change. Compare observed VE
and fuel per clean lap after settling, controlling layout, car, conditions and pace; only then use
that evidence in the next-stop load and fuel-ratio estimates. The deployment advice makes no VE effect claim.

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

[Incident replays, pose sampling and night checks](proposed/REPLAY_3D.md) remain open.
Recheck performance with the current package before claiming the targets are met.

## Cars and setups (on hold)

Paused by the driver on 2026-12-03. Resume only at the driver's request. See the
[setup contract](../SVM_FORMAT.md) and [setting evidence](../analysis/SETUP_EFFECTS.md).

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

## Other proposals

- Rival duel using two cars’ corner passes over the same laps.
- [Live wetness projection](proposed/LIVE_WETNESS_PROJECTION.md): when the track will reach the next wetness step,
  wetting from rain intensity and drying after it stops, timed from the steps; tyre crossover timing first, then
  pace and fuel. Starts by recording the rain unrounded.
