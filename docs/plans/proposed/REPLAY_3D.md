# 3D replay: state and next round

Reviewed 2026-11-29 against the code and Git. Implementation lives in [CODE_MAP](../../CODE_MAP.md)
(replay inspector, `src/components/replay/view3d/`); the package contract is the pipeline's `docs/SCENE_PACKAGE.md` and
[plugin setup](../../PLUGINS.md). This file holds what is still open, the targets, and the decisions and rejected designs that
the next round must not redo. Completed delivery plans (simplified viewer, architecture R1–R8, renderer v2, performance review,
race replay steps 1–3, fidelity audits, the night release of 2026-11-25/26, the shader composer) are in Git history.

## Where it stands

- **One scene for lap and race.** A scene shell per layout (`scene/sceneShells.ts`) serves the lap view (car + ghost) and the
  race view (whole grid on the session clock), kept loaded behind 2D; one WebGL context per circuit.
- **Package:** personal-v31 (schema 24, the track-light sums baked per vertex) is in `.env.local`. One colour rule for scenery and cars:
  sRGB when the format has an sRGB form and the DDS tag, the annotation or the SPECULARMAP stage says so; normals, BC4 and BC5
  linear. Colour-rule confirmation research was parked by the user as unnecessary: revisit only if a texture looks wrong or a
  new format appears.
- **Look:** the day reference is the RenderDoc set D1–D11 since 2026-11-27 (the game's own frames with their cameras and car
  poses; run dayrd-app5: mean dE 6.33, brightness ratio f 0.954, 9/11 in band). The freezes (freeze-v18 accepted 2026-11-15,
  freeze-v26 2026-11-24, 61 views) are history: their cameras never matched the game. The road groove at `ASSUMED_RUBBER` 51
  drawn whole (groove 0.20) stays as the accepted darker road (meant to be 13).
- **Night:** one continuous day-to-night scene (sun, moon and the Perez night sky, the game's night switches, track lights per
  vertex, headlight beams per pixel, the cockpit light, bloom), on personal-v30 since 2026-11-26; the rules sit in
  `view3d/night/` and its module comments. Night set Q1–Q9: the Algarve race replay at the game's RenderDoc night frames.
- **Performance:** the user declared the goal met 2026-11-15 (table below).

## Targets and current numbers

Production build, headless Edge, 1920×1080, cold (fresh profile, no browser cache), this machine (RTX 5070 Ti). Machine load
moves these by several ms: compare only interleaved A/B runs taken back to back, never during a build or export.

| Measure | Target (user) | freeze-v18 tree | personal-v20 tree (2026-11-16) | freeze-v26 tree (2026-11-24) |
|---|---|---|---|---|
| Lap first frame | < 5 s (2026-11-11) | Fuji 4.1 s, Silverstone 4.7 s | Fuji 4.6 s, Silverstone 5.1 s | Fuji 4.9 s, Silverstone 5.7 s |
| Lap playable, not stuck | < 7 s | met | met | met |
| Lap frame p50 / p99 after 7 s | < 10 / < 30 ms (2026-11-11); p99 ≤ 16.7 ms kept as the v2 aim | Fuji 2.8 / 16.5 ms, Silverstone 3.2 / 20.2 ms | Fuji 3.0 / 18.1 ms, Silverstone 3.2 / 15.0 ms | Fuji 5.2 / 24.6 ms, Silverstone 5.8 / 16.4 ms |
| Le Mans race start shown | < 5 s | 5.0–5.3 s | 5.4–5.8 s | — |
| Le Mans race start p50 / p95 / p99 | ≤ 10 / ≤ 16.7 ms (2026-11-14); p99 < 30 | 8.1–8.8 ms / 14.7–16 ms / 26.5–28.7 ms | 9.6–9.8 ms / 15.2–15.8 ms / 27–30 ms | — |
| Draws per frame | < 1,000 in every frame (a guide only) | ~750 at the race start | — | — |
| JS heap, disk | no higher than before each change; the package must not grow without an offsetting saving | — | — | Fuji 337 MiB, Silverstone 325 MiB |

freeze-v26 timing: the lap first frame and p50 drifted up since v18 (p50 varies 3–6 ms between runs on 2026-11-24; the readout
on/off A/B shows no readout cost); the cause is not measured yet.

Tools: `npm run benchmark:replay3d:suite -- --package personal-v18 --runs 2 --seconds 20` with
`PLAYWRIGHT_NODE_MODULES=C:/Documents/LMUTrackPipeline` ([harness](../../../tools/benchmarks/replay3d/README.md)); `--package`
is only a label, the backend's `LMU_PLUGIN_ROOT` decides what is measured. The race-start bench (Le Mans
`2026_10_22_14_49_23-99R1`, t = 190, 62 cars) is still a scratch script, not in the repo.

