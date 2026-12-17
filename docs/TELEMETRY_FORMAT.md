# LMU Telemetry Format

## Scope

This document describes the official telemetry database produced by Le Mans Ultimate (LMU). LMU's built-in telemetry exporter writes a DuckDB database containing one table per channel plus catalog tables.

The verified telemetry directory is:

```text
C:\Program Files (x86)\Steam\steamapps\common\Le Mans Ultimate\UserData\Telemetry
```

It contains a session database such as `Bahrain International Circuit_P_2026-09-13T20_33_32Z.duckdb` and a telemetry channel configuration file, `config.json`.

## Official DuckDB data flow

```text
LMU
  -> UserData\Telemetry\<session>.duckdb
  -> DuckDB client or application importer
```

## DuckDB ingestion contract

The inspected capture was opened with DuckDB v1.4.4. It contained 101 tables:

- 58 channel tables listed by `channelsList`.
- 40 event definitions listed by `eventsList`.
- `metadata`, `channelsList`, and `eventsList` catalog tables.

The database uses one table per channel. Channel names are human-readable and include spaces, so always quote identifiers. The common table shapes are:

| Channel kind | Columns | Example tables | Meaning |
| --- | --- | --- | --- |
| Continuous scalar | `value FLOAT` | `Engine RPM`, `GPS Time`, `Ground Speed` | Samples are ordered by insertion and use the configured channel frequency; there is no per-row timestamp column. |
| Continuous four-wheel | `value1`..`value4 FLOAT` | `Susp Pos`, `TyresPressure`, `Wheel Speed` | Values are ordered front-left, front-right, rear-left, rear-right. |
| Timestamped scalar/event | `ts DOUBLE`, `value` | `Gear`, `Lap`, `ABS`, `Current Sector` | `ts` is elapsed session time in seconds. These rows represent changes/events and are sparse. |
| Timestamped four-wheel event | `ts DOUBLE`, `value1`..`value4` | `WheelsDetached`, `TyresCompound` | Timestamped per-wheel state or event values. |
| Catalog | `metadata`, `channelsList`, `eventsList` | See below | Session metadata and channel/event declarations. |

Observed catalog schemas:

```text
metadata(key VARCHAR NOT NULL, value VARCHAR)
channelsList(channelName VARCHAR NOT NULL, frequency INTEGER, unit VARCHAR)
eventsList(eventName VARCHAR NOT NULL, unit VARCHAR)
```

`config.json` describes enabled channels and requested frequencies. `channelsList` is the authoritative list for a particular database, because it reflects what was actually captured. The configuration observed beside the sample database includes channels such as `GPS Time`, `Engine RPM`, `Throttle Pos`, `Brake Pos`, `TyresPressure`, and `Wheel Speed`, with frequencies from 1 Hz to 100 Hz.

Read the catalog before reading channel tables:

```sql
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_type = 'BASE TABLE'
ORDER BY table_schema, table_name;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'main'
ORDER BY table_name, ordinal_position;

SELECT * FROM metadata ORDER BY key;
SELECT * FROM channelsList ORDER BY channelName;
SELECT * FROM eventsList ORDER BY eventName;
```

Do not infer a DuckDB schema from another telemetry schema. Record the database path, DuckDB version, table list, column types, timestamp units, coordinate system, and configured frequencies before implementing ingestion. The current sample has no foreign keys or common sample ID visible in the channel tables.

For continuous channels without `ts`, use `GPS Time` as the master 100 Hz timeline when present. Lower-frequency channels are aligned by sample order and their declared frequency; do not manufacture a timestamp by multiplying a row number until the channel frequency and session start are known. Timestamped tables should be joined by nearest `ts` at the required tolerance.

