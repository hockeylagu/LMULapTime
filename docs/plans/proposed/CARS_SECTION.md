# Cars section (proposal)

Proposed 2026-12-01. Most of it is built; this file keeps the driver's standing decisions and the open work.
How the built parts look and behave is in [DESIGN.md](../../../DESIGN.md) ("Car Cards & Headers", "Setup Sheet",
"Car Setups card", "Setup Builder"); where the code is, in the Cars, Car page and Car setups rows of
[CODE_MAP](../../CODE_MAP.md). The `.svm` contract is the [setup file format](../../SVM_FORMAT.md); the evidence for
what each setting does is [SETUP_EFFECTS.md](../../analysis/SETUP_EFFECTS.md).

## Outcome

A "Cars" entry beside Tracks: a car list by class with the driver's pace against the benchmark over time; a car page
per model with facts, the driver's numbers per circuit and the car's setups; setups that can be seen, compared, read
in driving terms, built, saved and exported to the game. Tuning advice comes later, from reviews (parts 6 and 7).
Deterministic, no AI at runtime.

## Built (status)

- **Car list** `/cars` and **car page** `/car/:id` (2026-12-01): pace level per class and per car, laps by class,
  strongest and weakest circuits, circuits table against the benchmark and the class best, car outlines from the
  package (`vehicles/outlines.json`, since personal-v36), car names linked from the other pages.
- **See**: each recording's `CarSetup` stored by content, fixed or open per recording, the session's "View setup"
  dialog, the car's Setups card (one list with an All / Mine / Driven / Game files filter), the sheet and the pair view.
- **Import**: the game's `.svm` files read on request (never stored), opened in the sheet, naming a driven setup that
  reads the same.
- **Save**: the driver's setup library (`saved_setups`), user data never cleared by a rebuild.
- **Build**: the setup builder on the package's setup definitions (personal-v42, schema 33), with track-picked levels
  and BoP lines applied.
- **Setting explanations** (2026-12-03): each setting's name in the sheet, the pair view and the builder opens what it
  is, what each direction tends to do and the settings it works with (`settingExplanations.ts`, `SettingName.tsx`),
  drafted from SETUP_EFFECTS.md §10 (True claims only). The driver reviews the wording. Not built: the game's band
  across tracks on the range meter and the click size.
- **Reading**: removed 2026-12-03, parked (driver: stash the setup interpretation work); see
  [SETUP_BALANCE_MODEL.md](SETUP_BALANCE_MODEL.md), and [SETUP_EFFECTS.md](../../analysis/SETUP_EFFECTS.md) for the
  rule evidence.

## Standing decisions (driver)

Cars and car page:

- One page per model, all seasons together; the setup pages use the latest season only (2026-12-01, 2026-12-02).
- The list is the app's model list, not the package catalog, so it works with no package (2026-12-01).
- Panels by class, not rankings of cars: the driver races one car in each prototype class (2026-12-01).
- No history text: facts only, from the game's files through the package; a missing fact shows no row (2026-12-01).
- Pictures: the package's outline, one body standing for the car ("Use a default"); a full-detail picture is not asked
  for yet (2026-12-01).
- Circuit rows compare against the benchmark and the class best (any car of the class, any condition) (2026-12-01).
- Pages designed with the impeccable skill, inside the app's design roles (2026-12-01).

Setups:

- Per run is the load only: fuel, fuel capacity, virtual energy, planned stops and stop fuel. Brake balance and
  migration, TC, ABS, motor map, regen, compounds, pedal force and steering lock are setup (2026-12-03). Per-run rows
  look like any row, never count as a difference, and no line explains them (2026-12-03).
- The planned stops and stop fuel are not in the game's garage: shown only with "All settings", never a difference,
  never a builder row (2026-12-02).
- Fixed or open follows each recording's own flags; editing a fixed setup steps only its free values until the rule is
  turned open (2026-12-01, 2026-12-02).