Look checks: D1–D11 and night Q1 Q2 for each change, D1–D11 and Q1–Q9 after a batch, captured by
`docs/local/replay-3d-reference/inputs/night.mjs` (`SET=day.json` for the day set) and scored by `day_score.py` / `score.py`
against the game frames. The capture hooks are a local patch (`inputs/capture-hooks.patch`), applied to a scratch copy of the
tree, never committed.
## Rules

- Game values reach the app only through the package; no game names in app source, docs or tests. A constant fitted to the
  reference frames is named as one with the frames it came from. The exporter stays true to the game files (no decimation or
  invented parts) and never encodes how to display.
- three.js through its public API only; never patch three. Materials are composed from our own shader parts (`view3d/shaders/`), no `onBeforeCompile`. Remaining
  borderline use: `batching/batchedParts.ts` releases buffer arrays after upload.
- Anything that changes `scene.environment` or an `envMap`'s size or presence after the warm-up recompiles every lit material;
  anything that never draws needs `layers.mask` 0, or r187's `compile()` builds a program for it. The warm-up also links the
  shadow pass's depth programs (`shadowCasterPass.compile`); a caster's first shadow draw linked its program in the frame
  (Spa ~frame 390, 49–122 ms, removed 2026-11-27).
- A sampler more silently unbatches a material (texture units against `maxTextures`); count units before adding a map.
- Measure load with stage marks in a side build before proposing a load fix; estimates from waterfalls were wrong before.

## Decisions that stand

