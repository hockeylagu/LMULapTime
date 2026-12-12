# How much replay data should the analyzer keep?

Design investigation, 2026-12-11. The decision is whether to retain a decoded copy of every replay or serve most requests from indexed originals. No change to retention is authorized by this analysis.

## Independent design

I took the project guidelines as given and used game files, the source sections of the three format contracts and UI consumers before reviewing the storage implementation. Optimize **additional** disk space while originals exist. Treat the ability to replay after the game deletes a file as a separate durability requirement.

| Game source | What to keep permanently | What to leave in place |
|---|---|---|
| [Results XML](../XML_FORMAT.md) | Parse completed paths once into indexed session, entry, lap, stint and event facts. Preserve raw timing precision, invalid markers, pit evidence, conditions and parser version. Keep small history projections. | Original document for future reparses. Keep facts when it disappears. |
| [VCR](../VCR_FORMAT.md) | Worker reads metadata, then walks event headers once. Record time to slice offsets, slot lifetimes, timing crossings, weather, control and pit transitions. Compute small cross-car aggregates during that walk when needed. | Packed full-field poses and inputs. Decode selected slots and fields over bounded ranges. |
| [Native DuckDB](../TELEMETRY_FORMAT.md) | Catalog source identity, clocks, units, frequencies, channel availability and per-lap file ranges. | Read only required columns and sample ranges from the player's files. Keep sparse changes sparse. App-owned live recordings are separate. |

Use an embedded transactional database for facts and indexes. Key laps by session, entry ordinal and lap ordinal, with explicit links to source generation, slot and clock interval. Shown lap numbers and names can repeat. Require exact layout and verified participant/time matches. XML et marks the start. Keep official times independent of interpolated points. Classify once and filter valid clean flying laps by matching conditions for pace comparisons.

| Consumer | Natural read and representation |
|---|---|
| History, race results, corner comparisons | Filter and rank narrow rows. Never open sample files to list laps. Keep pass times and technique cues keyed by layout, entry, lap and turn. |
| Telemetry and A/B comparison | One or two laps, sometimes across sessions. Return time and station vectors plus selected channel groups in typed columns. Use time for playback, station for comparing lines. Keep irregular samples, nulls and discrete transitions. |
| Lap 2D | Whole line in local x,z metres with station, elapsed time, speed, pedals and marker anchors. Preserve extrema, braking onset and timing cuts at reduced resolution. |
| Lap 3D | Same clock and line plus height, body rotation, wheel motion, lamps and selected traces. Keep scenery independent and shared per layout. |
| Race 2D | All slots over a short session-time window, x,z, heading and availability. Read progress, standings and incidents separately for seeking. |
| Race 3D | Extend the same window with full poses and visual channels. Only the followed cockpit needs detailed lap instruments. Prefetch adjacent windows, cancel stale seeks. |

These reads follow the replay UI in `inspector/useReplayInspectorData.ts`, `map/scene/useGpsSceneDynamics.ts`, `telemetry/channels/`, `race/RaceReplayView.tsx` and `view3d/race/useRaceCockpitLap.ts` under `src/components/replay/`.

Keep a byte-bounded cache of ready-to-send binary windows and popular lap columns, keyed by source generation, decoder, geometry, timing rules and requested fidelity. Share in-flight work. Evict only reproducible data. Avoid a permanent copy per view, zoom or comparison pair. Preserve native Float32 positions, high precision clocks and missing-value masks. Use integer codes for flags and discrete controls. Compress independent blocks only where measured decode cost pays. Do no file I/O or object reconstruction per animation frame.

For a seek, start at a slice boundary with a checkpoint of persistent state, include neighbours for interpolation, and split at clock discontinuities. Never interpolate through a missing car. Gzip offsets require a seekable derivative or a sequential fallback. For DuckDB, map each frequency to its own indices using verified clock anchors, carry the last event before the interval and read overlap for four-wheel line cuts. Resolve each lap against all linked files. Fuse coordinates only with verified alignment.

## Source evidence

Local top-level game folders, decimal MB and GB. No live captures included.

| Source | Files | Total | Largest |
|---|---:|---:|---:|
| XML | 1,234 | 115 MB | 1.03 MB |
| VCR | 307 | 35.25 GB | 1.057 GB |
| DuckDB | 422 | 7.24 GB | 107 MB |

