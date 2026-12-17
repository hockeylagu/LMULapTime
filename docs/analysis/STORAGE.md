# How much replay data should the analyzer keep?

## Retain decoded laps

The December 2026 investigation compared indexed originals with the SQLite archive.
Keep collision-safe identity, full lap clocks, selective reads and offline playback.
See the [cache contract](../REPLAY_CACHE_FORMAT.md) for the implemented format.

Of 630 archived names, 307 matched local files by name, size and modification time within
2 ms (5.216 GB of blobs). The other 323 had no local file (1.563 GB). Metadata cannot
prove identical content or guarantee future availability. The Daytona archive held 94.43 MB
across 1,148 blobs, 13.9% of the original. It preserves supported channels only.
Index-only storage would require an explicit decision to risk losing historical access.

## Long seeks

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

### VCR field trials

Keep direct speed and Brotli 9. Reversible velocity residuals and signed-zero positions saved
4.14% on a 320-row stratified sample. The estimate of 284 MB across the archive depends on
channel availability. In one full Daytona recording, 1,148 rows reconstructed exactly and
payload fell from 94.43 to 89.80 MB. Full reads took 4.5% longer. Adding discrete codes
increased decoding cost. World-axis motion plus codes saved more space but roughly doubled
full and map decode times. Rice coding alone grew the sample. No candidate changed VCR storage.

Before changing the format, verify every archived row and all selective readers, including
edge and corner reads. Require stable cross-runtime numeric results, measured SQLite footprint
and acceptable p95 playback. Preserve the race projection and full lap clocks. Version any
changed semantics explicitly and avoid permanent compatibility branches.

## Further experiments

1. **Bound remaining long reads.** If non-repetitive laps are still expensive, trial 30 and 60 second blocks against whole laps. Include boundary samples or fetch neighbours, preserve stepped flags, angle wrap, garage, teleport and gap rules. Merely clipping resampler output still inflates the full blob. Persisting every full window could add roughly 73 MB for 46 windows at the sample ratio, nearly another Daytona archive.
2. **Profile worker staging.** Temporary sample pages reached 662 MB on a 35-lap Fuji race
   with a 92 MB final database. Changing the final Brotli setting cannot reduce this peak.
   Measure staging separately from WAL and final trajectory size.
3. **Check live evidence overhead.** On paired lap requests, live evidence worker reads still
   dominated shorter sessions. Include queue time, browser stalls and repeated cockpit switches.
4. **Test optional source indexing last.** Compare direct VCR range decoding against time blocks on the same seeks. Require parity for weather, visual state, pits, incidents and timing. Retain the archive path for missing, replaced or compressed originals. Do not trade historical access for space without an explicit product decision.

Before rollout, run the [endpoint suite](../performance/ENDPOINT_BENCHMARKS.md) before and after, plus cold and warm random seeks, sequential playback, 2D/3D switches, cockpit changes, native A/B lap loads and corner rebuilds. Record p50/p95 time to first usable frame, main-thread stalls, worker CPU, peak memory, wire bytes and total retained bytes. Use the same fixtures and repeat order in both builds. Require unchanged official timing, extrema, gaps, layout isolation, archived reads and four-corner continuity. Reject optimizations that speed isolated decoding while making normal navigation slower.
