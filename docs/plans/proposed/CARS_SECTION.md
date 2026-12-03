# Cars section (proposal)

Proposed 2026-12-01. Parts 1 and 2 (car list, car page) and, of part 5, the "See" step (setups driven) and the
reader of the "Import" step (setup files and their names), Save and a first Build (on the package's setup definitions) are built; the rest is not. Decisions are the driver's answers of 2026-12-01.

## Outcome

A new "Cars" entry in the navigation, beside Tracks:

- **Car list** (`/cars`): every car of the game grouped by class, each with its picture, the driver's best laps, laps,
  km and sessions. A small dashboard on top: most used cars, most used circuits, and per class the driver's pace
  against the benchmark over time.
- **Car page** (`/car/:id`): picture, facts from the game's files, the driver's numbers with the car, a 3D showroom
  with the cockpit view, and the car's setups.
- **Setups**: see the setup of each recorded session, read it in a few key points, compare two, learn what each
  setting does, build one on pages that follow the game's garage, save it, and export it to the game.
- **Setup tuning**: first a Claude session per drive (the setup review, like the race review). A tuning rule is coded
  in the app only once several reviews agree. Deterministic, no AI at runtime.

## Decisions (driver, 2026-12-01)

| Question | Decision |
|---|---|
| First part to build | Car list and car page, on data the app already holds |
| Source of setting ranges, steps and labels | Three levels (driver, 2026-12-01, "a good compromise"; see "Where a car's setup definition comes from" in part 5). Ranges and steps per car ship with the app as a generated file. Each position's own label and the gear ratio lists come from the package only. With neither, the app learns the definition from this PC's own telemetry and setup files |
| How a setup reaches the game | The app writes a new `.svm` into the game's `UserData/player/Settings/<track>` folder; it creates only its own files and never overwrites one it did not write |
| Setup helper | Setup review skill first; the app only shows, compares, saves and exports until rules are earned |
| Car picture | From the package (exporter work); brand logo until it exists. On the car list an outline SVG of the car, so the picture stays muted beside the numbers; on the car page maybe the full-detail PNG, to be seen once there is one (driver, 2026-12-01) |
| History text | None. Facts only, from the game's files through the package |
| "Benchmark over time" on the list | The driver's best clean lap of each session as a gap in % to the benchmark of that layout, per class, over time |
| Where setup work starts | One car, the BMW M4 GT3: ranges, builder, export and review right on it before widening |
| Class filter on the car list | The site's shared car class selector, the same one and the same selection as the other pages |
| Page design | Designed with the impeccable skill, inside the app's existing design roles |
| Car page: main job | Circuit by circuit: how the driver does in this car on each circuit; a small pace-over-time chart above the table |
| Car page: what a circuit row compares against | The benchmark, and the driver's class best there (best lap on the circuit in any car of the class) |
| Seasons of one car | One page per model, all seasons together, as on the list; seasons appear only inside the setup pages if their ranges differ |

## What exists today

- **Catalog**: the package's `vehicles/index.json` (`shared/packageContract/vehicles.ts`): record id, model, class,
  vehicle ids, dimensions, steering data, deployment kW. Brand logos in `vehicles/logos.json`. Car identity in the app
  goes through `resolveVehicle` (`shared/domain/vehicleMapping.ts`).
- **3D**: each body has an exterior, a far model and a cockpit (`interior`) with its dash readouts; a readout states
  the rpm bar range and the engine's rev limit (`shared/packageContract/bodyDescriptor.ts`). The replay scene already
  draws them with the cockpit cameras.
- **The driver's numbers**: `sessions` (`player_car_class`, `player_car_type`, best lap), `session_laps` with the
  parser's lap flags, the session summaries, `reference_laptimes` per layout and class.
- **Setup of a driven run**: the native telemetry file's `CarSetup` metadata, a JSON object of setup entries
  ([telemetry format](../../TELEMETRY_FORMAT.md)); today only the steering lock is read from it. Replays and results
  XMLs hold no setup values.
- **Setup files**: plain text `.svm`, sections (`[GENERAL]`, `[REARWING]`, `[SUSPENSION]`, ...) of
  `Name=index//label` lines, with the car and its season in `VehicleClassSetting`. Two on this PC (the game's
  `GT3_M4_Balanced_Bahrain`, Coach Dave's LMP2 Le Mans).
- **The game's garage**: `GET /rest/garage/getPlayerGarageData` answers 172 items with value, label, min and max
  ([REST API](../../LMU_REST_API.md)); the live poller reads it every 5 s in the garage and keeps only the start
  amounts. Not the builder's source (decision above), but it can check the package's ranges on the pilot car.
- **Not in the package yet**: car pictures, engine/weight/tank facts, setting ranges, steps and labels, the game's
  preset setups, tyre windows. The exporter said on 2026-11-28 that ranges, labels, presets and tyre windows are plain
  text in the car archives (1-2 days); spring and anti-roll bar wheel rates and aero need a physics model.

## Parts, in build order

### 1. Car list

Server-built like the dashboard and track lists: one endpoint returns every catalog record with the driver's
aggregates, so the page does no arithmetic. Per car: class, brand logo (picture once packaged), sessions, laps, km
(completed laps × layout length), last driven, best clean lap per layout count. Cars never driven are listed after the
driven ones with facts only. The top dashboard: per class the gap-to-benchmark line, with the laps by class and each
class's strongest and weakest circuits beside it. Only clean flying laps count toward pace, compared in matching conditions; layouts never mix
(`getCircuitSpecification`); comparisons stay inside one class. The history endpoints' summary readiness gate applies.

Built 2026-12-01 (`/cars`, `/api/cars`; see the Cars row of [CODE_MAP](../../CODE_MAP.md)). As built:

- The list is `VEHICLE_MODELS` (one entry per class and car name), not the package catalog, so it works with no package;
  the brand logo fills the picture slot.
- Pace is the class level through time: the dashboard's average benchmark pace (best percentage on each circuit with
  three or more rated dry sessions), recomputed after each driving day. With one class selected the best lap of each
  day joins as dots that open the session. Figures use the site's notation (102.2% of the benchmark lap). A class's
  line ends on its last rated day, and the chart has a period (all, year, 3 months, month, week) like the track
  page's history range. The horizontal axis is the date or, by a switch beside the period, the rated sessions evenly
  spaced (driver, 2026-12-01): every session is then a dot, and weeks without driving take no room. A period that
  opens on a level brought into it shows that level first in both modes, so its change reads the same either way.
- Beside the chart, two panels by class, not by car: the driver races one car in LMP3, LMP2 and LMP2 ELMS, so a
  ranking of cars says nothing there, and "most used cars / circuits" repeated the dashboard (driver, 2026-12-01).
  **Laps by class** shows every class whatever the selection, the selected one at full strength; a row selects its
  class like the class selector, and the selected row goes back to all. **Strongest and weakest circuits** shows, per
  class, the best rated lap on each circuit the level counts: one strongest and one weakest per class, or the
  selected class's first and last six. The two panels are one row system (a header line and six 28px rows), so the
  top row keeps one height in every class, and the panels change once, when the class's data arrives.
- Each car shows its own pace level (the same rule as the class level, for that car alone; its best rated lap, muted,
  until one circuit has three rated sessions) and the number of circuits where it holds the driver's record in its
  class (the gold personal best: any car of the class, any condition).
- Cards and a list behind the session list's view toggle; sort by laps, distance, last drive or name inside a class.
  The list is one table with a row per class and a laps bar per car on one scale. A class heading is its badge alone.
- A car's name and card open its page. The period applies to the chart only, not to the panels or the cars' totals.

### 2. Car page

Header (picture, model, class, brand), facts (what the package states, nothing invented: a missing fact shows no
row), the driver's numbers (per layout: best clean lap, gap to the benchmark, laps, sessions, last driven, link to the
track page and the sessions), and the setups of part 5 once built.