| Topic | Decision |
|---|---|
| Texture sharpening | 2 MiB upload budget a frame, shared by every warm-up and the sharpening, excess carried as debt; 1 MiB and 0.5 MiB were measured and rejected (sharpening 12–36 s, tail unchanged) |
| Car textures | The package sizes them (livery albedo and paint region 2048, other exterior maps 1024); the app adds no cap |
| Car reflection probe | 1024 px faces. With the package's reflection set (schema 17, the game's REFMAP0 set: a face is ~5 draws and 0.1-0.6 M triangles instead of ~216 draws and up to 3.7 M) three faces a frame, a cube every two frames as the game draws it, the prefilter and convolution riding the frames after (2026-11-16, personal-v20). Measured at the Le Mans start: frame p50 unchanged (~10.4 ms), GPU memory +165 MB, JS heap +194 MB; p95 16 to 27 ms, which was the exposure's CPU readback waiting on the busier GPU (4–6 ms median, 24 ms worst, ~15 a second), not the conversions: the exposure now meters and adapts on the GPU (2026-11-16, p95 back to 15.2–15.8 ms, slow frames 67 to ~28). Against a cube renewed every frame, the set reflects nearly the full scenery's picture (mean difference 0.29 Silverstone, 1.37 Barcelona), and the set at the game's rate is as close to that reference as the slower full-scenery probe with the overhead correction (Silverstone 0.98 vs 0.85, Barcelona 3.6 vs 4.2). Every layout ships the set; the full-scenery probe (one face a frame) was removed 2026-11-16. Near race cars share the followed car's probe. Between probes, car paint corrects its rising rays with depth maps of the scenery from above and below (car/overheadMap.ts): a ray meets a bridge, gantry or tree where it passes between an underside and its top, so their reflection slides over the car instead of stepping at each probe (2026-11-16; against a probe renewed every frame, Barcelona's bridge mean error 8.1 to 3.9). A fixed thickness under the tops was tried first: 3 m missed thick decks, 8 m counted the open space under gantries. Glass, lamps and trim take the same correction (car/carReflection.ts), with the venue's cube for the sky. A probe renewed 3x faster scored the same against the every-frame reference, and a ground-lit underside in place of the probe's view of the structure scored worse (Barcelona 3.9 to 9.7). A probe parallax (per-texel distances) was tried first and dropped: the probe, drawn ~25 m behind the car at speed, never saw the deck above the car and flashed bright on entry |
| Far shadow cascade | Cached; not redrawn when a chunk joins (Silverstone garages lighter or darker by load order, accepted) |
| Race field | Nearest 6 in view as full models (kept once built, for smooth traversal; parsed bodies not released), the rest as the body's far model, which casts and takes the sun's shadow too (the shadow does not pop at the tier switch, 2026-11-16); steering on full models only; far lamps for the nearest 16 within 1000 m; ghost drawn part by part |
| Clouds and exposure | World-fixed cloud layer, sun visibility from the camera; meter −ln(1 − Y709(mean tone-mapped)) / E and the package's law; cloud sun dimming on; the sky's and each camera type's clear-to-overcast share follow the weather at their `weatherBlendRate` per second, as the game's do (the sun's light follows the visibility as measured) |
| Road surface | Assumed rubber 51 on every element; the replay's own surface water is stored with its laps (`replay_road_water`, v11; [format](../../REPLAY_CACHE_FORMAT.md#road-water)), served by `/api/sessions/:sessionId/replay/road-water` and drawn on wet roads and kerbs, smoothed over each vertex's neighbours where the game draws it per vertex (user 2026-12-05: its drying line edge is a sawtooth along the triangles; road decals take the track's median water, as the game's do) in the race view and, at the lap start, in the lap view; car paint takes raindrops that build up over 30 s of rain and fade 30 s after it stops, as the game's run-time drop map does (`car/wetPaint.ts`, timed by `ReplayDaylightClock.paintDrops` from the cached rain, so a seek shows the same drops); rubber, loose material and temperature are not stored (user "not now"); never add a .Vcr file read for them |
| Lamps | Headlight, brake and 4 Hz pit flash from the replay; disc glow parked (`docs/local/parked-disc-glow`) until a proven temperature mapping |
| Race timeline | The ticks are the followed (selected) car's laps, so they stop where it retires; never the leader's (user, 2026-11-17) |

## Rejected or parked, with the reason

- **Precomputed visibility per 40 m segment** (pipeline lists): main draws −25–35 %, but holes (thin and far objects, see-through
  fences counted as occluders) and +1.5–3 min export per layout. Parked by the user; not to be re-proposed unless raised.
- **Distance-based scenery loading** for circular venues: draws p95 516 → 854, +0.8 GB. Rejected; coarse ground in the horizon chunk instead.
- **Pre-linking every field body's programs during load:** load 6.5 → 11.5 s, heap +530 MB. Rejected; main-thread slicing kept.
- **Compile on arrival alone, car reduced-levels-first alone, deferring the environment:** no first-frame gain, measured.
- **Uber car material, merged anchors (renderer v2 P2/P3), livery texture arrays:** not needed for the targets; arrays are also
  blocked (r187's `copyTextureToTexture` has no compressed 2D → array layer path).
- **Ahead-of-time PMREM link:** three has no public pre-link; a cold launch pays ~0.8 s once. Propose upstream if it matters.
- **Transparent sort far-to-near under reversed depth:** hid a wheel display behind its glass; parked in `docs/local/parked-transparent-sort` until the
  screen/glass order is understood. Clouds keep their own order.
- **WebGPU/TSL migration, splitting scenery into more meshes, shorter resident windows:** more draws or hidden cost.
- **Look alternatives measured and left:** a white zenith sun (better on Daytona, worse on the other three circuits), turbidity
  fixed at 3.25, haze colour at 2°, exposure clamps per camera type, a sun-facing billboard shadow pass.
- **Shared rear-view mirror exposure metering (2026-11-30):** in the game, chase and cockpit cameras share one mod-6 meter
  counter between the forward pass and the virtual rear-view mirror (`gcd(6, 2) = 2`, so parity locks onto one pass; e.g. D4
  metered forward while D1/D2/D5 metered the mirror). Validated on D1–D11 + Q1–Q9 (mean ΔE 5.27 → 4.56, 13/20 → 18/20 in
  band, +0.5–1.8 ms CPU at 3-frame cadence). Discarded by the user: the viewer focuses on the forward view and does not draw a
  virtual mirror, and our forward exposure law already matches the game within 0.02 stops when the game meters forward (D3, D4).
- **Shader composer alternatives (2026-11-27):** three's node materials (they target `WebGPURenderer` in r187), a renderer of our
  own, and keeping the built-ins with tidier patches (still string surgery on three's source).
- **Known limits accepted:** MSAA resolves before the tone map, no temporal AA, ambient occlusion multiplies the whole image.

## Next round

The user's order (2026-11-15): colour fix, freeze (both done), then the analysis and UX work for using the 3D replay during
telemetry and race analysis.

### Analysis and UX

Proposed 2026-11-15: (1) corner focus, (2) driving markers, (3) lap events, (4) time-loss reel, (5) incident replays,
(6) car tags, (7) battle camera, (8) the followed car's event list. The user took 1 first, then 2 and 5 are next. Click-to-follow
a car: the user said "not now"; don't re-offer.

- **Corner focus (built 2026-11-16)**: a corner picked while the 3D view shows puts the cursor at its stretch and playback repeats
  it (`laps/useCornerFocus.ts`, the loop on `replayPlaybackCursor.ts`). The stretch starts 30 m before the brake point and ends as
  far past the slowest point; the corner segment itself runs speed peak to speed peak, a straight each side. The camera stays as
  it is (chase by default, the user's call); the bar's Corner view frames the stretch from the orbit camera outside the turn
  (`camera/cornerFraming.ts`). Slow plays at 0.5x.
- **Driving markers (built 2026-11-16)**: while a corner is focused, each lap's brake point, turn-in, slowest point and throttle
  on (the corner table's) lie on the road as stripes across its line, in the lap's colour; the comparison lap's are narrower and
  on top (`laps/drivingMarks.ts`, drawn through the line meshes' colour path in `racingLine.ts`). The comparison lap's slowest
  point is its own (`baselineMinDistM`), picked as the primary lap's. No labels: the bar shows the corner's time. Only the
  picked corner, the user's call over every corner.
- **Incident replays**: the race view's incident pick already lands 5 s before; it would add a camera on both cars and slow motion.

### Fidelity

- Known gaps carried in freeze-v18: Daytona's sun brighter than the game's under its clouds, Daytona chase F5 too bright,
  transparent objects in three's order.
- Replay data not drawn yet (decoded in `docs/VCR_FORMAT.md` unless noted), parked for a later round in this order: tyre smoke
  and sparks (§4.11 effect levels and spark points; decoder fields, one shared particle effect, needs the replay cache), fitted tyre compound (§4.12; a texture per
  compound), brake disc glow (temperatures decoded), damage and debris (§4.5, §4.22; package extents and parts by bit), flags
  and track lights (§4.17, §4.18), exhaust effects (trigger meaning not established), tyre squish and tread (player car only).
- The track-average groove reads the median rubber, an approximation. The real groove check waits for a filled surface (the
  Daytona cloud captures hold rubber on 51–54 % of the road).
- Ligier alternative bodies unselected; McLaren 720S render baselines and the Roof camera not yet checked by eye.
- Night, open: at dusk `setDaylight` relights only on a 0.25° sun step or a cloud step, not on the ambient's own steps
  (planned in the night release, not built); the car cube's box projection (not in v30: the exporter traces the margin first;
  until then plain paint reflection); far cars' brake lights and headlights at dusk or night against a game capture (user
  "not now", 2026-11-25). Not blocking: a moonless deep-night capture (optional, the user's call), the per-object spot list
  rule, the 0.515 dome zenith fit, the `NightLightThreshold` default, how the game reads Fuji `NightLight_80`, driver models.

### Performance

- Le Mans race start shows at 5.4–5.8 s with the reflection set, over the 5 s line; remaining slow frames are the start burst
  (near car batching, warm compile, near loads).
- Follow switch (2026-11-17): the camera moves to the clicked car in ~0.1 s. The followed car is its body's field near car, lent
  (shared materials and batches), plus its cabin (the interior parts and the interior file at full level, own batches). It shows
  0.5-1.8 s later (Fuji, six rows): 0.5 s when the body is already near, else mostly the cabin's parse (0.2-1.3 s), then 14-19 MB
  of geometry uploaded; long frames 45-75 ms. The full model path it replaced took 1.0-1.5 s with 38-49 MB. Batches and a cabin
  wait in a layer no pass draws until warmed: drawn first, each new material linked its program at the draw (~200 ms each, a
  2-4 s stall per switch). A cockpit view still waits for the cabin. At the race start the followed car's body builds its full models
  first (from ~0.4 s, its cabin loading meanwhile), its far models and the other bodies after: Fuji 5.6 s against 5.1-5.3 s on
  the full model path (6.2 s waiting for the far models first); play heap 789 MB against 825 MB. The full models now build while
  the scenery loads (done ~2.1 s) and take 1.8 s instead of 0.8 s: the start is bound by that shared load.
- Fuji lap p99 18.1 ms against the 16.7 ms aim (personal-v20, measured before the GPU exposure).
- Night performance review, not run yet: frame time by day and at night (the Le Mans race start at 21:00 with the full field,
  Sebring dusk), warm-up time, GPU memory, package size and build time.
- Car arrival, accepted as is (2026-11-28, Barcelona GT3 race at t = 300 s, real clock, 144 Hz): after the relight fix most frames over 25 ms
  (about 28 a minute) are one burst as a new body's full model first builds: three's GLB parse and meshopt copy (~31 ms in one
  go), its materials (~23 ms), then program links and texture uploads. Slicing inside the build shortened its tasks but moved
  no frame time and was reverted. Building every body's full models right after its far models removed the burst (7–15 slow
  frames a minute after the first 30 s, against 27–31) but made the first ~20 s rougher (163–183 against 106–122) with the
  loading screen unchanged; GPU memory not measured. The user chose to leave it as is (2026-11-29): full models build on demand, the burst accepted; preloading is not to be re-proposed.

### Race replay

- Pose rate check: 10 Hz windows with interpolation against 20 Hz.
- Labels over cars, flags and weather overlays: later.
