# App replay cache binary lap format

This contract covers the app's SQLite lap blobs. The game writes a separate [VCR stream](VCR_FORMAT.md).
The [native lap cache](TELEMETRY_FORMAT.md#native-lap-cache) also uses this encoding as of v14.
Both sources use the same point adapter and binary codec. Their metadata, clocks and row versions stay independent.

## Ownership and versions

`server/core/replay/lapColumnsCodec.ts` defines `encodeLapColumns` and `decodeLapColumns`.
`replayTrajectoryCodec.ts` converts trajectories to/from the columnar lap object;
race poses and corner passes share channel access through `server/traffic/lapSamples.ts`. The VCR blob is
`replay_trajectories.trajectory_br`; `trajectory_bytes` holds its length, set by every insert, for the
replay cache list's sizes. SQLite row ownership and worker ingestion are described in
[CODE_MAP](CODE_MAP.md).

Encoding version **2** is inside each blob. The row's `parser_version` identifies decoder semantics,
not the binary encoding. The reader rejects missing magic and unknown encoding versions; it has
no legacy JSON or encoding 1 branch.
Future compatibility changes need a documented supported migration/rebuild path that
preserves retained rows whose original VCR files have been deleted.

## Container

The entire uncompressed payload is compressed with Brotli, quality 9 on write.

| Uncompressed offset | Representation | Meaning |
|---|---|---|
| 0–3 | ASCII `LMTB` | Magic |
| 4 | Unsigned byte | Encoding version, currently 2 |
| 5–8 | UInt32 little endian | UTF-8 header length in bytes |
| 9 onward | UTF-8 JSON, then binary parts | Header followed by columns in descriptor order |

Header shape: `{lap, columns: [{key, column}]}`. `lap` contains the stored object excluding
`columns`, including `pointsLength`, metadata and constant channels. A column descriptor records
its kind and ordered part byte lengths; numeric descriptors also carry nullability and scaled
descriptors carry decimal count, step, difference order and byte width. Tuple descriptors contain their four child descriptors.

## Columns and exactness

- `scaled`: numeric values exactly representable with 0–4 decimal places, or else as a fraction of
  `2^1`–`2^16` (`binary`, `decimals` then holds the power); scaled integers have absolute value below
  `2^30`. They are divided by their greatest common divisor (`step`, omitted when 1), a null repeats
  the previous integer, and the integers are differenced `order` times (0–3, the order whose zigzag
  residuals need the fewest bits). Residuals are zigzag mapped and stored as `width` byte planes
  (1–4, the widest residual). Value = `n × step / 10^decimals` (or `/ 2^decimals`).
- `f32` / `f64`: numeric arrays, float32 only when every value is exactly representable there.
- `bool`: bytes 0 = false, 1 = true, 2 = null.
- `tuple4`: four numeric subcolumns and, when needed, an outer null mask; wheel arrays retain
  FL/FR/RL/RR order from the trajectory contract.
- `json`: UTF-8 JSON fallback for columns not exactly handled by the specialized encodings.

Nullable numeric/tuple columns use a byte per sample with a nonzero byte marking null. Numeric
payload placeholders do not replace unavailable values with physical zero. Typed-array payloads
use host byte order (little endian on the current Windows/x64 environment); the format has no
payload-endianness marker. Portability to a different host order is not established by this review.

Each specialized candidate is decoded and compared with `Object.is` (including tuple items),
then widened or replaced with JSON on mismatch. No new rounding is introduced by the encoding;
source/parser precision is separate. Empty laps have zero points and may have zero columns.
Metadata and constants remain JSON, so the numeric exactness checks apply to encoded columns.

Selected-column reads still decompress the entire blob and parse the header. They skip decoding
unrequested column parts; this is not independently compressed random access. Lap-edge reads
select the needed samples through `replayTrajectoryCodec.ts`.

## Stored semantics and verification

Rows store the canonical served garage state, ISO 8855 steering convention, Virtual Energy and
calibrated ambient representation. The historical rewrite applied former read-time fixes once;
the current reader does not reapply them based on parser age. A semantic change must describe how
retained rows are upgraded rather than silently introducing competing representations.

Parser `v9` (2026-11-10) adds the per-wheel `wheelAngularSpeeds` (rad/s), `suspensionDeflections` (m),
`wheelLoads` (N) and `tireSlideSpeeds` (m/s) and stores all four brake temperatures (°C). Replays whose VCR is gone were
relabelled `v9` by the one-time migration, which rewrote their throttle
from the 5 bits older decoders kept (an estimate of the sixth) and removed the fields it could not rebuild (brake
temperatures, detached part state, the v3 tyre and suspension guesses); they have no per-wheel channels.

Parser `v10` (2026-11-10) adds every car's measured motion from the pose, turned to ISO 8855 vehicle axes in the
decoder (`replayPose.ts`): `accelLonG` and `accelLatG` (G, 3 decimals), `yawRateDeg` (deg/s, positive left, 2 decimals),
`velocityLon` and `velocityLat` (m/s, 3 decimals). With `rotY` at 4 decimals, turning them back gives every recorded
pose code exactly, so a later format change can rebuild the file values from the rows. The app reads `v10` rows only;
replays whose VCR is gone keep their `v9` content, relabelled `v10`, and have none of the five channels.

Parser `v11` (2026-12-04) adds the per-sample `rainLight` (pose byte 2, 0x40); the metadata's weather scan walks every
weather packet, and each `cloudField` sample is `[time, upper drift, lower drift, cells, rain]` with the track's rain (packet
byte 60, 0–255); road water is stored with the laps. Replays whose VCR is gone keep their `v10` content, relabelled `v11`:
their samples take the rain of `replay_conditions` at the sample's time (the same byte on almost every sample of the replays
still on disk), and they have no rain light and no road water.