Built 2026-12-01 (`/car/:id`, `/api/car/:id`; see the Car page row of [CODE_MAP](../../CODE_MAP.md)). As built:

- The address is a slug of class and model (`gt3-bmw-m4-lmgt3`), so the Oreca 07 of LMP2 and of LMP2 ELMS are two
  pages. A driven car the game list does not name has a page the same way.
- Header: the brand logo in the picture slot, the model with its class, the car's totals as on the list (laps, km,
  sessions, circuits, the circuits where it holds the class best, last driven) and its pace level.
- Facts: length, width, height, wheelbase, steering ratio, wheel rotation, steering lock and hybrid deployment, each
  shown only when every catalog record of the car (its seasons) states the same value.
- The list's pace chart for this car alone (same level rule, same switches), beside its twelve latest sessions.
- Circuits: one row per layout driven in the car, strongest first against the benchmark, every column sortable. Best
  lap (gold where it is the class best, a link to its session), benchmark pace, the gap to the driver's class best
  there and the car that holds it (a link to that car's page), laps, sessions, last driven. The class best is the gold
  personal best's rule: any car of the class, any condition. Both class columns are left out when the driver has
  driven only this car in its class.
- A car never driven shows its header and facts, then one message.
- A car's name on the other pages (session list, session page, standings, leaderboard, rival and compare cards,
  replay title) links to its page when the car is one of the game's list; never inside another control, and a row
  that filters keeps filtering.
- Not built: the full-detail picture and the 3D showroom (parts 3 and 4); no dry/wet split in the circuits table.
  The header draws the car's outline (part 3). The setups
  card is part 5's "See" step.

### 3. Package additions (exporter, `LMUTrackPipeline`)

Its own session owns the exporter. Requested, in this order:

1. A picture per catalog record, for every car: an outline SVG (the car's lines only, drawn by the app in a muted
   role like the bundled track outlines) for the list, and a full-detail PNG that the car page may use. Outline
   samples exist for all 41 bodies (2026-12-01): a side view at the "medium" level the driver picked (outline, wheel
   arches, wing and splitter steps, windows, lamps, tyre and rim circles; no antennas or masts), one shared viewBox
   in millimetres with the ground at the tyres, stroke in `currentColor`. In the package since `personal-v36`
   (`vehicles/outlines.json`, one per body folder) and drawn by the app on the car list cards and the car page
   header (2026-12-01): the brand logo becomes a small mark before the car's name; a car without an outline keeps the
   logo in the slot. One body stands for a car (driver: "Use a default"): the body that serves the most of the car's
   vehicle ids, ties to the folder that sorts first. The full-detail PNG is not asked for yet.
