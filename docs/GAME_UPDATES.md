# Game updates

What a Le Mans Ultimate update changes for the stored history, and what to check when one arrives.

## History is kept, never invalidated

Laps, replays and telemetry from an older game version stay in the app and stay comparable. Personal
bests, the leaderboard, rivals, consistency and corner habits read every version together. Nothing is
deleted, hidden or flagged as invalid because of a version change.

The reason: a driver's own laps are still the best evidence of their pace, habits and fuel or tyre use,
and an update moves lap time far less than the driver does. Measured on the stored sessions on
2026-12-01, the field's best clean dry lap moved by about ±0.5 % between the 1.4 builds on the
well-sampled layouts (Daytona, Sebring and Le Mans GT3, Daytona Hypercar). The same data cannot
separate 1.3 from 1.4: layouts with many 1.3 laps moved under 1 %, the ones with few moved 3–4 %,
which a weaker field explains as well as a game change.

## What does change: the alien level

An update shows at the top of the field first. The 100 % target of the community sheet is the lap a
few tenths of balance or tyre change move, so the benchmark is the part to re-check, not the history.

- Each sheet row carries the version its target holds from (`1.4+`), stored as `patch` on the entry
  (`server/benchmarks/referenceLaptimes.ts`).
- Pace categories are computed when read, against the current sheet (`createPaceCalculator`). When a
  target changes, every lap on that layout and class is re-rated, old ones included.
- Each refresh that changes something is stored (`benchmark_diff_history`) with the laps whose category
  moved (`server/benchmarks/benchmarkImpact.ts`). Settings lists them.

A category on an old lap therefore answers "how would this lap rate today", not "how did it rate when
driven".

## What already separates versions

- Automatic learning (fuel, energy and tyre corrections) groups by the exact game version, so a new
  build starts with no corrections and earns them again
  ([learning](LIVE_CAPTURE_FORMAT.md#learning-implemented-scope-and-remaining-gates)).

Nothing else reads a version, and the app does not show one beside a lap.

## Versions the app keeps

| Version | Where it is kept | Source |
|---|---|---|
| Game | `sessions.game_version` (`1.3`, `1.4`, `1.413`, `1.415`, `1.42`) | XML `GameVersion` ([XML format](XML_FORMAT.md#211-game-and-track-versions)) |
| Game, on a live recording | the recording's `gameVersion`, once its XML is matched | the matched session |
| Track | `sessions.track_version` (`1.27`) | folder of the XML `TrackData` file |
| Track, on a replay | `trackVersion` and `modUid` in the replay metadata | replay file ([VCR format](VCR_FORMAT.md)) |
| Benchmark target | `patch` on each sheet row (`1.4+`) | community sheet |

The game version times 10000 is the build the game's HTTP API reports (`appBuild` 14200 is `1.42`).
The first two numbers are the release: `1.413`, `1.415` and `1.42` are builds of 1.4.

Not kept:

- **Car version.** Results XML, replays and native telemetry do not carry it. The game's HTTP API
  does while a session is loaded (the `vehFile` path, `...\Vehicles\<car>\1.29\...`), and the install
  folder holds one version folder per car. The app reads the path to identify the car and does not
  store the version.
- **Replay format version** (`0x80000008` in the file header) and the native telemetry exporter's
  `Version` row (1). Both have had one value so far.

## When an update arrives

1. Read the release notes for tyre or physics changes, balance changes per class, track changes and
   track limits, new cars or layouts, and changes to results, replays, telemetry or the HTTP API.
2. Drive one short session with the app recording, then confirm each input still reads:
   - the results XML ingests and `sessions.game_version` and `sessions.track_version` show the new values;
   - the replay decodes ([VCR format](VCR_FORMAT.md));
   - the native telemetry catalog is unchanged
     ([versioning and provenance](TELEMETRY_FORMAT.md#versioning-and-provenance));
   - the live dashboard reads shared memory (`server/live/rf2Layout.ts`) and the HTTP API
     ([REST reference](LMU_REST_API.md)).
3. Add new content: a layout in `shared/domain/circuitDefinitions.ts`, a car through the vehicle
   catalog. Rebuild the data package when a track version or a car changed ([plugins](PLUGINS.md)).
   After the app switches to the new package, stop the app and run `tools/analysis/buildCornerPasses.ts` (twice for a new
   layout: the second run builds its sequence passes) and `tools/analysis/buildRoadWater.ts`. Ingestion builds both only when a
   replay is stored, and a layout whose centre line changed serves no corner times until the rebuild.
4. When LMU publishes a new Balance of Performance book (help centre, "Balance of Performance Books"; on
   release day it may be linked only from the version's Support Hub, as 1.5 was), fetch its PDF, run `node tools/release/readBopBook.mjs <book.pdf> <version>` (it writes
   `shared/domain/bop/books/<version>.json` and stops on a track heading it does not know) and import the file in
   `shared/domain/bop/bopBooks.ts`. The race plan scales earlier races' VE per lap by the stint energy change.
5. Refresh the benchmarks (Settings, or the server does it at start when its copy is older than 24 h)
   and read the change list: rows whose label moved to the new version, and how far each target moved.
6. Record any format change in its owning spec, with the parser or cache version bump the change needs.

Learning needs no action. Stored laps need no action.
