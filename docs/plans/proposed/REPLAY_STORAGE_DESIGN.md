# Shared lap codec proof of concept

**Resume at step 2.** The isolated POC passed exactness and size checks for the native lap cache. The next decision is whether a column consumer can preserve fusion and playback behaviour without a memory regression. No production migration or endpoint change has been made. Start from the [current replay contract](../../REPLAY_CACHE_FORMAT.md) and [source analysis](../../analysis/STORAGE.md).

Priority order is correctness and retention, then total storage, read response and ingestion cost. Keep one current reader per format after migration. Do not merge sources that have different clocks, precision or channel meaning.

## Delivery checklist

1. [x] Checkpoint existing work (`363087a00`), inventory replay rows, round-trip the native cache, compare read paths, grouping, compression, stationary runs and a typed binary body. Results below.
2. [ ] **Build a native-only integration on an isolated database.** Generalize the point-column adapter in `server/core/replay/replayTrajectoryCodec.ts` to preserve source-specific metadata types. Remove the prototype cast. Reuse `lapColumnsCodec.ts`. Exercise `dbTelemetryStore.ts` and `replayTelemetryService.ts` with a worker and a bounded two-lap read. Keep the game's DuckDB files unchanged. Measure the cost of direct reads on cache misses. Keep SQL corner passes and existing replay blobs.
3. [ ] **Protect identity first.** Test replaced filenames, deleted sources, repeated lap numbers and similar times across split files. Link by verified recording generation, exact layout, participant and clock interval. Preserve archived entries without guessing a new link. Test sparse settings before lap start, late channels, tyre tuples, missing values, sign and steering setup, partial and empty laps. Keep archived-only bytes out of the evictable cache budget.
4. [ ] **Test the full consumer path.** Carry columns through native/VCR coordinate fusion and line cuts. Compare native, replay, fused, full-rate, 2 m and 400-point responses. Check A/B reference pairs, lap and race 2D/3D, cockpit switches, corners, gaps, extrema and braking onset. Keep XML timing authoritative. Validate a typed response in the real API client including wire compression, error handling and cancellation. Compare cold and warm p50/p95 to first usable chart or frame, peak RSS, browser allocations, main-thread stalls and worker queue time against the same cohort. Reject regressions or a permanent second sample copy.
5. [ ] **Choose compression independently.** Time Brotli 6 against 9 through full worker ingestion on wet and dry sessions, long races and short runs. Measure first playable lap, total worker CPU and DB/WAL/temp peak. Keep quality 9 until those results justify a change. Revisit grouping only if the UI actually requests narrow reads. Keep compact race runs unless a replacement matches random-seek latency and tick parity. Defer direct VCR indexing and any source-availability trade-off.
6. [ ] **Rehearse the offline migration on a copy.** Record schema and codec versions, counts, checksums and source coverage. Verify every row including sources no longer on disk. Test interrupted rerun, stale sources, insufficient disk and rollback to a verified backup. Atomically publish only a validated generation. Use one current production decoder, retire the one-time conversion path and verify actual reclaimed file space separately from reusable pages. No live database rewrite during the POC.
7. [ ] **Acceptance and deletion.** Run the [endpoint suite](../../performance/ENDPOINT_BENCHMARKS.md) before and after API work, full tests, lint and build. Update the native and replay format contracts and code map. Preserve durable findings, delete this plan and its temporary benchmark tools when delivery is complete, remove links from the work queue, performance notes and replay contract, then run the documentation audit.

## Measurements and decisions

Local Node 24.21.0, decimal MB. Single-machine trials, no controlled OS cache. These timings measure the stated operations only. The real HTTP, fusion and browser path remains open.

### Native cache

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
- **Trial Brotli 6 before adding another dependency or format.** Recompressing the same encoded bytes of 120 ordinary laps took 2.81 s at Brotli 9, 0.85 s at 6 (+0.64% bytes) and 0.17 s at Zstandard 3 (+8.7% bytes). On the 40 native laps quality 6 added 0.09% and cut median compression from 67.1 to 26.1 ms. These exclude column packing. All decompressed buffers matched.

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
```

The native command also accepts `--smoke` for four rows. Record run conditions and rerun before production decisions. The harness is temporary. It targets this schema and the current 10 Hz projection version.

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