- A file or saved setup names a driven setup when every setting the recording carries reads the same ("Match on
  recorded settings", 2026-12-01).
- One flow: a setup has an identity and values; "Edit" or "New setup" in, "Save" out ("Save as new" beside it on the
  driver's own). Driven setups and game files are never modified; no versions of a saved setup (2026-12-02).
- A saved setup belongs to a car and a circuit, with a session tag and a conditions tag; no owner field, the note can
  say where it came from (2026-12-02).
- Fuel and virtual energy are editable in the builder from the start's values, not from the race plan (2026-12-02).
- The game picks upgrade levels per track: the builder offers none (2026-12-02).
- Top speed per gear is information, not a setting: off the setup pages until its place is decided; the server keeps
  it (2026-12-02).
- The setup is not a session page section: a "View setup" button in the debrief's side pane (2026-12-01).
- Builder speed (hold-to-repeat, typed values, Ctrl+S): not now (2026-12-02).
- Export writes a new `.svm` into the game's settings folder and never overwrites a file the app did not write
  (2026-12-01).
- Game values come only through the package, with one exception for setups: per-car ranges and steps may ship with
  the app as a file generated here from the package, because such tables are already shared publicly and the builder
  must not be dead without a package; the driver does not want to be first to publish named labels per car, so
  labels and gear ratios stay package-only (2026-12-01). Simulator Controller's per-car tables are precedent, never a
  source (non-commercial licence). The garage pages are the app's own; the exporter ships no page layout.
- The app proposes no setup changes until several setup reviews agree on a rule (2026-12-01).

Reading a setup:

- About drivability, not lap time ("time has too much variable to isolate to setups"); GT3s in open-setup races first
  (2026-12-02).
- Wording is fixed and reviewed, says "tends to", and uses only claims SETUP_EFFECTS.md §10 marks true; a claim's
  verdict comes from evidence, not the driver's vote (2026-12-02). Brake balance rearward and camber: §11.
- Four axes, not six (2026-12-02). Bars and hovers only: a summary line, linked choices, the car's standard, turn
  counts by speed and per-setting or per-phase difference lists were all tried and removed on 2026-12-03 "until we
  have a way to do it" (each restated the bars or listed values); an earlier key-points build was removed on
  2026-12-02 as "a lot like surface". Do not re-propose a text summary on the current rules.
- The bars are a diff against the default setups, not a measure ("not satisfying", 2026-12-03): the proposed
  replacement is the physics model in [SETUP_BALANCE_MODEL.md](SETUP_BALANCE_MODEL.md).
- Explanations only on hover of a setting's name: no "Explain changes" switch and no glossary page (2026-12-02).
  Direction comes from the garage position and per-setting metadata, never from label numbers (some cars count down
  as a setting stiffens); where it is not known, both ends show.

## Open work

1. **Range meter bands**: the game's band across tracks on the range meter ("the most of any track" only when true) and
   the click size (the rest of the reading's step 3; the setting-name explanations are built, wording under the
   driver's review).
2. **A new setup from the track's default**, with a Game / Coach Dave choice; a track change moves untouched values to
   the new track's default. The package's `trackDefaults` (schema 33) is parsed but unused since the reading's removal;
   "New setup" starts at each setting's `defaultPosition`.
3. **Balance model** (parked 2026-12-03): [SETUP_BALANCE_MODEL.md](SETUP_BALANCE_MODEL.md); its Part 2 package request
   waits on the driver's go.
4. **Export**: write the `.svm`; the writer round-trips byte-identical apart from the name, checked on the game's
   setups, pilot car (BMW M4 GT3) first. A setup from a driven Oreca 07 cannot state the front third spring, which the
   telemetry does not carry ([SVM_ANALYSIS](../../analysis/SVM_ANALYSIS.md)).
5. **Setup definitions without a package**: the shipped ranges file and ranges learned from this PC's telemetry and
   files. To settle first: the file's shape and its tool, whether a learned definition is stored or computed on read,
   and what the builder shows for a car with no source.
6. **Comparison entry points**: "Compare with" from the session's setup dialog and from a setup's page, each side with
   its own picker; quick picks (the track's default, the setup driven before on this circuit, the best session's
   setup, the latest setup, a setup file).
7. **Setup review skill** (part 6): per drive the setup used, what the telemetry shows a setting can move (balance by
   phase, tyre temperatures and wear per wheel, slip, ride height and bottoming, top speed, brake temperatures), the
   driver's complaint, then a few changes with the reason; the next review checks they moved, one evidence-log row
   per change. **Rules in the app** (part 7) only when several reviews agree, with the coaching priority form and
   fixed wording.
8. **Package requests not made yet**: car facts (engine, power, weight, drivetrain, tank, hybrid, gears, rev limit)
   and a full-detail picture.
9. **3D showroom** on the car page: the replay scene's materials and lights, orbit outside, cockpit camera inside, a
   livery picker over the record's vehicle ids, a rev sweep on the dash; the usual 3D controls, no second renderer.
10. Smaller: where top speed per gear goes; a dry/wet split in the car page's circuits table.
