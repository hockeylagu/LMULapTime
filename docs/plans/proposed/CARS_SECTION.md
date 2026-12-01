# Cars section (proposal)

Proposed 2026-12-01. Parts 1 and 2 (car list, car page) are built; the rest is not. Decisions are the driver's answers of
2026-12-01.

## Outcome

A new "Cars" entry in the navigation, beside Tracks:

- **Car list** (`/cars`): every car of the game grouped by class, each with its picture, the driver's best laps, laps,
  km and sessions. A small dashboard on top: most used cars, most used circuits, and per class the driver's pace
  against the benchmark over time.
- **Car page** (`/car/:id`): picture, facts from the game's files, the driver's numbers with the car, a 3D showroom
  with the cockpit view, and the car's setups.
- **Setups**: see the setup of each recorded session, build one on pages that follow the game's garage, save it,
  compare two, and export it to the game.
- **Setup tuning**: first a Claude session per drive (the setup review, like the race review). A tuning rule is coded
  in the app only once several reviews agree. Deterministic, no AI at runtime.

## Decisions (driver, 2026-12-01)

| Question | Decision |
|---|---|
| First part to build | Car list and car page, on data the app already holds |
| Source of setting ranges, steps and labels | The package (the exporter reads the car archives); not the running game's garage |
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
- Not built: the picture, the 3D showroom and the setups (parts 3 to 5); no dry/wet split in the circuits table.

### 3. Package additions (exporter, `LMUTrackPipeline`)

Its own session owns the exporter. Requested, in this order:

1. A picture per catalog record, for every car: an outline SVG (the car's lines only, drawn by the app in a muted
   role like the bundled track outlines) for the list, and a full-detail PNG that the car page may use.
2. Facts per record: engine, power, weight, drivetrain, tank, hybrid, gears, rev limit.
3. Setup definition for the BMW M4 GT3: every setting with its section, range, step, label per position, default,
   which ones are fixed, and what "symmetric" links; the game's preset setups for that car; its tyre windows.
4. The same for the rest of the GT3 class, then the other classes.

The contract change lands in the exporter's `shared/contract` and reaches the app by `sync-contract`; game values
come only through the package, never as app defaults.

### 4. 3D showroom

The car page draws the body with the replay scene's own materials and lights: orbit outside, the cockpit camera
inside, a livery picker over the record's vehicle ids, and a rev sweep on the dash from the readout's rpm range. Uses
the usual 3D controls. No new renderer and no second material path.

### 5. Setups: see, build, save, export

- **See**: decode `CarSetup` of the driver's runs into normalized rows (setup, setting, position), linked to the
  session. The session and car pages show the setup driven; two setups compare side by side with only the differences
  marked.
- **Import**: read `.svm` files from the game's settings folder (read-only for files the app did not write).
- **Build**: pages that follow the game's garage tabs and its controls, each setting stepping through the package's
  positions and showing the game's own label. Start from a preset, a driven setup or a saved one.
- **Save**: named setups in SQLite per car and layout, with notes and where they came from.
- **Export**: write the `.svm` (decision above). The writer round-trips: a file read and written again is
  byte-identical apart from the name, checked on the game's presets.

The `.svm` contract (sections, index/label form, the header lines, what the game ignores) gets its own format spec
when the reader is written.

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
  as the game's values?
- **Garage look**: the builder needs the garage's tabs and controls as they are. Screenshots from the driver, or the
  game's own page definitions if the archives hold them (exporter to say).
- **Other drivers' setups**: shared setups are often someone else's. Imported setups carry an owner so "mine" is never
  guessed.
- **Km driven**: completed laps only, or also the part laps?
- **Wheel rates and aero**: without the physics model the review reasons in setting positions and measured results,
  not in N/mm or downforce. Enough to start?