2. Facts per record: engine, power, weight, drivetrain, tank, hybrid, gears, rev limit.
3. Setup definition for the BMW M4 GT3: every setting with its section, range, step, label per position, default,
   which ones are fixed, and what "symmetric" links; the game's preset setups for that car; its tyre windows.
4. The same for the rest of the GT3 class, then the other classes.

The contract change lands in the exporter's `shared/contract` and reaches the app by `sync-contract`; game values
come only through the package, never as app defaults. One exception, setups only (driver, 2026-12-01): the ranges
and steps per car also ship with the app, as a file this repository generates from the package (part 5, "Where a
car's setup definition comes from"). Request 3 no longer includes the garage's page layout: the pages are the app's
own. The exporter has the narrowed request queued and starts it on the driver's go in its own session.

### 4. 3D showroom

The car page draws the body with the replay scene's own materials and lights: orbit outside, the cockpit camera
inside, a livery picker over the record's vehicle ids, and a rev sweep on the dash from the readout's rpm range. Uses
the usual 3D controls. No new renderer and no second material path.

### 5. Setups: see, build, save, export

- **See**: decode `CarSetup` of the driver's runs into normalized rows (setup, setting, position), linked to the
  session. The session and car pages show the setup driven; two setups compare side by side with only the differences
  marked. Built 2026-12-01, see "See, as built" below.
- **Import**: read `.svm` files from the game's settings folder (read-only for files the app did not write). The
  reader, the names and opening a file in the sheet are built (2026-12-01), see "Import, as built" below.
- **Summarize** (driver, 2026-12-01: "resume the setup with key highlights so we don't have to dig deep in the
  value set in"): a few key points per setup, derived by fixed rules. Proposed, see "Reading a setup" below.
- **Compare** (driver, 2026-12-01: "a way to compare 2 setup"): two driven setups of a car compare today from the
  car page. Proposed: start a comparison from where the question comes up, quick picks, a setup file as one side, and
  the differences said in words. See "Reading a setup" below.
- **Explain** (driver, 2026-12-01: "explain what the settings do ... not too invasive but helpful to know what is
  what and how it will affect the driving"): fixed, reviewed wording per setting, shown on demand. Proposed, see
  "Reading a setup" below.
- **Build**: the app's own garage pages, each setting stepping through the car's positions and showing the game's
  own label where one is known (the three levels in "Where a car's setup definition comes from" below). Start from
  a preset, a driven setup, a setup file or a saved one. A first version is built (2026-12-02), see "Build, as built" below.
- **Save**: named setups in SQLite per car and layout, with notes and where they came from. Built 2026-12-01 (server
  and UI), see "Save, as built" below.
- **Export**: write the `.svm` (decision above). The writer round-trips: a file read and written again is
  byte-identical apart from the name, checked on the game's presets.

The `.svm` contract (sections, index/label form, the header lines, the map from each line to its telemetry setting)
is the [setup file format](../../SVM_FORMAT.md); what the game ignores and the other open points are in its
[analysis](../../analysis/SVM_ANALYSIS.md).

**See, as built** (2026-12-01; code in the Setups row of [CODE_MAP](../../CODE_MAP.md), the look in DESIGN.md "Setup
Sheet", the entry's fields in the [telemetry format](../../TELEMETRY_FORMAT.md)):

- The catalog scan decodes each telemetry file's `CarSetup` once and stores it by content (`car_setups`,
  `car_setup_settings`, `car_setup_gears`, `telemetry_file_setups`). A stored setup outlives its file. Settings the
  car does not have are dropped; the game's own label of each position is kept, so nothing here depends on the
  package yet. Setting names and groups are the app's own until part 3 ships the car's setup definition.
- **Per run, not the setup** (driver): what is loaded or adjusted for a run never makes a new setup: fuel, virtual
  energy, compounds, planned stops, brake balance and migration, traction control, ABS map, motor map, regeneration,
  pedal force, steering lock. Brake ducts, radiators, tyre pressures and wings are setup. Two runs are "the same
  setup" when everything else matches; that key is computed on read, never stored.
- **Not in the game's garage** (driver, 2026-12-02: "the stop fuel i cannot see them in the game, even the planned pit
  stop"): the planned stops and each stop's fuel (`isNotInGarageKey`) are recorded and kept, but show only with "All
  settings", never as a difference, and the builder neither shows nor sets them; a new setup has none.
- **Fixed or open**: the telemetry marks each setting free or not, which splits fixed-setup sessions from open ones
  cleanly; the app says "Fixed setup" or "Open setup". A fixed recording's free settings are kept too
  (`telemetry_file_free_settings`; recordings read before that are read once more on the next scan), and a fixed
  setup shows only what its session left free; "All settings" (named "Show fixed" until 2026-12-02, unclear beside
  fixed setup sessions) shows the whole setup (driver: "we have too much value
  there for the fixed setup race vs a open setup one", "in fixed we should what can be modified by default and with
  the toggle we can see the whole setup"). On the session's setup and on the car's setups page, alone or compared: a
  row shows when either side could change it, and two fixed setups that differ only in locked settings say so
  instead of reading the same. Files, saved setups and fixed setups whose free settings are unknown stay whole.
  The rule follows each recording's own flags (driver: "ok keep the flag then"): the brake ducts are locked in fixed
  recordings up to 2026-09-19 and free from 2026-09-23, after the game's V1.4.2 update (evidence in
  [TELEMETRY_ANALYSIS](../../analysis/TELEMETRY_ANALYSIS.md)). A one-position setting stays hidden by default even
  when a recording flags it free.
- **Session page** (driver: main run plus changes): the setup of the run with the most laps, then one line per other
  run with what was different, the per-run values quieter. Adjustable settings only; "All settings" adds the rest.
  The driver's own car only. Not a page section (driver: "the setup should not be section as a whole but can be in
  the race strategy, as a button, same for the quali it would make sense there"): a "View setup" button in the
  debrief's side pane opens it in a dialog, beside "View full strategy" in a race, in a small "Setup" block (fixed or
  open, the setup's name) in qualifying and practice. A session without the debrief (no replay and not a race) shows
  no setup on its page; the car's setups page still has it.
- **Car page** (driver: list plus compare): one row per setup and circuit, latest first; a row opens the setup, two
  ticked rows open the comparison (`/car/:id/setups?a=&b=`). Per-run rows are shown quiet and never count as a
  difference; their values are the latest run's.
- A setting with one position is a readout (the fuel in litres on a car with virtual energy), never a change.
- **Tyre compound** (driver: "tyre compound should use our tire indicator"): one 2x2 square of the lap table's own
  tyre indicator per setup, the wheel and whole label ("Front left: 98% Medium") on hover; per run, never a setup
  difference. A setup with the per-wheel compound never shows the axle "Front compound" and "Rear compound" readouts
  (driver: "duplicates of compounds?"): they repeat it in 297 of 335 stored setups and contradict it in 38.
- **Top speed per gear is information, not a setting** (driver: "the top speed per gear is cool info but not a setup
  per say?"). Removed from the setup pages for now (driver, 2026-12-02: "remove the top speed per gear in the setup for
  now, we will check where we put it if we do"): its placement is to be decided. The server still reads and stores
  each driven setup's gear top speeds (`gears` in the API), so nothing needs migrating to bring it back.
- **A comparison pairs the values, not the setups** (driver, on two Spa setups: "in the compare setup it's
  impossible to see clearly whats is different without really go row by row"): each position reads A's value, an
  arrow, B's value ("F 5.3 → 5.0 cm", the unit once), then the steps between the two positions ("−3", "+7") when both
  ranges are known and the same. A differing pair is bright, an equal pair in a differing row steps down, a row that
  reads the same is quiet; the change marker and the steps take one neutral accent, never green or red. The heads are
  "A" and "B" tags before each setup's name and facts. Built 2026-12-01; captures in
  `.impeccable/review/setups/compare/`.
- Not built: any lap time per setup (that is the review's job, part 6). A setup's name comes from the import below.

**Import, as built** (2026-12-01; code in `server/setups/`, the Setups row of [CODE_MAP](../../CODE_MAP.md)):

- The app reads the `.svm` files of the game's settings folder when a page asks, with no stored copy: the files
  change whenever the driver saves in the garage. A file's car is the vehicle file it was saved with.
- **A driven setup takes a file's name** when it reads the same as the file: same car, and every setting the
  telemetry records that is not per run (the driver's rule above) has the same label in both; a line for a setting
  the recording does not carry never breaks it (driver, 2026-12-01: "Match on recorded settings"). The car's Setups card lists the car's files
  with how many runs drove each; the setup page and the session's setup show the name.
- On this PC (2 files): the game's BMW M4 GT3 Bahrain preset names one setup driven in the BMW on the three
  Bahrain layouts (3 of the car's 12 rows, 30 runs, fixed-setup events and open sessions alike); the bought LMP2 ELMS Le Mans file
  names none, the closest driven setup differs in 13 settings. Opened in the sheet, the BMW file takes every range
  from the car's driven setups; the LMP2 file has one setting no driven LMP2 setup has (front third spring, 1000
  lbf/in), shown without a range.
- **A file opens in the sheet** (built 2026-12-01): a file row on the car's Setups card opens it, and its Compare
  tick shares the two ticks with the driven setups, so a file sits beside a driven setup or another file
  (`?a=file:<folder>/<name>`). A file has no ranges, so each setting takes its range from the car's latest driven
  setup that has it; a setting no driven setup has shows its label with no meter and is never fixed (no range is
  guessed). A car with files and no driven setup opens its latest saved file.
- Files for a seven-gear car never match until a `Gear7Setting` line has been seen.

**Save, as built: server** (2026-12-01; code in the Setups row of
[CODE_MAP](../../CODE_MAP.md)). The driver's decisions the same day: a saved setup is a named copy in the app's own
library for one car, with every value, a note and where it came from; it belongs to a car and a circuit, with a
qualifying or race tag and a dry or wet tag; a driven setup that reads the same takes its name.

- Stored as a setup file reads: per setting its key, position and label, nothing else. A copy of a driven setup keeps
  every setting, per-run ones included (Export needs them); a copy of a file keeps every line, `N/A` ones included.
  Ranges, captions and gear speeds are facts of the car: a saved setup opens in the sheet exactly as a file does.
- A driven setup reads the same as a saved one by the file rule, so the names show on the car's setups and on a
  session's runs (the session's player car only), apart from the file names. Like a file, a saved setup is not
  limited to its own circuit when it names a driven setup.
- The circuit is a layout key with the venue and course, as the car's setup rows name it. A name is unique per car
  and circuit whatever its case (a clash answers 409); another layout of the same facility is another circuit.
- A driven setup opened in the builder starts with the tags of its latest run: `qualifying` for a qualifying session,
  else `race`; `wet` when the driver's best lap of that session was wet, else `dry` (the parser's flag, no new rule).
- A saved setup is overwritten in one request, its identity and values together (`PUT /api/car/:id/saved-setups/:id`,
  2026-12-02); the earlier details-only `PATCH` and values-only `PUT …/settings` are gone.
- The driver's own data, not a cache: the two tables link to no session, file or setup row, and nothing that clears
  or rebuilds derived data touches them. A saved setup outlives its source, and only the driver deletes it.

**Save, as built: UI** (2026-12-01, reworked 2026-12-02; the look in DESIGN.md "Setup Sheet", "Car Setups card" and
"Setup Builder"). The driver, 2026-12-02, on the first build: "the save a copy should be a edit, we have the section
to make the save in another name/override, the track is duplicated. it seems like all this flow is patched together
and not planned together". So one idea: a setup has an identity (name, track, session tag, conditions tag, note, fixed
or open) and values, and the setup builder edits both.

- On the car page, three areas in order: "My setups" (the saved setups, the only ones that change: New setup, and an
  Edit column), "Driven" and "Game files" (never changed), with the shared Compare ticks across all three (driver:
  "the flow is weird to see/edit setup from the car page, we seem to mix the setup we did drive … we should
  streamline these UX flow"). A driven setup shows its saved names before its file names, wherever names show.
- The sheet only shows and compares. Any setup shown alone has "Edit" (to the builder); one of the driver's setups also
  has "Delete", which asks in place and says that driven setups and setup files are untouched. A saved setup opens in
  the sheet like a file: its name as the title, "Saved setup, circuit, session, conditions, rule, saved date", its note
  above the sheet.
- One verb in, "Edit" (or "New setup"): a saved setup opens as it is; a driven setup opens on its values and track,
  named after it ("Spa, 30 Nov") and marked "based on" it, a fixed session's setup fixed; a game file opens on its
  values, named after the file, on the track a new setup starts on (a file names only the game's folder).
- One way out, "Save": over a saved setup (identity and values in one PUT; "Save as new" beside it keeps another), or
  a new one of the driver's setups from a new or based-on setup (a POST with its source). No save form and no
  confirmation: the name is in the builder's heading; a refusal shows in the server's words beside the buttons.
- A copy of a fixed driven setup keeps the session's free settings and is fixed (`saved_setup_free_settings`,
  `fixed_setup`); the sheet trims it like the driven setup. Saved setups from before 2026-12-02 read as open.

**Reading a setup: key points, comparison, explanations** (proposed 2026-12-01; a first key points build (2026-12-02) was taken out the same day: the driver found it "a lot like surface", the reasons repeating the values, with no real why. Before it returns: wire the baseline from the game's per-track default setups (package schema 33, now shipped; falls back to the car's prior driven setup when no package is installed), review the setting effects research first ([SETUP_EFFECTS.md](../../analysis/SETUP_EFFECTS.md)), and connect the driver's own telemetry as evidence; not built; all wording is deterministic and ships with the app):

*Key points.* A short, natural summary above the sheet (the setup page and the session's setup dialog), so the 170
values need opening only to check one. Follows the two-layer shape accepted in
[SETUP_EFFECTS.md §6](../../analysis/SETUP_EFFECTS.md#6-your-setup-explained-aston-martin-vantage-gte-at-road-atlanta-draft):

- **The car's standard**: the values the game keeps the same at every track (e.g. minimum pressure on every car,
  constant camber on GTEs), stated once as how this car is run rather than repeated as a track choice.
- **What this track or setup changes**: 3 to 5 linked driving-feel choices — leading with how the car behaves by
  corner phase (braking, turn-in, mid-corner, exit, fast corners), why, and its trade-off — placing each value in the
  game's range across tracks for that car ("the most wing of any track"), or against the game's per-track default /
  prior driven setup on this circuit.
- **What stands out**: settings at an end of their range, or asymmetric left/right values, explained in driving terms.
- **One line + telemetry checks**: a single-sentence character summary, followed by what the driver's own laps can
  confirm (bottoming, lock-ups, TC cuts, slow-corner push, straight-line speed).
- **Garage vs. cockpit**: per-run values stay out of the setup's identity (the session card shows fuel, brake balance
  and TC apart), and takeaways note when a trade-off can be adjusted in the cockpit on track.
- The car's setups table takes a short signature from the headline points (wing, ride heights), so two unnamed setups
  on one circuit can be told apart.

*Comparison.* Built: tick two setups on the car page. Proposed additions:

- **Start it where the question is**: "Compare with" in the session's setup dialog and on a setup's own page, each
  side with its own picker (the pattern of the lap comparison) instead of going back to the table.
- **Quick picks**: the game's per-track default (schema 33), the setup driven before on this circuit, the setup of the
  driver's best session there in this car, the car's latest setup, a setup file.
- **A setup file as one side**: built with the import (a file opens in the sheet, its ranges from the car's driven
  setups until the package has them); a quick pick for it is still proposed.
- **The differences in words** above the two columns: how many per group, then one line per difference with what it
  does (the explanations below). Only setups of one car compare: ranges and labels differ between cars.

*Explanations.* One entry per setting (about 45), written once and reviewed by the driver from
[SETUP_EFFECTS.md](../../analysis/SETUP_EFFECTS.md): a tight 3-part card — **what it is** (one plain sentence),
**higher / lower** (driving feel by corner phase and its trade-off), and **works with** (1–2 related settings). Shown
only when asked:

- **On a setting's name** (in scope now): hover after a short delay, keyboard focus or a click opens a small panel
  with the entry and the value's place in its range. No icon per row and nothing moves; the name's cursor is the only
  hint.
- **Deferred** (per 2026-12-02 decision, not in the first build): an "Explain changes" switch on comparison rows and
  a standalone "What the settings do" glossary page.
- **Direction comes from garage position + per-setting metadata, never raw label numbers**: some cars count down as
  a setting stiffens (e.g. Vantage GTE dampers `B41` softest → `B1` stiffest) or locks more (LMP2/LMP3 diff ramp
  angles `60 deg` → `25 deg`). Where direction is not known, both ends show and none is picked.
- The wording says "tends to": a setting's effect depends on the others, and the app claims no lap time for it
  (that stays with the review, part 6).

Among themselves: key points, then the comparison's pickers and quick picks, then the explanations (the wording is
the long part), on the pilot car first.

**Next, decided 2026-12-02** (driver, by question dialog): **Reading a setup** comes next, before Export, and within
it **key points first**, then the comparison additions, then the explanations. Revised the same day after the first key points build (driver: "are we coding too quicly?", then "yes start that, we will review it to make sure we understand the ins and out"): the setting effects research comes first (docs/analysis/SETUP_EFFECTS.md), each claim given a verdict by evidence, not by the driver's vote (driver: "the agrees means nothing"); app wording uses only the claims marked true; key points and explanations are built from it afterwards.
Shape of a setup's explanation, accepted the same day ("Yes, keep it", on the Aston Martin GTE Road Atlanta draft,
SETUP_EFFECTS.md §6): first **the car's standard**, the values the game keeps the same at every track (pressure on
every car, camber on the GTEs), said once as how the car is run; then **what the track changes**, as a few linked
choices, each with why, cost and links, each value placed in the range the game uses across its track setups for that
car ("the most wing of any track"), not against the car's file default; then one line; then **what the driver's laps
can confirm**, which leads to proposing changes from driving (the step after).
End goal, refined the same day (driver): GT3s in open-setup races first; the explanation is about **drivability, not
lap time** ("time has too much variable to isolate to setups"). It tells the driver how safe or pointy the car is in
each phase (braking and entry, slow mid-corner, exit, fast corners, kerbs; SETUP_EFFECTS.md §6.4), and which way each
change moves it (§6.5), so the setup can be matched to the driver's style: "this setup could help our driving style or
make the car pointier", as the esports setups aim for.
What the UI shows (proposed and accepted 2026-12-02, "that looks good"), built in this order:
1. **Builder first** (open-setup races): a phase strip (braking and entry, slow corners, exit, fast corners, kerbs),
   each placed safe ↔ pointy against the game's own setups of the car across tracks, moving live as values change;
   and one line for the last change ("Rear bar P2 → P3: more rotation mid-corner and on exit; one click is 10 % on
   this car"). Data: each setting's range across the game's track setups and, for springs and bars, the size of one
   click, both added to the car's setup definition from the package (schema 33 `trackDefaults`, Range values).
   Rules: SETUP_EFFECTS.md §6.4 and §6.5, claims marked True in §10 only.
2. **A Reading block** above the setup sheet (car setups page, "View setup"): one line, the phase strip with the
   track's turns by speed, 3-5 linked choices tied to the turns they serve, the car's standard in one quiet line.
3. **Sheet rows**: the game's band across tracks on the range meter, "the most of any track" only when true, and on
   hover of a name what a change does, the click size, the linked settings.
4. **Compare**: both phase strips side by side.
Not shown: lap time claims, disputed claims, evidence percentages, pressures and cooling.
Built 2026-12-02: steps 1 and 4, and the strip above the setups page's sheet. The strip became four axes (driver:
"Yes 4, 6 is too much"): the balance per phase, then downforce, ride height and stiffness, each against the game's
track setups of the car; levels only as marked steps. Checked against eight hub setups (SETUP_EFFECTS.md §11). Left:
step 2's summary line, turns by speed, linked choices and the car's standard line (and the session's setup dialog),
step 3, and a new setup from the track's game or Coach Dave default.
- Key points: "everything noticable, i'm not an expert in setup so we will tweak as necessary": every point proposed
  below, tuned after the driver reads them.
- Explanations: on **hover of a setting's name** only (no "Explain changes" switch, no page of all entries for now).
  Claude drafts the wording from online setup guidance and vehicle dynamics: what each setting does, what more and
  less do, and which settings move together; the driver reviews it.
- Builder fuel, virtual energy and stops: **keep as today** (the start's values, editable), not from the race plan.
- Shared setups: **no owner** field; everything saved counts as the driver's, the note can say where it came from.
- Seasons: **latest season only** inside a car's setup pages.
- New setup start: the game's default setup for the chosen track, with a Game / Coach Dave choice (package schema 33
  `trackDefaults` is shipped; builder wiring remains).

**Order of the remaining setup steps** (driver, 2026-12-01: the three items above are a scope change, not the next
build; "continue the steps in order that make sense"):

1. Import, the rest: open a setup file in the sheet and put it beside a driven setup. Built 2026-12-01.
2. Save: a name and a note on a setup. Built 2026-12-01.
3. Export: write a setup as a new `.svm`, the writer checked by reading its own file back, pilot car first.
4. Reading a setup: key points, comparison additions, explanations.
5. Build: the garage pages, the app's own, on the car's setup definition (below).
6. The setup review skill (part 6) depends on none of these and can start whenever the driver wants a first review.

**Where a car's setup definition comes from** (driver, 2026-12-01). The builder needs, per car, each setting's
positions and what each position reads. The driver's conditions: an exception to "game values only through the
package" is valid "only … for the setups because it's already something people share online and pay for"; "I don't
want to be the first to distribute the table per car"; "I don't want the setup wizard to be doa when no package is
available". A research round the same day found:

- One open-source setup editor (Simulator Controller) has published a definition file for each of 35 LMU cars since
  January 2025: per setting a range and a step, the rear wing as a list of angles, springs, anti-roll bars and
  dampers as click counts. No named positions and no gear ratios. Its BMW M4 file was read here and matches the
  driver's own setups, except a tyre pressure floor older than the game's current one: such a table ages with game
  updates. Its licence is non-commercial share-alike: it is precedent, never a source.
- Nobody else found publishes a table: the setup shops sell finished `.svm` files, the other open-source tools keep
  only the chosen index and label of a file. Not checked: Reddit, Steam guides, the game's forum and Discord. No
  statement of the game's developer on setups or on extracting data was found.

Decided on that ("Yes that's a good compromise"), three levels, each adding to the one before:

| Level | Source | What the builder has |
|---|---|---|
| Nothing but this PC | The driver's telemetry (each setting's range), setup files, and the labels already driven or saved | Every car driven with telemetry: its ranges; the labels of evenly stepped numeric settings, computed from two known points (on the BMW M4 every numeric setting with three or more known points is evenly stepped); a named position never used shows as its place ("position 7 of 12") |
| Shipped with the app | A file generated in this repository from the package, regenerated at each game update | Ranges and steps for every listed car, driven or not: the level already public |
| Package | The exporter's setup definition (part 3, request 3) | Each position's own label (bar sizes, spring rates, wing plates) and the gear ratio sets |

Still to settle when step 5 starts: the generated file's shape and its tool; how a learned definition is kept (on
read, like the setup key, or stored); what the builder shows for a car with no source at all.

**Build, as built** (2026-12-02, first version; code in the Setups row of [CODE_MAP](../../CODE_MAP.md), the look in
DESIGN.md "Setup Builder"). Of the three levels, only the package level exists. The builder opens by "Edit" on any one
setup (`/car/:id/setups/edit?setup=<slot>`) or by "New setup" (`/car/:id/setups/new`), for a car the package has a
setup definition for (else "New setup" is disabled with the reason, and no Edit shows); a driven setup or a file is
never changed, its Save makes a new setup of the driver's (2026-12-02, above). It is the sheet made editable, < and > side
by side after each value; a change shows the value now and its signed step count in the neutral accent, the start in
the hover, the count being the row's reset. A saved setup saves over or as new, a new setup is saved (`{defaults:
true}` as the source), a driven setup or a file is saved as new (its own source); the fuel and virtual energy step like any setting (driver, 2026-12-02: "the fuel can be changed
for a setup", reversing the first build's "kept from the start"); the planned stops and stop fuel are not builder rows
(not in the game's garage); "Symmetric" links the wheels by default; a setting the saved setup lacks starts at the car's
default, marked until touched; unsaved changes (values, identity or rule) ask once before leaving by an
in-app link or a reload (the browser's Back button cannot be held with the app's `BrowserRouter`).

- New setup (2026-12-02, driver: "we should have a button to create a new setup, default to a track but should be able
  to change the track"): every garage setting at the definition's `defaultPosition` (`defaultSetupRecord`), nothing
  marked default; the heading's one Track control opens on the car's latest session's circuit, else the driver's
  latest, else the first (`CarSetups.latestCircuit`). Another track refetches the definition with `?layout=` and
  rebases; any setup's track moves the same way and is saved with it by "Save".
- Fixed stays fixed (2026-12-02, driver: "if we edit a fixed setup we can only edit the fixed setup values"): a fixed
  saved setup steps only its free values; locked rows are readouts hidden until "All settings" (hover "locked by the
  fixed setup session"); the heading's Rule (Fixed | Open) turns it open, saved with the setup; the server refuses a
  locked key. A driven setup of a fixed session opens fixed the same way.

- A car takes the definition serving most of its vehicle ids; a note names how many of its versions use another.
- Upgrades (2026-12-02, revised the same day): the game picks the upgrade levels per track, so the builder offers
  none and a save carries none. Each garage upgrade type whose levels change a range or a label of a setting the
  builder shows (tyre compound lists included; never one that only moves defaults; an AI-only type is the package's to
  leave out) applies its level 0; a type the package lists no level 0 for applies nothing (its first level is the base
  rows). A level applies its lines as the game reads them: a range replaces the count, first and step; a label replaces
  the base's at its position, the others stay (the GTE Le Mans wings keep their P1 to P7 plates on the new range); `=`
  and `-=` move the default. The first version offered one field per type and opened on the level the start fits; it
  was removed with the choice.
- Track-picked upgrades (2026-12-02, package schema 30): a type whose levels name `circuits` (layout keys) is the track's. The definition asked with a layout (`?layout=<layoutKey>`) applies the level naming that
  layout over the base (only the axle compound lists); another layout or none keeps the base lists. The builder asks on
  its track's layout (the saved setup's circuit, or the new setup's track). A save sends the
  layout it was built on and is checked on its own circuit's layout: a compound pick moves to that list by name, and
  one the list lacks is refused naming the compound and the circuit.
- A position's label: the package's text, else derived as the car's stored labels write it once two stored positions
  agree, else, when only one trailing bracketed part keeps the stored labels apart (fuel's laps, which follow the
  recording's track: "8.0L (3.8 laps)"), the value alone at every position ("46.0L"), else the label seen at that
  position, else "n of count". Only recordings with the definition's number of
  positions count (the Ginetta brake pressure went from 21 to 26 positions after 2026-09-18: "78 kgf (98%)" then, "78
  kgf (87%)" now, both right).
- Tyre compounds: each wheel picks from its axle's list in its own dropdown, a tyre of the 2x2 square (`setBuilderCompound`), the package labels of the definition's front and rear
  compound settings, matched to the start by label (a wheel's position indexes its tyre set; "98% Medium" is Medium);
  saved under the wheel's key with the plain name, the axle line too once both wheels of the axle name one choice. A car
  whose package has no lists keeps the start's compounds.
- The per-gear upshift revs are left out: the definitions list them, but no setup file writes them and no recording
  carries them.
- Not in this version: the shipped ranges file and learning a definition from telemetry (levels 1 and 2), Export.

### 6. Setup review skill

A repository skill beside the race review. Per drive: the setup used, what the telemetry shows that a setting can
move (balance by corner phase, tyre temperature spread and wear per wheel, slip, ride height and bottoming, top speed
against the class, brake temperatures), the driver's own complaint, then at most a few changes with the reason and
what should move. The next drive's review checks whether it moved. Each change and its result is one row in an
evidence log, so the rules are written from results and not from a textbook.

### 7. Rules in the app (later)

A rule moves into the app when several reviews agree on it, with the same priority form as coaching
(`estimatedTimeLoss * repeatability * confidence`) and fixed, reviewed wording. Until then the app proposes nothing.

## Open questions for the next round

- **Seasons inside the setup pages**: the list and the car page are per model (decided). The `.svm` names the season
  (`BMW_M4_LMGT3 GT3 WEC2026`): if ranges or presets differ by season (exporter to say), the setup pages pick a season
  inside the car.
- **Setup scope**: a saved setup belongs to car + layout. Also to session type (qualifying, race) and to dry or wet?
- **Fuel, virtual energy and stops** sit in the `.svm`. Does the builder take them from the race plan, or leave them
  as the game's values? (The driven-setup pages already treat them, and the cockpit adjustments, as per-run values
  outside the setup.)
- **Garage look**: settled 2026-12-01. The garage pages are the app's own, built straight in the app as other setup
  tools do (driver: "this will reduce the plugin jobs"); the exporter ships no page definitions. The per-car values
  follow the three levels in part 5. Left open: the pages' tabs and order, to be shown to the driver as a mock
  before the build.
- **A file's setting the telemetry does not carry**: the LMP2 file sets a front third spring that no driven LMP2
  setup has, so by the current rule no file of that car can ever name a driven setup, and the sheet marks the row
  as a difference. The driver asked for the truth first ("check with the package session"). The exporter's answer
  (2026-12-01, [SVM_ANALYSIS](../../analysis/SVM_ANALYSIS.md)): it is a real, adjustable setting of five positions
  on both Oreca variants, and the telemetry simply leaves it out, so a driven Oreca setup's front third spring is
  unknown to the app. Settled 2026-12-01, the driver's choice "Match on recorded settings": a file or saved setup
  names a driven setup when every setting the telemetry records for it reads the same; a line the recording does not
  carry no longer breaks the match (the name can be wrong on that one setting), and beside a driven setup the sheet
  shows the file's value and "not recorded" on the driven side, never a difference. Still open for Export: a setup
  exported from a driven Oreca setup cannot state that setting.
- **Other drivers' setups**: shared setups are often someone else's. Imported setups carry an owner so "mine" is never
  guessed.
- **Reading a setup** (the proposal in part 5): which key points lead (the list proposed, or others the driver
  reads first); explanations on hover of a name, or a switch that shows them for a whole group; who writes the first
  draft of the wording and how the driver reviews it (one batch per group?).
- **Km driven**: completed laps only, or also the part laps?
- **Wheel rates and aero**: without the physics model the review reasons in setting positions and measured results,
  not in N/mm or downforce. Enough to start?