The December 10 race XML contained 62 driver elements, 1,124 lap elements, 637 incidents and 3,391 scores. Times included four decimal places. Scores and incidents are useful seek anchors, with insufficient detail for reconstructing a continuous line.

A direct header walk from byte 61 reached the metadata boundary on Daytona Road Course R1 14, Sarthe R1 53 and Sebring Q1 14. They held 8.65 M, 13.46 M and 0.60 M pose packets respectively. Daytona had 63 pose slots, 3,390 timing packets and 1,102 weather packets. Of 271,459 slices, 134,209 contained no poses. Use timestamps, never slice ordinal divided by 50. A median ten-second bin occupied 2.48 MB. At 70 bytes per pose including event framing, poses alone account for 605 MB of the 679 MB file. A time index helps race seeks, but reading one car's 100-second lap still walks roughly 25 MB interleaved across the field. A per-pose offset index at four bytes each would cost 34.6 MB here. Prefer coarse checkpoints.

The December 10 Daytona race DuckDB had 58 channels at eight rates from 1 to 100 Hz and 40 event definitions. GPS Time and Ground Speed each had 269,519 rows, TyresPressure 26,952, Gear 1,158 and Lap 25. A universal 100 Hz grid would repeat state and invent apparent precision. Keep units and provenance by channel, especially where VCR controls are quantized and native suspension or tyre readings have different meanings.

## Comparison with the implementation

Read-only SQLite snapshot. The main file was 7.69 GB excluding WAL. Payload totals exclude row and index overhead.

