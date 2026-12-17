# 3D replay follow-ups

Lap and race replay share the scene. See the [code map](../../CODE_MAP.md#4-3d-replay-srccomponentsreplayview3d)
and [package contract](../../PLUGINS.md#contract) for current ownership and compatibility.

## Performance targets

Use the [benchmark suite](../../../tools/benchmarks/replay3d/README.md) with a production build,
cold profile and 1920×1080 viewport. Interleave runs on the same machine and package.

| Measure | Target |
|---|---|
| Lap first frame / playable | Under 5 s / 7 s |
| Lap p50 / p99 after 7 s | Under 10 / 30 ms, aim for p99 ≤ 16.7 ms |
| Le Mans start visible | Under 5 s |
| Race start p50 / p95 / p99 | ≤ 10 / ≤ 16.7 / < 30 ms |
| Draws, heap and disk | Aim below 1,000 draws per frame. Avoid heap or net package growth. |

Older runs missed first-frame targets at Silverstone (5.7 s) and Le Mans (5.4–5.8 s).
They do not establish performance on the current package.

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

Keep the reflection set and GPU exposure metering. CPU readback stalled on busier frames.
Overhead and underside depth maps handle bridges better than a fixed thickness or probe parallax.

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

### Analysis and UX

Corner focus and driving markers are built. Later ideas include lap events, a time-loss reel,
car tags, a battle camera and the followed car's events. Leave click-to-follow deferred.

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

- Profile startup and follow switches separately. Cabin parsing and upload can delay the cockpit
  after the camera moves. Keep new batches hidden until warmed to avoid linking on first draw.
- Night performance review, not run yet: frame time by day and at night (the Le Mans race start at 21:00 with the full field,
  Sebring dusk), warm-up time, GPU memory, package size and build time.
- Keep on-demand car loading. The driver accepted arrival stalls on 2026-11-29.
  Preloading reduced later bursts but worsened the first 20 seconds. Slicing had no frame-time benefit.

### Race replay

- Pose rate check: 10 Hz windows with interpolation against 20 Hz.
- Labels over cars, flags and weather overlays: later.