Lap extraction finds the first insertion-order GPS sample at or after each boundary inside DuckDB,
then returns only that inclusive timestamp window to JavaScript. `row_number() OVER ()` captures
the same insertion order as continuous channel reads; see [DuckDB order preservation](https://duckdb.org/docs/current/sql/dialect/order_preservation).
This avoids assuming timestamps are monotonic or physical row IDs are contiguous. Missing starts
fall back to index zero; missing ends use the last sample. Missing/empty GPS tables retain the
declared-frequency fallback. Duplicate/regressing timestamps, null/NaN handling, lower-frequency
channel offsets and preceding event state preserve the former full-timeline extraction semantics.
The bounds aggregate still scans the GPS column internally; only result transfer/object allocation
is restricted to the lap window. No exporter file, stored cache shape or cache version changes.

### CarSetup metadata

The `metadata` row `CarSetup` holds the setup the run left the garage with, as a JSON object (every file checked
2026-12-01, 391 files). Its keys are one entry per setting plus `gearGraph` and `symmetric`. A setting key reads
`VM_<NAME>` for a whole-car setting and `WM_<NAME>-W_<FL|FR|RL|RR>` for one wheel's; every file carries the same 170
setting keys whatever the car, so settings a car does not have are present too. A setting entry:

| Field | Meaning |
| --- | --- |
| `key` | The setting key again. |
| `value` | The setting's position. |
| `minValue`, `maxValue` | The positions the setting may take run `minValue` .. `maxValue - 1` (virtual energy: 0 .. 100 with `maxValue` 101, "22%" at 22). `minValue` is mostly 0 (a rear wing from 10 and ride heights from 1 or 2 also seen). A fixed setting has one position. |
| `stringValue` | The game's label of the position ("8.8 deg", "P3 20x2mm", "51.5:48.5", "B20"); may carry leading or trailing spaces. |
| `caption` | Optional: the game's own name of the setting on this car ("Max Pedal Force", "DIVE PLANE", "Wheel Range (Lock)"); may be blank. |
| `available` | False for a setting the car does not have. |
| `isFreeSetting` | Per setting, whether the recording's session let the driver change it: false for a setting the session fixed, true otherwise. A fixed-setup session leaves some settings free (see fixed setups below). |
| `lastSavedStringValue`, `numChangesValue`, `diffComparisonValue` | Not read; see [analysis](analysis/TELEMETRY_ANALYSIS.md). |

A setting the car does not have reads `N/A`, at one position or at several (upshift revs, a planned stop's fuel), or
has `available` false; every unavailable entry reads `N/A` except virtual energy, which reads `0%` on cars without
it. A one-position setting with a real label ("Fixed", "Non-adjustable", "3.60 cm") is a setting the car has.
Labels, not positions, identify a choice: a tyre compound can carry one label at different positions between runs.

Fuel reads by whether the car has virtual energy. With `VM_VIRTUAL_ENERGY`, `VM_FUEL_LEVEL`'s label is the fuel
ratio ("0.68" to "1.20") and `VM_FUEL_CAPACITY` is a one-position entry whose label is the fuel in litres
("25.8L (12.1 laps)"); without it, `VM_FUEL_LEVEL`'s label is the fuel in litres ("34.0L (10.4 laps)") and the car
has no `VM_FUEL_CAPACITY`. The app names `VM_FUEL_LEVEL` "Fuel ratio" or "Fuel" by that, and `VM_FUEL_CAPACITY`
"Fuel". A setting with one position in both of two setups is a readout: comparisons never count it as a difference.

A session's setup is open or fixed. Counting only settings the car has, either every setting is free (open: 189
files, 124 sessions) or some are not (fixed: 202 files, 157 sessions); no file has nothing free, and no session has
files of both kinds, in practice, qualifying and race alike. A fixed session frees 15 to 21 settings (18 to 24 keys, a
wheel's compound one key each), set by the car's class (6 patterns): always brake balance and migration, brake pressure (pedal force), steering lock, traction control
(on/off, map, power cut, slip angle), electric motor map, regeneration level, fuel level, planned stops and every tyre
compound; in some classes also fuel capacity and virtual energy, ABS and its map, the brake ducts (in recordings from 2026-09-23 on, after the game's V1.4.2 update: see
[analysis](analysis/TELEMETRY_ANALYSIS.md)), stop 1 fuel or the front handbrake pressure.

`gearGraph` is `{ kiloRPM: number[20], numForwardGears, topSpeed: number[10], unit: 'kph' }`. `topSpeed[0]` is 0,
`topSpeed[1..numForwardGears]` is each forward gear's top speed in `unit`, rising, and the rest is 0. `kiloRPM` is
not read. `symmetric` is a boolean (true in every file checked).

The app (`server/telemetry/carSetup.ts` → `server/core/setups/`) stores per setting it has its key, position, first
and last position, trimmed label and trimmed caption (none when blank), per forward gear its top speed to 0.01 kph,
and `symmetric`. A setup is stored once per content (`car_setups.content_hash`). Settings that are per run (the load,
not the setup: fuel level and capacity, virtual energy, planned stops and their fuel: `isPerRunKey`; the cockpit
adjustments, compounds, pedal force and steering lock are setup) are left out of the same-setup key, which is computed when read and never stored (`carSetupKey`), so two runs that
differ only per run drove the same setup. Each file links to its setup in `telemetry_file_setups` (no setup: NULL, not
read again), with `fixed_setup` set when a setting the car has is not free: the session's rule, kept on the link so it
never splits a setup's content. For a fixed file the reader also keeps the keys of the settings the car has that stay
free (`isFreeSetting` not false), one row each in `telemetry_file_free_settings`, written with the link; an open file
has none. A fixed file catalogued before these rows were kept has none either, so the catalog reads it once more (the
same content gives the same setup row); a fixed file whose recording is gone keeps none, and its free settings are
unknown. Setup rows outlive their files, the lap cache and the "clear telemetry cache" action.

### Native lap cache

The key of `telemetry_lap_cache` is the recording filename and requested replay lap number.
The native lap number inside the payload can differ by one. Version `v15` writes
`telemetry_br` as [LMTB v2](REPLAY_CACHE_FORMAT.md). The header retains the native lap number,
duration, count, sample rate, ISO 8855 sign convention and optional setup and sector indices.
Columns retain native times, precision and missing samples. The cache returns v15 columns intact.
Fusion materializes the selected lap once and writes VCR geometry and fallback channels onto
request-owned points: the replay's states (pit, limiter, TC/ABS, headlights, rain light, weather) held to its next
sample, and the measured motion DuckDB lacks (yaw rate, car-frame velocity, wheel angular speeds) interpolated. On a cache miss the DuckDB reader supplies point objects. Fusion
copies them before writing because concurrent requests may share a read. Track projection isolates
four-wheel tuples, edge samples, metadata and child laps. A line cut reuses owned interior
samples and constructs the boundary samples. Shared VCR inputs retain the defensive copy. The HTTP response remains JSON.

The catalog compares path, byte length and modification time rounded down to milliseconds.
A different value starts a new generation. This inexpensive check cannot distinguish a replacement
that preserves all three values. When a name is reused, one transaction moves retained laps,
setup and free settings with the previous owner to a reserved archive key. Its SQL file path is
empty and the original provenance remains in `metadata_json`. The new recording starts unclaimed.
Matching rule v6 retains owners for archived evidence, rejects failed enrichment and tied owner
windows, and checks the catalog generation on link publication. The lap writer checks the file and
session ownership again after compression. A changed file waits for a scan.

Strategy, tyre wear and setup review require the source recordings. They read session-owned files in
filename order and skip missing or replaced files. Strategy checks each recording again after reading
lap end states. The earliest file keeps any duplicate lap numbers.

Replay, sequence maps and setup review use the selection rule in `server/telemetry/nativeLap.ts`.
When reading source files, compare positive intervals across the session before reading channels.
Candidates must be within 0.5 seconds of the requested duration when known. Prefer the requested number or one lower,
then the smallest duration error, then the requested number. An indistinguishable repeated
number remains unresolved. Duration alone must identify a single candidate. The reader uses
that interval's exact start and end on the native clock. Setup review uses the same interval for
telemetry samples and additional channel averages even when lap numbers repeat. The replay service
keeps VCR when no interval can be selected. A hit uses the cached number and duration without
re-opening the file.

The replay service shares identical in-flight loads and admits at most two distinct loads per
service. Brotli runs in the libuv worker pool. Column conversion and point reconstruction run on
the caller thread. Archived files are excluded from age and byte eviction. Only v15 rows are readable (v15 re-reads the G forces of LMU 1.5 recordings; v14 rows miss and are re-read from their files).
Other versions miss. Opening the database does not rewrite any row. To read a v13 backup, use
the pre-migration reader at commit `296cba72d`. Preserve the backup
before upgrading an older database, especially if the original recordings are missing.
Offline conversion must preserve both lap numbers, source ownership and update times. Validate
every reconstructed lap against its stored values, including unavailable recordings, before
replacing a closed database. Reusable SQLite pages only reduce file size after compaction.

### Historical storage proposal (not the implemented schema)

The application currently stores recording metadata in `telemetry_metadata` and processed lap
channels in `telemetry_lap_cache`; ownership and source-file versions govern reuse. Sessions use
normalized session rows, and a session can own multiple DuckDB files. See [CODE_MAP.md](CODE_MAP.md)
for the implemented stores and invalidation rules. The following channel-row model is an earlier
proposal, retained for context; it is not a migration instruction or a description of existing tables:

- `sessions`: one row per recording/session and source metadata.
- `telemetry_samples`: one row per channel and sample index or timestamp.
- `wheel_samples`: four values expanded from a `value1`..`value4` row, keyed by channel and sample.

Use a stable `session_id` plus `(channel_name, sample_index)` for continuous rows and `(channel_name, ts)` for timestamped rows. Keep raw source columns and the original DuckDB path alongside derived metrics so parsing changes can be replayed without data loss.

## Sign conventions (ISO 8855)

### Handling detection inputs

Client dynamics use finite native DuckDB G values before geometric estimates, independently per
axis, including the combined-G and inferred grip calculations. `accelerationProvenance` identifies
telemetry versus derived acceleration after processing; reprocessing does not promote estimates to
measurements. Missing or nonfinite channels retain the VCR speed/yaw-based fallback.

Understeer evidence uses sustained loss of lateral response (`abs(a_y) / v²`) while steering
increases when native lateral G is available. This avoids relying only on replay heading interpolated
onto the telemetry timeline. VCR-only evidence uses yaw/speed response. Both paths still require a
steering-balance candidate, sustained evidence and, when comparing laps, a significant local deficit.
Oversteer retains sideslip/rotation evidence, using native lateral G when available. TC intervention
alone establishes neither oversteer nor scrub; deceleration during active TC is excluded from the
scrub-drag test. These are handling hypotheses, not measured axle slip or causal time-loss estimates.

The inspected 2026-10-24 Algarve and 2026-10-14 Laguna Seca native files provide 100 Hz steering,
ground speed and wheel speed, and 10 Hz G channels; neither catalog contains lateral tyre slip.
Wheel-speed differences alone are not treated as measured tyre slip. Rates and availability remain
per-file catalog facts; no live recording is required for this detection path. Road banking and other
force contributions can affect measured G, so it does not establish tyre saturation on its own.

Both native-telemetry and VCR handling balance use the selected vehicle's optional plugin wheelbase
and base-default steering calibration ([plugin contract](PLUGINS.md)); a DuckDB lap uses its run's own lock instead
(`setupSteering`, below). Steering input retains the
normalized ±270° chart scale; road-wheel angle is `steerYaw / 270 * defaultSteeringLockDeg`,
equivalently `steerYaw * defaultSteeringWheelRangeDeg / 540 / steeringRatio`. Wheelbase enters
the kinematic turning demand. Missing plugin fields use the historical approximate calibration.
Plugin steering is labeled `plugin-default`, not a measured wheel angle. No per-class equality is assumed.

A DuckDB recording's `CarSetup` metadata (a JSON object of setup entries) holds the run's steering lock in
`VM_STEER_LOCK.stringValue`: the steering wheel's rotation lock to lock, then the road wheels' lock in brackets,
written as `524deg (18.5deg)`, `440 (17) deg` or `516 deg(19.7 )`. The reader turns it into one calibration,
`setupSteering = { steeringWheelRangeDeg: 524, steeringRatio: 524 / 2 / 18.5 }`, carried on the lap (and its cache
row) and labeled `setup`; replay-only laps keep the plugin default, since a rival's setup is unknown. The
recording holds no in-game FFB strength (metadata keys checked 2026-11-26), so `ffbPct` compares two laps only at
the same FFB setting.

Normalized vehicle dynamics follow ISO 8855:2011 vehicle axes (x forward, y left, z up), and ASAM OpenDRIVE's
`t` (positive left of the reference line, the same sense as ISO 8855 y) for the offset from the track
centerline. Views put the positive side up on charts and label it left.

Reference: [ISO 8855:2011](https://www.iso.org/standard/51180.html), clauses 2.3, 2.8 and 2.10
(right-handed axes, earth-fixed axes and vehicle axes).

### Map and native coordinates

Positions `x`, `y`, `z` and orientations `rotX`, `rotY`, `rotZ` retain the **native LMU frame**:
`x/z` are horizontal metres and `y` is elevation. They are not ISO vehicle-axis components.
An ISO earth-fixed representation can be chosen as `(X_E, Y_E, Z_E) = (z, -x, y)`;
the horizontal bearing and origin are arbitrary. Detailed track packages remain in native LMU
coordinates so replays, timing gates, boundaries and surface polygons share the same frame.

The SVG map draws native `x` right and `z` up (screen y is inverted); native
`atan2(dx, dz)` therefore increases clockwise. ISO yaw rate negates its derivative. A native
forward tangent `(tx, tz)` has left normal `(-tz, tx)`, used for positive centerline offset.
`rotY = 0` is a valid body orientation, not a missing-data sentinel.

The 3D viewer converts the native left-handed frame to Three.js's right-handed frame with
the display-only mapping `(X, Y, Z) = (x, y, -z)`, after subtracting a common origin. The same
reflection applies to surfaces, cars, trails and camera targets. Its overhead projection agrees
with the SVG map (+X right, native +Z up). Stored telemetry, station distances and timing remain
native; this renderer conversion requires no parser/cache version change.

The 3D car uses available native yaw/pitch/roll as Y-X-Z body attitude, interpolating rotations
with quaternions only across continuous poses. Recorded body Y is preserved, including heave;
road elevation is not substituted for it. `rideHeight` is FL/FR/RL/RR in millimetres and is shown
separately when present. Adding it to body Y would count vertical motion twice. Missing attitude
channels retain the available orientation; individual wheel contact and model-origin calibration
remain approximate. This display behavior does not change stored channels or derived metrics.

The car's map arrow shows **inertial load transfer**, opposite the acceleration vector: left-turn
acceleration moves load right, and braking moves load forward. Its numeric tooltip uses ISO
acceleration signs. Screen coordinates are display coordinates, not vehicle axes.

### Channel signs

| Field | Positive | Source and conversion |
| --- | --- | --- |
| `accelLonG` | Accelerating (braking is negative) | DuckDB `G Force Lat` negated up to 1.42, `G Force Long` as is from 1.5; replays (cache v10): the recorded acceleration on the car's x axis; computed from speed only for older rows |
| `accelLatG` | Left turn (a_y toward the car's left) | DuckDB `G Force Long` up to 1.42, `G Force Lat` from 1.5, as is; replays (cache v10): the recorded acceleration on the car's y axis (`replayPose.ts`); `v · r / g` only for older rows |
| `yawRateDeg` | Turning left (counter-clockwise seen from above) | Replays (cache v10): the recorded angular velocity, negated; DuckDB laps take the replay's, between its samples (`telemetryFusion.ts`); computed from the heading's rate only for older rows |
| `slipAngleDeg` | Velocity left of the nose (nose right of travel, a right-hander at speed) | Replays (cache v10), and DuckDB laps through the replay's velocity: `atan2(velocityLat, velocityLon)` from the recorded velocity; nose heading minus velocity heading only for older rows |
| `steerYaw` | Steering left | VCR wheel position and DuckDB `Steering Pos` negated at decode |
| `steerTorqueNm` | Column torque turning the wheel left | DuckDB `Steering Shaft Torque` (Nm) negated at decode |
| `ffbPct` | Force feedback turning the wheel left | DuckDB `FFB Output` (% of the wheel base's peak, ±100) negated at decode |
| `driverForcePct` | The driver's hands pushing the wheel left | `-ffbPct` after a centred 0.15 s mean, on the full-rate lap (`shared/domain/vehicles/steeringForce.ts`); `steerHoldStill` and `passiveCounterSteer` mark its two moments, set only where true. Laps without DuckDB telemetry, of a car in `steering_force_fit`: estimated in the client from `accelLatG` and `understeerDeg` (`estimateFfbPct`), flagged `driverForceEstimated`, with no `steerHoldStill` |
| `lateralOffsetM` | Left of the centerline | Track projection onto the left-hand normal |
| `understeerDeg` | Understeer (oversteer negative) | Not an axis; independent of turn direction |

Replay acceleration derived from speed and yaw assumes approximately planar motion and small
sideslip. When orientation is absent, the sideslip fallback (`-0.85 degrees/G`) is a heuristic,
not a measured ISO beta; beta's sign cannot generally be inferred from turn direction alone.
These conventions establish coordinate and sign consistency, not full ISO certification of
every estimated vehicle-dynamics quantity.

LMU's own data is right-positive for steering and heading. Its DuckDB G-force channels changed with LMU 1.5:
up to 1.42 their names do not match their content; from 1.5 each holds what it names, ISO signed. A recording
carries no game version, so each lap takes its layout from its own samples (`duckDbGLayout`,
`server/telemetry/duckdbGForces.ts`): the longitudinal channel is the one that follows the lap's speed change.

| LMU source | Holds | Mapping |
| --- | --- | --- |
| DuckDB `G Force Long`, up to 1.42 | Lateral G, positive in a left turn | `accelLatG = value` (`normalizeDuckDbGForces`) |
| DuckDB `G Force Lat`, up to 1.42 | Longitudinal G, positive under braking | `accelLonG = -value` |
| DuckDB `G Force Long`, 1.5 | Longitudinal G, positive accelerating | `accelLonG = value` |
| DuckDB `G Force Lat`, 1.5 | Lateral G, positive in a left turn | `accelLatG = value` |
| DuckDB `Steering Pos` (%) | Steering, positive to the right | `steerYaw = -value / 100` |
| DuckDB `Steering Shaft Torque` (Nm) | Car-side column torque, positive to the right | `steerTorqueNm = -value` |
| DuckDB `FFB Output` (%) | Force sent to the wheel base, positive to the right | `ffbPct = -value` |
| VCR `steer10` | Steering wheel, positive to the right | `steerYaw = (512 - steer10) / 512` |
| Heading `atan2(dx, dz)`, `rotY` | Grows clockwise seen from above (turning right) | Yaw rate negated |

Evidence (2026-10-05):

- **GPS ground truth.** The 10 Hz `GPS Latitude`/`GPS Longitude` track is synthetic but not mirrored:
  its heading winds +360° per lap on clockwise Bahrain and Monza. Its right-turn rate correlates with
  `G Force Long` at r = −0.76 (Bahrain Q), −0.76 (Monza Q) and −0.80 (Algarve Q), and with
  `Steering Pos` at r = +0.59 (Bahrain) and +0.65 (Monza). `G Force Lat` does not correlate with it
  (|r| < 0.07).
- **G layout by game version (2026-12-17).** On 39 laps against each lap's own speed change (±0.25 s) and ISO
  steering × speed²: 1.42 (11 laps) `G Force Lat` r = −0.95 to −0.99 with the speed change, `G Force Long`
  r = +0.86 to +0.94 with steering; 1.5 (28 laps) `G Force Long` r = +0.97 to +0.99 with the speed change,
  `G Force Lat` r = +0.82 to +0.95 with steering. The other channel stays within |r| ≤ 0.15 in every lap. Against
  the replay's recorded acceleration (24 race/qualifying laps) the mapped axes agree at r = 0.94 to 1.00.
- **LMU heading.** In LMU local x/z, `atan2(dx, dz)` grows through right turns: the plugin centerlines
  wind +360° on clockwise circuits (Bahrain, Monza, Spa) and −360° on counter-clockwise ones (COTA,
  Interlagos, Imola). `rotY` turns the same way (r = +0.93 against the path's right-turn rate,
  Bahrain Q1 13).
- **VCR steering.** Replay `steer10` is right-positive: r = +0.95 against the path's right-turn rate for
  three AI cars of the same Bahrain replay.

Stored data: replay trajectory blobs and DuckDB lap-cache rows hold ISO 8855 steering and carry
`signConvention: 'iso8855'`. Older right-positive rows were flipped once by the offline binary lap
rewrite (2026-10, [current cache format](REPLAY_CACHE_FORMAT.md)) from their stored blobs, so deleted replays
kept their only copy and no replay needed decoding again; reads apply no fix. Lateral offsets are not stored: they are reprojected whenever
a trajectory is served.

## Complementary live capture

The app now records supplemental player evidence into its own per-session DuckDB files, independent
of dashboard clients. This schema differs from LMU's native telemetry exporter described above.
Six verified ISO 8855 vehicle velocity/angular-velocity values augment measured yaw and body-slip
charts; native telemetry G values are preserved. Normalization version 3 also records 28 wheel
velocity/camber/dynamic-toe/tyre-deflection values, using conventional ISO scalar signs and finite/unavailable handling.
Version-1 recordings retain their original catalog; their motion signs are corrected at read time.
Sparse impact magnitude/time, dictionary-encoded per-wheel terrain, opaque player upgrade packs,
condition/weather/REST observations and versioned fuel/VE forecast/outcome
events support analysis without inventing unavailable measurements.

Capture only covers sessions driven while the backend records. XML identity, completed-lap anchors
and XML game patch establish ownership. Unknown timing and coverage gaps remain explicit.
See [Live capture format](LIVE_CAPTURE_FORMAT.md) for channels, clocks, schema, diagnostics and learning;
[remaining work](plans/README.md#live-dashboard) includes calibration and real-game validation.

## Versioning and provenance

The database schema is tied to the LMU telemetry exporter and may change with a game update. Record the LMU build, database filename, DuckDB version, `metadata` rows, catalog tables, and `config.json` beside imported data. Re-run the catalog queries after an update rather than assuming every channel has the same columns or timestamp behavior.

References:

- [DuckDB documentation](https://duckdb.org/docs/)
- [DuckDB information schema](https://duckdb.org/docs/stable/sql/meta/information_schema)
- Local source evidence: `UserData/Telemetry/config.json` in the inspected LMU installation (not bundled in this repository).

### Node.js client

The telemetry reader and worker-owned live recording store use `@duckdb/node-api`. Native telemetry and live catalog reads open instances with `access_mode: READ_ONLY`; recording writes remain in the worker. Queries bind typed values and materialize row objects, preserving SQL NULLs and BIGINT values. Connections close before their instances to release file handles.

## HTTP Wire Format (`LMTL`)

Single-lap telemetry (`GET /api/sessions/:sessionId/drivers/:driverOrdinal/laps/:lapOrdinal/telemetry`) is served as `application/octet-stream` using the `LMTL` columnar binary codec (`shared/domain/telemetry/telemetryWireCodec.ts`), matching the `LM__` little-endian header convention of `LMRP` (`poseWindow.ts`) and `LMTB` (`lapColumnsCodec.ts`).

### Layout

| Offset | Type | Field |
|---|---|---|
| `0` | `u32 LE` | Magic `0x4c544d4c` (`"LMTL"`) |
| `4` | `u32 LE` | Format version (`2`; v2 widened `flags` from `u8` to `u16`) |
| `8` | `u32 LE` | `headerBytes`: byte length of UTF-8 JSON header |
| `12` | `u8[headerBytes]` | UTF-8 JSON `{ meta, pointCount, columns }` where `meta` is `Omit<ReplayTrajectoryData, 'points'>` and `columns` lists `{ name, kind }` in payload order |
| aligned | typed arrays | Raw little-endian column buffers, each aligned up to its element size (`f64`: 8, `f32`/`f32x4`: 4, `u16`: 2, `i8`/`u8`: 1) |

### Column Kinds & Sentinels

- `f64` (`timeSec`): `NaN` encodes `undefined`.
- `f32`: scalar numeric channels; `NaN` encodes `undefined`, except for `leftRoadDistanceM` and `rightRoadDistanceM` where presence of the column preserves explicit `null` (`NaN` → `null`) distinct from legacy `undefined` (column omitted).
- `f32x4`: interleaved `[FL, FR, RL, RR]` 4-wheel channels and `wheelSlipRatios` (`NaN` encodes `null` per wheel; all-`NaN` omits the tuple).
- `i8` (`gear`): `-128` encodes `undefined`.
- `u16` (`flags`): bitmask for `inPit` (0), `inGarage` (1), `isTeleport` (2), `tcActive` (3), `absActive` (4), `pitLimiter` (5), `headlights` (6), `rainLight` (7), `steerHoldStill` (8), `passiveCounterSteer` (9).
- `u8` (`liveDynamics`): bit 0 `present`, bit 1 `yawRate`, bit 2 `slipAngle`, bit 3 `wheelSlip`.
- `u8` (`wheelSlipEvents`): bits 0–3 `lockup` (`FL..RR`), bits 4–7 `wheelspin` (`FL..RR`).

A compile-time exhaustiveness guard in `telemetryWireCodec.ts` ensures every key of `ReplayTrajectoryPoint` is either encoded or explicitly listed as client-only.