| Area | Current design | Decision |
|---|---|---|
| XML | SQLite WAL, 1,234 sessions, structured driver, lap, pass and event rows plus summary projections. See `server/core/sessionRows/schema.ts` and `sessionSummaries/`. | Keep. Changing database engines has little evidence behind it. Preserve readiness gates and write-once scans. |
| Replay | Worker stream decoding, separate lap facts, roster, order, conditions, corner passes and water. 92,266 [columnar lap blobs](../REPLAY_CACHE_FORMAT.md) total 6.779 GB, 88% of the main file. | Keep the exact column codec and archive semantics. Whole-lap Brotli prevents bounded partial reads even when column selection skips decoding. |
| Native telemetry | 422 catalog rows. Range reads and prior event lookups in `server/telemetry/duckdbReader.ts`. Before v14, 482 cached laps occupied 419.6 MB as compressed JSON. New rows use [shared binary columns](../TELEMETRY_FORMAT.md#native-lap-cache). `dbTelemetryStore.ts` protects missing originals from normal pruning. | Keep read-through access. Replace large object conversions on hot paths. Protected bytes now sit outside the 512 MiB pruning budget. |
| Lap delivery | `server/routes/replayRoutes.ts` adds wheel slip and sends JSON points. UI uses these for charts, overlays and 3D. | Introduce an opt-in typed response with shared sample vectors and channel groups. Compute wheel slip only when required. Migrate consumers incrementally and verify point parity. |
| Race delivery | `server/traffic/raceReplayService.ts` shares pending windows and keeps 160 MiB of resampled laps in RAM. Worker builds 10 Hz poses from overlapping laps. Both views share binary 60-second windows. | Preserve the common clock, binary transport and warm reuse. Bound work on first open and random seeks. Avoid expanding wheel tuples into point objects in `view3d/race/racePosePoints.ts` if profiling confirms allocation pressure. |

**The archive changes the decision.** Of 630 stored replay names, 307 matched current game files by name, size and modification time within 2 ms (5.216 GB of blobs). The other 323 names were absent (1.563 GB). This is a metadata comparison, not a content hash or proof of deletion. Those rows may be the only surviving evidence. Even a currently present file can disappear between scans. The 5.216 GB is an upper bound on duplicate payload removable by abandoning future offline access, not a safe saving. Daytona's 1,148 blobs occupied just 94.43 MB, 13.9% of the original. They preserve supported channels, not every original packet. Keep automatic archival by default. Offer index-only retention only if explicitly accepting that loss. Never silently evict originals or sole copies.

## Where time goes

Local Node microbenchmarks, without HTTP, worker startup, browser rendering or controlled OS cache eviction. These measure parts of a request, not user-visible latency. Reproduce on Daytona Road Course R1 14 by selecting timed `replay_laps` with start ≤ 1260 and end ≥ 1200 seconds, then reading matching trajectories by filename, slot and lap key. Run `resampleLapPoses` at 10 Hz with an empty application cache each pass.

* Three passes over 93 rows took 8.5–10.7 ms per pass for indexed SQLite reads and 1.66–2.00 s for sequential decode and resampling. The 7.43 MB compressed input inflated to 187.6 MB cumulatively. Standalone Brotli inflation took about 299 ms in one run. Faster compression alone cannot address all the work.
* **Sixteen rows spanning over 1,000 seconds consumed 1.35–1.46 s in two separate runs.** The other 77 took 0.31–0.41 s. The long rows generated 36.87 MB of the 44.35 MB resampled arrays. Nine spanned almost the entire race. These are stored intervals, not evidence of valid flying laps. Inspect stopped cars and incomplete laps before deciding whether any data is redundant.
* A probe assembling just the 61 overlapping slots produced 3.52 MB of Float32 data (601 ticks × 24 fields × 61 × 4). Brotli quality 4 gave 1.58 MB and a 13 ms inflate. Five map fields (x, z, yaw, speed, pit) gave 0.73 MB raw, 0.40 MB compressed and a 3 ms inflate. Production includes all timed slots. This probe excludes headers, HUD and standings. The 2D HUD still needs controls and aids for the followed car. Splitting views adds requests on switching. Benchmark the whole interaction before adopting it.
* The five most recently written native lap blobs were 0.73–0.92 MB each and expanded to 8.28–10.36 MB of JSON each. Synchronous inflation took 13–18 ms and UTF-8 conversion plus parsing 33–60 ms per lap. This precedes coordinate fusion and response serialization.
* Recompressing 24 already encoded lap payloads from the overlap query took 845 ms at Brotli quality 9 for 1.709 MB, 448 ms at quality 6 for 1.721 MB and 251 ms at quality 4 for 1.807 MB. One sequential run isolates compression. It does not measure total ingest or concurrent worker throughput.

## Implemented follow-up

The Daytona outliers were 15 non-finishers and the pace car. A retirement packet does not imply
that every subsequent pose is identical. The app now skips pace-car trajectories and stores
[repeated race poses](../REPLAY_CACHE_FORMAT.md#repeated-race-poses) separately for long,
repetitive laps. This trades a small additional index of playback samples for faster first seeks
without rewriting archived evidence. Revisit time blocks only for remaining expensive intervals.

## Where replay bytes go

The VCR storage trial inspected 92,266 archived trajectories across 630 replay names,
647,314,237 samples. All carried parser version v11, which does not imply that every older
recording has every channel. The SQLite numbers below are allocated pages from `dbstat`,
excluding secondary indexes unless specified. The compressed trajectories are payload within
the first row, so do not add them twice.

| Object | Decimal MB | Storage decision |
|---|---:|---|
| Lap trajectory table | 6,869.10 | Keep car-by-lap access. 6,779.26 MB are compressed sample blobs, 64.29 MB are unused page space. |
| Turn passes | 131.96 | Keep indexed SQL access across drivers and sessions. |
| Sequence passes | 69.55 | Keep independent build keys for layout and class changes. |
| Compact race runs | 59.58 | Keep for fast random seeks. |
| Running order | 16.92 | Keep separate from pose reads. |
| Lap timing facts | 11.36 | Use for time overlap and availability without opening blobs. |
| Replay metadata | 4.12 | Preserve identity and provenance even for missing files. |

Only 1.84 MB of compressed lap payload belongs to the 630 pace-car rows. Ignoring them saves
decode work. Purging them would invalidate lap signatures for little gain. Moving the same blobs
to sidecars or replacing the database engine would leave the largest cost intact. Reducing filename
repetition would affect only part of the roughly 17 MB of non-blob record payload in the lap table.

Across the 288 ordinary test laps, independently compressing each channel's binary parts at
Brotli 5 attributed roughly 19% of compressed channel bytes to wheel rotation and suspension,
19% to x/y/z, 22% to longitudinal and lateral velocity and acceleration, 12% to body rotation
and 6% to speed. Timestamps were 0.13%. The complete header including constants and descriptors
compressed independently was about 1.2% of actual blob bytes. These are attribution estimates.
The current single frame shares compression context between channels. A new shared metadata
table or fixed-rate clock cannot save much here and a fixed clock would lose irregular times.

### Proposed boundary between source decoding and storage

Keep the existing SQLite owner, file collision handling and immutable lap facts. Let each source
adapter supply its own channel names, clocks, units and presence masks to the common column codec.
If a VCR transform wins, put its reversible mapping at that boundary. The worker should validate
it before committing a driver. Keep lap and race consumers unaware of how values are packed.

1. Keep full-rate time, position and speed directly readable for maps, timing cuts and race poses.
   Resolve each requested channel's dependencies centrally before selective decode. Preserve constant
   channels, nulls, signed zero and wheel ordering. Use a field's original values if the proposed
   predictor cannot reconstruct it exactly.
2. Recover discrete packet codes only where lookup and inverse lookup agree on every value. Wheel
   speeds, suspension and loads already benefit from the existing exact step calculation. Do not
   treat every stored lap as fresh packet data. Older retained laps may only have estimates.
3. Never drop speed by assuming it equals longitudinal velocity. The game also measures lateral
   and vertical velocity and the parser can use position differences. Encode the exact difference
   from a prediction when that helps. Storing it on the less frequently requested channel avoids
   extra map work.
4. A rotation back to world axes can reduce entropy. The archived heading is rounded and the
   original calculation used the packet heading. Keep corrections for both components. Any
   persisted predictor needs stable rounding across supported runtimes before migration. A local
   round trip does not establish that property for trigonometric functions.

See the [temporary VCR trials and decision gates](../plans/proposed/REPLAY_STORAGE_DESIGN.md#vcr-field-experiments)
for measured size versus latency. No application storage format changed in this investigation.

## Further experiments

1. **Bound remaining long reads.** If non-repetitive laps are still expensive, trial 30 and 60 second blocks against whole laps. Include boundary samples or fetch neighbours, preserve stepped flags, angle wrap, garage, teleport and gap rules. Merely clipping resampler output still inflates the full blob. Persisting every full window could add roughly 73 MB for 46 windows at the sample ratio, nearly another Daytona archive.
2. **Trial quality 6 on new writes.** Same decoder, no archive rewrite. Measure total worker CPU, queue time, compression ratio and peak memory across short sessions, long races and wet conditions. Compare against quality 9 with the same block boundaries. Investigate sharing metadata and trajectory scans only if profiling shows repeated I/O is material.
3. **Fix identity before expanding telemetry caching.** In `server/replay/replayTelemetryService.ts`, the pending request includes file stats but a persistent hit uses filename, lap number and codec version before reading the source. Cold matching allows adjacent numbering and a time fallback. Test same-name replacement, equal-duration laps and split sessions. Bind cached data to a verified file generation and clock interval, retain old generations separately, reject ambiguous matches. This is a risk found in code review, not a demonstrated wrong lap.
4. **Remove repeated conversions.** First move native decompression and parsing off the HTTP thread. Then trial grouped binary columns from cache through the API for motion, inputs, powertrain and four-wheel channels. Cache verified GPS index bounds to avoid repeating the full clock scan. Compare against direct DuckDB reads for rarely used channels. Keep missing values distinct from zero and preserve source-specific calibration. Avoid paying for all channels again on every preset switch.
5. **Test optional source indexing last.** Compare direct VCR range decoding against time blocks on the same seeks. Require parity for weather, visual state, pits, incidents and timing. Retain the archive path for missing, replaced or compressed originals. Do not trade historical access for space without an explicit product decision.

Before rollout, run the [endpoint suite](../performance/ENDPOINT_BENCHMARKS.md) before and after, plus cold and warm random seeks, sequential playback, 2D/3D switches, cockpit changes, native A/B lap loads and corner rebuilds. Record p50/p95 time to first usable frame, main-thread stalls, worker CPU, peak memory, wire bytes and total retained bytes. Use the same fixtures and repeat order in both builds. Require unchanged official timing, extrema, gaps, layout isolation, archived reads and four-corner continuity. Reject optimizations that speed isolated decoding while making normal navigation slower.