## Road water

`replay_road_water` holds the replay's surface water (VCR channel 2 of [§4.21](VCR_FORMAT.md#421-track-surface-and-message-streams-opcodes-137-139-194-252))
every 30 s of session time: row `snapshot_index` k is the water at `time_sec` = 30 k, after every surface event at or
before it (`buildRoadWater`, `server/replay/decode/replaySurface.ts`). `elements` is the layout's RealRoad element count
(the package's `realRoad.elements`). The snapshot is 4 bits per element, ceil(elements / 2) bytes, the even element in the
low nibble: level = round(byte / 17), the byte restored as level × 17. `water_br` is Brotli (quality 11) of the snapshot
itself (`is_delta` 0, every 20th row) or of its XOR on the snapshot before (`is_delta` 1), so a read decodes at most 20
(`dbRoadWaterStore.ts`). A replay whose road never holds water keeps the one snapshot at 0. Rows are written once the
replay's laps are stored (`server/replay/roadWaterBuild.ts`, built on the file ingest worker); a replay whose layout has no
package element count, or whose file is gone, has none. Le Mans R1 53 (604,484 elements, 143 snapshots) stores 1.65 MB and
reads in under 30 ms.

`GET /api/sessions/:id/replay/road-water?t=` sends the two snapshots around session time t (t0 <= t < t1; both the last
one at or past it) as `u32 LE elements`, `f32 LE t0`, `f32 LE t1`, then the snapshot at t0 and the one at t1, packed as
stored (`encodeRoadWaterWire` / `decodeRoadWaterWire`, `shared/domain/scenery/roadWaterWire.ts`).

`test/server/core/replay/lapColumnsCodec.test.ts` covers codec behavior; trajectory and traffic
tests cover consumers. [Native laps](TELEMETRY_FORMAT.md#native-lap-cache) use the same encoding
with their own clocks and metadata. Keep a single full-rate source per lap. Plain Float64
columns and additional prepared views increased retained bytes in trials. See the
[storage analysis](analysis/STORAGE.md) for selective reads and reversible motion experiments.

## Repeated race poses

The optional `race_pose_runs` projection accelerates race windows for long, mostly stationary
trajectories. It does not change encoding 2, lap playback, telemetry or official timing. A foreign
key on filename, driver slot and lap key follows archive renames and removes the projection when
the parent is replaced. Normal ingest skips cars classified as Safety Car. Their roster entries
remain for identity and existing build keys. Race windows and new corner builds ignore their laps
even on older recordings.

For numbered laps with at least 15,000 samples, resample with the same 10 Hz race algorithm.
Keep a projection only if the number of distinct consecutive rows is at most half the tick count.
Compare all 24 Float32 fields bitwise. Changes during a stop, gaps, pit state and later motion
are retained. Retirement events alone never truncate the stream.

Version 1 is a zlib stream containing an Int32LE first tick, UInt32LE tick count and UInt32LE
run count, then one UInt32LE relative start tick per run and the corresponding Float32LE rows
in `RACE_POSE_CHANNELS` order. The first run begins at zero. Each runs until the next start or
the tick count, exclusive. Workers keep the rows compact and the server expands only requested
ticks. Missing or mismatched versions use the original lap. Bump `POSE_RUN_VERSION` when changing
the timing grid, resampling semantics, channel layout or encoding.

Run `node --import tsx tools/analysis/buildRacePoseRuns.ts [database-path]` to backfill older
databases (default `server/lmu_cache.db`). It skips current projections, verifies every tick
against the original resampled lap and only writes if the source blob still matches.
No VCR is required.
