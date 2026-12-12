# Shared lap codec proof of concept

**Step 6 rehearsal passed. Next is the offline production cutover before step 7 cleanup.** New native cache writes use the shared codec. Preserve the temporary v13 read path until every archived lap is verified and migrated. No live conversion has run. Keep VCR changes independent. See the [VCR experiments](#vcr-field-experiments), [replay contract](../../REPLAY_CACHE_FORMAT.md) and [source analysis](../../analysis/STORAGE.md).

Priority order is correctness and retention, then total storage, read response and ingestion cost. Keep one current reader per format after migration. Do not merge sources that have different clocks, precision or channel meaning.

## Delivery checklist

1. [x] Checkpoint existing work (`363087a00`), inventory replay rows, round-trip the native cache, compare read paths, grouping, compression, stationary runs and a typed binary body. Results below.
2. [x] **Integrate the shared adapter and validate on isolated data.** Native v14 and VCR share typed point conversion, exact value comparison and LMTB v2. Race poses use the same channel lookup as corner passes. The replay service coalesces matching loads and bounds cache and file reads to two. Brotli uses libuv workers. Column construction and reconstruction remain on the caller thread. Keep SQL corner passes and existing replay blobs.
3. [x] **Protect recording identity.** Preserve replaced and deleted sources, recheck generation and owner on publication and select one native interval across split files. Tests cover replacement during reads and compression, stale link decisions, setup and lap retention, explicit layouts, overlapping owners, repeated numbers and similar times. See [native cache](../../TELEMETRY_FORMAT.md#native-lap-cache) for the stat signature limitation. Rule v6 rehearsal on a pinned copy kept all 419 session assignments and three unmatched files. It filled 221 missing replay links, all confirmed against stored replay owners. Rolled back the rehearsal. No production rewrite.
4. [x] **Verify the current consumer path.** Keep JSON and the existing two-read limit. Native columns survive to fusion and request-owned points are reused through projection and line cuts. See [consumer checks](#consumer-checks) and [paired session checks](#paired-session-checks). Before reconsidering binary transport, compare browser allocation profiles, retained objects, stalls and first usable chart and frame p50/p95 directly against JSON on these cohorts. Reject regressions or a permanent second sample copy.
5. [x] **Keep Brotli 9.** Measured [full trajectory ingestion](#brotli-9-ingestion) at the chosen quality. No quality 6 worker trial is needed. Keep whole laps, direct speed and compact race projections. Revisit grouping only for narrow UI reads and require random-seek and tick parity before replacing projections. Defer direct VCR indexing and experimental field transforms independently of the native migration.
6. [x] **Rehearse the offline migration on a copy.** See [results and recovery checks](#offline-rehearsal). Production cutover remains separate.
7. [ ] **Production cutover, acceptance and deletion.** With explicit approval and all writers stopped, checkpoint and close the database, retain a verified backup and repeat verification against the current generation. Replace only a closed unchanged database with the validated copy. Confirm the application reads the migrated data before removing v13 compatibility and the one-time converter. Run the [endpoint suite](../../performance/ENDPOINT_BENCHMARKS.md) before and after API work, full tests, lint and build. Update the native and replay format contracts and code map. Preserve durable findings, delete this plan and its temporary benchmark tools when delivery is complete, remove links from the work queue, storage analysis, performance notes and replay contract, then run the documentation audit.

## Measurements and decisions

Local Node 24.21.0, decimal MB. Single-machine trials, no controlled OS cache. These timings measure the stated operations only. HTTP and browser results below apply to this machine and these recordings.

### Consumer checks

On a pinned database copy, converted the endpoint cohort's 15 native laps to v14. Compared ordinals 12 and 13 before and after the fusion and projection changes. All 12 canonical payload hashes matched, including metadata and every point. Tested native plus VCR fusion and VCR alone at full resolution and 2 m over HTTP, then the 400-point feature sampler on each full response. A synthetic line crossing additionally checks sparse channels, four-wheel values, child isolation and interior point reuse.

Two concurrent 2 m laps, 20 pairs after two warmups in fresh server processes. Median/p95 fell from 194/233 to 180/224 and 175/222 ms in two post-change runs. Process peak RSS went from 680 to 599 and 663 MiB and p95 event-loop delay from 85 to 74 and 77 ms (5 ms monitor). Treat memory results as variable.

Production endpoint suite with v14 on the same snapshot. Median native telemetry changed from 89.64 to 84.34 ms (81.86 repeat), VCR from 42.81 to 44.53 ms (42.21 repeat) and race poses from 5.21 to 4.60 ms (5.62 repeat). The dashboard flag did not repeat. Lint, build, 5,653 active tests and the documentation audit passed.

Built-app smoke test with the pinned copy in headless Edge. The 2D lap comparison fetched both laps and displayed the map. Race mode loaded pose windows, car markers, standings and timing. Both 3D modes created a canvas and switched from Chase to Cockpit using the camera menu. No browser errors were recorded. The later hardware run below checks streaming and repeated camera changes.

Headless Edge on loopback, one real post-projection lap, 12 alternating repetitions per case. The temporary server serialized a captured response afresh per request. JSON used the app's `fetchSessionTelemetry`. The Float64 trial used `fetchBinary`, a side table for nested and explicit null fields and rebuilt the chart's point objects. All four parsed responses matched. HTTP 404 messages and cancellation during body transfer passed. Median milliseconds include serialization, transfer, decompression and object creation, excluding the shared database, fusion and rendering costs.

| Response | JSON | Float64 | JSON gzip 1 | Float64 gzip 1 |
|---|---:|---:|---:|---:|
| Native 2 m | 22.7 | 14.7 | 31.6 | 19.2 |
| Native full | 62.2 | 46.1 | 89.4 | 60.2 |
| VCR 2 m | 14.9 | 15.3 | 23.7 | 20.9 |
| VCR full | 28.9 | 31.4 | 44.2 | 39.6 |

Full native payload was 6.90 MB JSON, 4.15 MB binary, 0.95 MB gzipped JSON and 0.56 MB gzipped binary. Keep JSON for now. The native improvement warrants a wider trial, while VCR's nested slip data and client reconstruction offset savings. Gzip added local latency in every case.

### Paired session checks

Compared v13 and v14 on the same pinned copy, in separate sequential processes. The temporary server added the production live evidence reader to the benchmark router, using copies of completed recordings. All eight 2 m responses matched by canonical JSON hash, including applied live dynamics on four laps. Each request returned DuckDB data. First means the first pair for that session in each process, with uncontrolled filesystem cache. Warm values use 20 pairs per session in rotating order. Milliseconds include HTTP and JSON parsing in the server process.

| Pair | First v13 → v14 | Warm v13 p50/p95 | Warm v14 p50/p95 |
|---|---:|---:|---:|
| Road Atlanta wet, 41-lap race | 511 → 414 | 297/383 | 258/309 |
| Le Mans wet, live overlay | 2014 → 1691 | 1647/1747 | 1484/1532 |
| Le Mans dry | 1028 → 913 | 921/1012 | 759/830 |
| Watkins Glen dry, live overlay | 1094 → 1024 | 1053/1091 | 993/1039 |

The live evidence worker still dominates shorter live requests. Across 102 reads per version including six three-lap bursts, time from admission to result was 649/672 → 657/682 ms p50/p95. Queue wait was 0/200 → 0/339 ms. Only the bursts can exceed the two slots. Three-lap completion was 1,451/1,479 → 1,467/1,488 ms. Event-loop delay p95 was 135 → 144 ms (5 ms monitor, includes client work and first-pair hashing). Keep the current concurrency limit. These runs support the new cache for pairs but do not establish a general latency win.

Built v14 app in headless Edge. Navigation to two completed telemetry requests, visible SVG traces and two animation frames took 1,488/2,680/2,360/1,456 ms on first visits in table order. The next 20 page loads had p50/p95 of 1,462/2,519 ms. Per-page longest browser task was 235/321 ms at p50/p95. JS heap at readiness ranged up to 677 MiB across repeated navigations and fell during garbage collection. This measures heap occupancy, not allocation rate or retained objects. All 24 pages exposed 14 chart paths without reported JS errors. No v13 browser comparison.

Hardware check on Watkins Glen in headless Edge with an RTX 5070 Ti. Initial lap and race views took 8.74 and 12.41 s including a one-second hold without a streaming indicator. These are single readiness observations, not first-pixel timings. Alternated Cockpit and Chase ten times per view. All 20 titles matched, WebGL draws advanced and the streaming indicator was absent at each check. No reported JS errors. The first Cockpit selection took 470 ms in lap mode and 1,337 ms in race mode, including race texture streaming. Subsequent switches took 81–198 and 63–73 ms respectively. Draw calls and DOM state do not establish visual fidelity. Sampled JS heap reached 1,701 MiB during race startup, including memory from the preceding lap view.

### Offline rehearsal

Run `node --import tsx tools/benchmarks/storage/migration.ts` while v13 rows remain. It takes a pinned read-only snapshot, writes only in a new private directory under `.cache/storage/` and exercises publication and rollback there. Allow room for four database copies plus WAL and temporary files. Keep the checksum report private. Remove the trial copies after review.

The 7,751,233,536-byte snapshot contained 482 v13 laps, 6,062,950 samples and zero free pages. Every lap had a matching source signature. A separate three-lap fixture with deliberately absent paths preserved all 30,873 samples. The converter uses cached values only. It preserves requested keys, native lap numbers and update times. It reopens after one committed row, converts the other 481 and confirms a further pass writes nothing. A simulated changed recording and missing file both round-trip. An SQLite page limit forced a write failure during conversion, preserving the original row for a successful retry.

| Measurement | Original | v14 before compaction | v14 compacted |
|---|---:|---:|---:|
| Native payload MB | 419.61 | 147.22 | 147.22 |
| Native table and index MB | 420.49 | 148.09 | 147.78 |
| Free pages (4,096 bytes) | 0 | 66,572 | 0 |
| Whole file MB | 7,751.23 | 7,751.51 | 7,449.20 |

The compacted copy was **302.03 MB smaller**. Native storage accounts for 272.71 MB. Repacking other pages accounts for the remaining 29.32 MB. Conversion alone left reusable pages and slightly grew the file. No production space was reclaimed.

The private run report records SHA-256 checksums for the backup, candidate, native rows, schema and 59 other tables. All decoded rows matched. Table hashes include rowids where available. SQLite integrity and foreign keys passed. The snapshot schema cookie advanced from 1 to 2 on compaction, with identical schema definitions and user version 0. The rehearsal rejected a stale expected hash, replaced a closed scratch database by same-directory rename and restored the original SHA-256 from backup. No writer ran against the destination. A checksum alone cannot protect against a racing writer.

### Native cache

Production store check, 2026-12-11. Selected 20 v13 laps evenly by point count, including both extremes, and alternated read order in memory. All 258,860 samples and metadata matched. Stored payload fell from 17,748,374 to 6,224,479 bytes. Single-read p50/p95 were 62/156 ms for v13 and 45/110 ms for v14. Five read-only source probes across the available recordings took 2.52-5.55 s to open, list laps, read and close, 190-410 ms to write v14 and 50-123 ms to read it back. These small checks include point reconstruction and exclude fusion and rendering. Repeat under controlled load in step 4.

HTTP check on an isolated copy. Convert the 15 native rows of the endpoint suite's telemetry session and check every row. In one benchmark server, switch these rows between v13 and v14, alternating order for two warm-up pairs and 20 measured pairs. Compare the parsed response of every `telemetry-auto` request (2 m, 1,541 points). All matched. The first implementation regressed from 151 to 194 ms median even though the store alone was faster. Seeding dense keys together before materialization brought v14 to 120/134 ms median/p95 versus v13 at 151/169 ms. Keep sparse keys absent. Recheck with multiple sessions and browser workloads before generalizing.

Performance acceptance remains open. A repeat with VCR control requests gave 143/189 ms for v13 and 144/169 ms for v14. Separate endpoint suite runs on the pinned snapshot gave 100/140 ms before and 127/149 ms after for native, 59/63 and 61/68 ms for VCR. A focused rerun gave 123/160 ms native. Race poses went from 5.2 to 5.9 ms median and corner passes from 28 to 48 ms. Unchanged session and leaderboard routes varied too. Recheck on a stable host. Do not infer a general speedup or migrate existing rows from these trials. For comparable runs pass the same isolated copy to the endpoint command with `--db`.

All 482 cached native laps (6,062,950 points) reconstructed exactly, including metadata, missing fields and wheel tuples. This checks what the app retained, not every sample in every original DuckDB. In a scratch SQLite database with equivalent keys, compressed payload went from 419.61 to 147.22 MB. Table plus primary index pages went from 420.40 to 147.78 MB, **272.62 MB less (64.8%)**. Running this experiment freed no production space. On 49 matched laps, median JSON/Brotli 6 encoding took 167.7 ms versus 122.9 ms for the column codec with Brotli 9.

Fresh Node process per path, 241 consecutive lap pairs, SQLite lookup plus a speed scan included. Each mode read the same sample count and produced the same speed checksum. The pairs represent memory pressure, not matched driver comparisons. RSS is the whole process high-water mark, including garbage collection.

| Consumer | Median ms/pair | p95 ms/pair | Peak MiB |
|---|---:|---:|---:|
| Current JSON points | 112.8 | 196.9 | 364 |
| Columns reconstructed as points | 67.4 | 186.1 | 679 |
| Full columns | 19.7 | 49.5 | 385 |
| Seven requested channels | 10.1 | 21.7 | 175 |

**Avoid rebuilding every point object.** A separate 40-lap trial sampled by point count rotated the three body paths. Median cache decode through body encoding and local parsing was 123.7 ms for JSON, 132.0 ms for columns converted back to JSON and 16.0 ms for columns sent as Float64 views with metadata. Raw aggregate bodies were 408.83 MB for JSON and 182.00 MB for binary. Every view was checked against decoded columns. This excludes actual transfer, live overlays, derived wheel slip and drawing. Float64 here is a transport experiment only.

### Replay archive

The inventory covered 92,266 trajectories (6.779 GB), including 32,115 whose catalog path was absent. It included 1,300 compact race projections (57.77 MB). The codec comparison used 80 ordinary blobs with files, 40 without, and 20 with projections, sampled across compressed sizes. This intentionally overrepresents extremes. Do not extrapolate the percentages to a full migration.

- **Keep whole replay laps for now.** Three independent frames for map, extra motion and remaining channels added 0.37% across the 120 ordinary rows. Full and selective reads matched. For the 80 present-file rows median map decode improved from 1.71 to 0.92 ms. Motion improved only from 3.98 to 3.68 ms, with worse p95. This excludes SQLite range access. A separated map frame alone cannot drive the followed-car HUD.
- **Keep the race projection.** Across 20 repetitive rows a full-rate clock plus shared change indexes reduced original payload from 1,083,611 to 1,073,503 bytes. Current projections add 995,861 bytes in this sample. Compact source expansion took 10.74 ms median before race resampling. Existing 10 Hz projection decode took 0.33 ms and matched every resampled field. No retirement or stop was discarded. A direct seek in compressed source runs remains untested.
- **Compression-only experiment.** Recompressing the same encoded bytes of 120 ordinary laps took 2.81 s at Brotli 9, 0.85 s at 6 (+0.64% bytes) and 0.17 s at Zstandard 3 (+8.7% bytes). On the 40 native laps quality 6 added 0.09% and cut median compression from 67.1 to 26.1 ms. These exclude column packing. All decompressed buffers matched.

### Brotli 9 ingestion

[Replay ingestion harness](../../performance/ENDPOINT_BENCHMARKS.md#replay-ingestion), one fresh database per recording, all racing drivers, no safety car. Player conditions come from the session lap classification. Wet means at least one wet player lap. Times in seconds, sizes in decimal MB. First read includes worker startup, primary commit and loading the default lap. Total ends after all driver saves. CPU covers the process including libuv. DB includes the final checkpoint, WAL is sampled and TEMP counts allocated pages after stream flush.

| Recording | Drivers | Lap rows | First read | Total | CPU | DB | WAL | TEMP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Monza Curva Grande Q1 3, dry | 20 | 80 | 1.14 | 3.84 | 7.25 | 8.20 | 4.21 | 61.08 |
| Sarthe Q1 50, wet | 62 | 141 | 2.34 | 13.32 | 21.67 | 25.76 | 4.61 | 253.66 |
| Road Atlanta R1 5, wet | 19 | 386 | 4.00 | 23.14 | 43.39 | 32.89 | 7.09 | 367.24 |
| Fuji R1 36, dry | 30 | 1,005 | 6.27 | 37.44 | 76.97 | 91.70 | 6.90 | 662.24 |

Each field matched the requested slots, the default lap resolved to the player and SQLite integrity passed. Repeating Monza reproduced every decompressed lap payload and all seven normalized table comparisons. TEMP dominates ingestion space and is released when the worker closes. Changing the final compression quality would not shrink that staging area.

### VCR field experiments

The [byte breakdown](../../analysis/STORAGE.md#where-replay-bytes-go) explains why the experiment targets motion channels. The baseline is the existing LMTB v2 blob at Brotli 9. All transformations act on retained data, with no assumption that the game file still exists.

**Method.** Partition all 92,266 rows into ordinary source-present (59,080), ordinary path-absent (31,256), compact race projection (1,300) and pace car (630). Order each by stored bytes, filename and row ID. Sample the midpoint of each equal-count bin, taking 192, 96, 24 and 8 rows respectively. The 320 rows contain 3,774,670 samples. The two passes use the same rows. Full reconstructed metadata and values must pass strict deep equality. Also check selected map and race columns, and require the Rice round trip to reproduce the exact uncompressed bytes. The first two cohorts contain a varying longitudinal velocity channel in 190/192 and 22/96 rows respectively, so newer data offers more opportunity.

**Why keep speed independent?** Predicting speed from longitudinal velocity forces map reads to decode velocity. A world-axis representation adds both velocity components, heading and corrections. Reversing the dependency lets the map read the original speed and leaves the extra work to a velocity request. Retain the exact integer difference including reversals, outliers, gaps and fallback speeds. All alternatives except Rice alone also preserve the indexes of rare negative zeros so a single signed zero need not force a Float64 column.

| Candidate | Sample MB | Sample saving | Estimated archive saving |
|---|---:|---:|---:|
| Current | 22.748 | — | — |
| Signed-zero positions only | 22.523 | 0.99% | 70 MB |
| **Velocity residual, direct speed** | **21.807** | **4.14%** | **284 MB** |
| Velocity residual and discrete codes | 21.149 | 7.03% | 480 MB |
| Speed residual, direct velocity | 21.800 | 4.17% | 286 MB |
| Speed residual and discrete codes | 21.119 | 7.16% | 488 MB |
| World-axis motion and codes, direct speed | 20.577 | 9.54% | 648 MB |
| World-axis motion, codes and speed residual | 19.836 | 12.80% | 870 MB |
| Same with Rice coding | 19.737 | 13.24% | 918 MB |
| Rice coding alone | 23.984 | −5.43% | −347 MB |

Estimated payload savings sum each cohort's current bytes multiplied by its sampled saving fraction.
These are planning estimates from one size-stratified sample, not guaranteed reductions. Do not add
rows. The estimates exclude SQLite allocation, maintenance work and other tables. The only complete
recording trial is below. Codes cover RPM, pedals, steering, yaw rate, tyre slide and brake
temperatures when exactly reversible. World-axis motion stores coarse components and two correction
streams per pair. The prototype retains every point and all available fields. No missing channel
is synthesized. The 18 additional synthetic round trips included empty, one-point, 127/128/129
sample boundaries, signed zero, nullable tuples, late flags, reverse motion and fallback values.

**Measured cost.** On 192 ordinary source-present trajectories, the world-axis variant increased median full decode from 3.35 to 7.15 ms, map decode from 1.20 to 2.46 ms and race-channel decode from 2.38 to 4.88 ms. Keeping speed independent with world-axis motion restored map decode to 1.18 ms, but race-channel decode still took 3.55 ms. Rice alone increased bytes and raised median inflation from 0.75 to 3.27 ms. Rice on world codes improved size only slightly. Do not add a second entropy codec.

**Full-recording check.** Daytona Road Course R1 14 was independently copied into in-memory SQLite with the trajectory table, primary key and byte index. The world-axis candidate reconstructed all 1,148 rows and 7,946,829 samples exactly. Four rows grew. Payload went from 94.43 to 80.36 MB. Allocated bytes including both indexes went from 95.78 to 81.73 MB. Cumulative SQLite lookup plus full column decode went from 8.76 to 15.95 s. This is a codec test, excluding HTTP, browser rendering, live VCR ingestion, file I/O and WAL. No production database space was reclaimed.

**Preferred experiment.** The direct-speed velocity residual also passed all Daytona rows. No
blob grew. Payload fell to 89.80 MB and allocated space to 91.16 MB. Full lookup and decode
took 8.51 s versus 8.14 s in that run (+4.5%). On the ordinary present-file sample its median
full/map/race-channel reads took 4.43/1.47/2.93 ms against 4.41/1.46/2.86 ms. Full-read p95
rose from 11.50 to 12.45 ms. Adding discrete codes pushed the full median to 6.54 ms. Keep
the simpler variant for the next integration trial. Timings are paired within each run, with
other work on the machine. Compare sizes across runs and repeat timing in isolation before rollout.

**Separate VCR decision after step 2.** On a disposable copy, test signed-zero handling and velocity residuals first. Preserve direct speed, the current race projection, roster identity and the entire lap clock. Test paired full, map, race, edge and corner reads on the same machine without competing work. Compare the result with leaving VCR untouched. Only consider a version change after testing every archived blob, cross-runtime numeric parity, actual SQLite footprint including temporary disk, and p95 end-to-end playback. The prototype reuses the existing encoding in memory with additional fields for its own reader. Never insert those experimental bytes into a production table. A future migration must explicitly version the semantics, update every selective reader and avoid ongoing compatibility branches.

## Reproduce

From the repository root with Node 24, run these commands separately. Use the directory printed by the native command for the two dependent tools. The original SQLite database is opened read-only. Reports and disposable private data stay under ignored `.cache/storage/`. Allow about 600 MB for the two native tables on this corpus. Remove the generated trial database after review.

```powershell
node --import tsx tools/benchmarks/storage/native.ts
$trial = '.cache/storage/native-REPLACE_WITH_PRINTED_SUFFIX'
foreach ($mode in 'json','points','columns','selected') {
  node --import tsx tools/benchmarks/storage/read.ts $trial $mode
}
node --import tsx tools/benchmarks/storage/transport.ts $trial
node --import tsx tools/benchmarks/storage/replay.ts
node --import tsx tools/benchmarks/storage/vcr.ts --pages
node --import tsx tools/benchmarks/storage/vcr.ts --direct
node --import tsx tools/benchmarks/storage/vcrSession.ts
node --import tsx tools/benchmarks/storage/vcrSession.ts --direct
```

The native command also accepts `--smoke` for four rows. The VCR sampler accepts `--smoke` for four per cohort and `--pages` for a full SQLite allocation scan. The session check accepts an exact stored replay filename, defaulting to Daytona Road Course R1 14. Record run conditions and rerun before production decisions. The harness is temporary. It targets this schema and the current 10 Hz projection version.

## Prior results

The 2026-10-12 POC (107 laps/554,733 samples) used 14.00 MiB for then-current columnar JSON,
15.68 MiB for plain lossless Float64 columns and 73.70 MiB for source columns plus exact prepared
views. Both replacements were rejected on size. Those are historical candidates, not the later
scaled/delta binary codec. Do not repeat them without a new size argument.

## Constraints before implementation

- Preserve one authoritative known-source representation, boundary context and discarded-field limits.
  New projections should rebuild from retained rows; do not require unavailable original VCRs.
- Filters/dynamics currently run after resolution selection. Full-resolution preparation plus point
  selection can change results; validate that explicitly or retain resolution-specific corrections.
  Arbitrary requested budgets/spacings still need an honest fallback/readiness contract.
- Fused native DuckDB and VCR data have different clocks/densities. Avoid another full sample copy;
  keep source identity, exact layouts, line-cut interpolation and four-wheel channels intact.
- Separate encoding/decoder semantics from derived geometry/display/fusion revisions. Rebuild derived
  projections without forcing a VCR reparse; atomically publish complete generations while old ones serve.
- Keep decoding/preparation in workers, bounded in memory, with source-identity checks and per-driver
  atomic commits. Traffic may remain independently lazy/rebuildable.

Do not start a migration before measuring these tradeoffs and choosing an accepted retained-data contract.
