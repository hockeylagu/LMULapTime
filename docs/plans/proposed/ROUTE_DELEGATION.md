# Route delegation (proposal)

Proposed 2026-12-17 after the telemetry review; corrected the same day after an independent review. Nothing here is
built.

## Outcome

Routers only read the request, call one service and write the response. Errors reach the client as JSON with a
status that means something: 404 for "this does not exist", 400 for a bad request, the error's own status where a
domain already sets one, 500 for anything else (logged). Each fact a request needs is loaded once, and
session↔replay driver matching has one rule in one place. Responses stay byte-identical except where a phase lists a
change.

## Today (measured 2026-12-17)

- **Errors.** `replayRoutes.ts` has 6 catch-all blocks that answer 404 whatever failed (lines 124, 204, 237, 257, 278,
  298), so a server fault reads as "not found"; `/replays/cache` catches and answers 500 itself. Elsewhere it varies:
  the peripherals router has its own JSON error handler (`PeripheralError` carries 400, 409 or 502; 500s are not
  logged), the reference router catches three times and the system router twice (503, 500), while the session,
  leaderboard, corner, live and data-plugin routers do not catch: a throw there reaches Express 5's default handler,
  which answers an HTML page, and the client shows "Request to … failed (HTTP 500)". There is no shared error handler.
- **Expected "unavailable" states thrown as plain `Error`** (they must carry a 404 before the catch-alls go):
  `replayTrajectoryService.ts:27` (no linked replay), `:30` (invalid locator); `replayRecordingService.ts:23`, `:70`,
  `:92` (file and cache missing), `:108` (decode failed for good), `raceReplayService.ts:79` (no stored laps).
  A rejected replay throws `ReplayDecodeError` (`decode/replayDecodeError.ts`; the worker client maps worker failures
  to it) on attempts 1–3, then line 108's plain error: today both answer 404 through the catch-alls. Lines 99 and 119
  fire only if LMU overwrites an already linked `.Vcr` during the request; they stay plain errors (500, logged).
  Typed already: `ReplayDriverNotFoundError`, `ReplayLapNotRecordedError`, `ReplayDriverNotRecordedError`
  (`replayServiceTypes.ts`).
- **Client status checks.** Eight places read `ApiError.status`: `useAppData` (502, 504) and 404 in `fetchRoadWater`,
  `CarDetailPage`, `useSessionCornerAnalysis`, `useDrivingHabits`, `useSessionDetailData`, `SetupBuilderPage`,
  `CarSetupsPage`. None depends on the replay router's catch-alls; the 404s come from explicit `res.status(404)`.
- **Telemetry route** (`replayRoutes.ts:141`): checks the session twice, loads replay metadata twice (also in
  `lapDaylightClock`), resolves the layout three times with the same inputs (`composeReplayMetadata`,
  `enrichTrajectoryWithTrackGeometry`, end of `getTrajectory`), loads the DuckDB file links twice (`prefetchLap`,
  `enrichWithTelemetry`) and the session lap row three times. Each read is cheap (cached metadata 1.5 ms): this is about
  ownership, not speed. The route itself adds the steering-force fit (`carModel` from
  `server/corners/cornerAnalysisService.ts`), daylight clock, personal-best flag, live fusion and wheel-slip estimate.
  It loads the session with `readReplaySessionContext(…, driverOrdinal)`: only the requested driver's and the player's
  laps, not the whole field.
- **Live-capture ownership check.** The route's live read callback waits for the replay lap too, so
  `getLiveLapEvidence` re-checks capture ownership and the lap row after both reads (`evidenceService.ts:56`).
- **DuckDB failures.** A failing `.duckdb` file is caught and logged per file (`nativeLap.ts:70`); cache and SQLite
  errors fall to `enrichWithTelemetry`'s catch. Either way the lap degrades to replay data.
- **Two sources for "is the player":** `getTrajectory` uses the replay metadata (decides the DuckDB read); live
  evidence and the personal best use `session_drivers.is_player`.
- **Prefetch handshake:** `PrefetchedNativeLap` carries its lap number and time back only because the read starts in one
  service and is used in another; `enrichWithTelemetry` repeats its caller's guards. No test covers the prefetch.
- **Four copies of driver matching** by trimmed, case-insensitive name: `sessionReplayMetadata` (`replayRoutes.ts:74`),
  `linkedPlayer` in `composeReplayMetadata` (`replayMetadataService.ts:44`) and `resolveRosterVehicles`
  (`shared/domain/vehicleMapping.ts:676`) require a unique name on both sides; `resolveDriverSlot`
  (`replayRecordingService.ts:34`), used by telemetry, checks the replay side only. No session in the database (1,262)
  has a duplicate driver name today. `getFullTrajectory`'s only production caller always passes a slot; its by-name
  path is used only by tests.
- **`maxPoints`** in `ReplayTrajectoryRequest`: the route always passes 0 (full lap or `pointSpacingM`). Two service
  tests depend on it (`replayTrajectoryService.test.ts:97` expects 2 points, `:182` expects 10); nine other calls pass
  it without depending on it (their fixtures have 4 points).
- **Check order on `/telemetry`:** the session lookup (`replayRoutes.ts:143`) runs before the ordinal and
  `pointSpacingM` checks, so a bad locator on a missing session answers 404.
- **Inline work in other handlers:** corner-pass wiring of 7 database lookups (`replayRoutes.ts:214`), road-water binary
  packing (`:263`; the client decoder `decodeRoadWater` and `RoadWaterPair` are in
  `src/components/replay/view3d/scenery/roadWater.ts`; `encodeRoadWater` in `dbRoadWaterStore.ts` is the storage
  encoder), the sequence-map regeneration job with router-level state (`cornerRoutes.ts:85`), live settings
  check/merge/apply (`liveRoutes.ts`, `POST /live/settings`).
- Session, leaderboard, reference, system and data-plugin routers are thin apart from their catches: no other change.
- **Folder room** (limit 20 files per folder): `server/core` 20 (full), `server/core/replay` 19, `server/live` 15,
  `server/corners` 11, `server/sessions` 12, `server/replay` 7, `server/routes` 11, `shared/domain/scenery` 4,
  `shared/domain/sessions` 4.

## Decision before Phase 2

One source for "is the player": `session_drivers.is_player`, set once by the parser (single classification source),
is recommended. It is what live evidence, the personal best, the strategy and tyre wear already read.

## Phases

Each phase lands as several small commits, one per numbered step, and ends with `npm run build`, `npm run lint` and
`npm test` at zero warnings and errors. Phase 1 comes before Phase 2 (Phase 2 relies on the shared handler); Phase 3
can run at any time.

### Phase 1: JSON errors everywhere

1. **Errors carry their status.** No shared error class (`server/core` is full, and `server/routes` must not be
   imported by services): the domain errors set `status`. `ReplayDriverNotFoundError`, `ReplayLapNotRecordedError` and
   `ReplayDecodeError` get `status = 404` (a replay that cannot be decoded is unavailable on every attempt, as today).
   Add one `ReplayUnavailableError` (`status = 404`) in `replayServiceTypes.ts` for the plain not-found throws listed
   above in the replay services, line 108 included; `raceReplayService.ts:79` sets 404 on its own error.
2. **Shared handler** `server/errorHandler.ts`, registered last in `server/index.ts`: if `res.headersSent`, pass the
   error on (the live streams send headers early); an error whose own `status` is 400–599 answers with it (our 404s,
   `PeripheralError`, Express's 400 on a malformed JSON body), anything else 500; the body is JSON `{ error }`; every
   status ≥ 500 is logged with `console.error`.
3. **Remove the local catches** that only map errors: the 6 catch-all blocks and the `/replays/cache` catch in
   `replayRoutes.ts`, the peripherals router's error handler. Keep the 400 parameter checks, the reference and system
   catches that choose their own message or 503, and `lapDaylightClock`'s fallback.
- Tests: a handler test (404 from a domain error, 400 from a malformed body, 502 from `PeripheralError`, 500 JSON from a
  plain `Error` with `console.error` spied, headers already sent). The route tests that create their own `express()`
  app (`replayRoutes`, `peripheralRoutes`) register the shared handler too; their status expectations pass unchanged.
- Behaviour change: server faults answer 500 instead of 404; HTML error pages become JSON; peripheral 5xx are logged.

### Phase 2: replay router

Before starting, on the dev server with no scan running: time the telemetry endpoint with `curl` (a few warm
requests), and store the status and SHA-256 of its body for three laps: a player lap with DuckDB, one with a verified
live capture, and an AI lap. Repeat both at the end of the phase.

1. **One driver matcher.** `matchReplayDrivers(sessionDrivers, replayDrivers)` in `shared/domain/sessions/`: session
   ordinal ↔ replay slot by trimmed, case-insensitive name, unique on both sides (strict, never guess; no current
   session changes). `sessionReplayMetadata`, `composeReplayMetadata` (`linkedPlayer`), `resolveRosterVehicles` and
   `ReplayTrajectoryService` use it. Remove `ReplayRecordingService.resolveDriverSlot` and `getFullTrajectory`'s by-name
   path. Tests: the matcher's unit tests take the `resolveDriverSlot` cases (unique, duplicate on either side, case and
   spaces, a driver missing on one side); the 4 `getFullTrajectory` test calls by name (`replayRecordingService.test.ts`
   lines 81, 85, 109, 124) pass a slot instead, and the empty-name case goes.
2. **Session replay loader.** `server/replay/sessionReplay.ts`: `loadSessionReplay(sources, sessionId, laps)`, where
   `sources` is a narrow type with only what it reads (session database, replays folder, recording service, configured
   player name), never the whole `ServerContext`; `ReplayTrajectoryService` keeps its narrow constructor too. Same `laps`
   scope as `readReplaySessionContext` (`'all'` for `/replay` and the corner passes, the driver ordinal for
   telemetry) → session context, replay name, raw and composed metadata (with `layoutKey`), matched drivers, the
   session's DuckDB links; `null` when the session or its replay is missing. It replaces `sessionReplayMetadata` and
   `replayPassCars` in the router. Test it with an in-memory database (no replay, deleted `.Vcr`, matched drivers, the
   lap scope).
3. **Telemetry lap service.** In `ReplayTrajectoryService`, `loadLapContext(locator)` builds a `LapContext` once from
   `loadSessionReplay`: driver and lap row, slot, `isPlayer` (the decision above), official lap time, layout key, DuckDB
   files. `buildSessionLap(lapContext, { pointSpacingM, allowDuckDb })` replaces `getTrajectory`; `maxPoints` goes (no
   caller needs it). `getSessionLap(locator, options)` is the two together, for the route.
   - **Reads, started together:** the DuckDB lap (`ReplayTelemetryService.readLap`, its rejection caught at once and
     logged, so the lap falls back to replay data and no rejection goes unhandled), the cached replay lap, and the live
     evidence for a player lap with a verified capture. The live read keeps waiting for the replay lap inside
     `getLiveLapEvidence`'s read callback, so its ownership re-check still covers the whole replay read.
   - **Build:** DuckDB fusion, official validation, session lap list, track projection, edge trim, downsample, car
     identity and its steering-force fit when force feedback is not measured (`carModel` moves next to
     `resolveVehicle` in `shared/domain/vehicleMapping.ts`, so `server/replay` does not import `server/corners`). The
     lap's `layoutKey` comes from the context; `enrichTrajectoryWithTrackGeometry` keeps its signature (about 20 test
     call sites) and its own lookup.
   - **Annotate:** daylight clock from the context's metadata, personal-best flag, live fusion, then the wheel-slip
     estimate (measured first; estimates fill the rest; both after downsampling, as today).

   Remove `PrefetchedNativeLap`, `prefetchLap`, the repeated guards and second links load in `enrichWithTelemetry`, and
   the end-of-service layout resolution (two lookups remain, not three). The route becomes parse → `getSessionLap` →
   `encodeTelemetryWire`; parsing first means a bad locator on a missing session answers 400 instead of 404 (no test or
   client depends on it). Tests:
   - `replayTrajectoryService.test.ts` (13 tests) calls `buildSessionLap` with a `LapContext` made from its in-memory
     sessions, `isPlayer` set explicitly; its two `maxPoints` tests (lines 97 and 182) become `pointSpacingM` tests,
     and the other calls drop the field;
   - the route test at `replayRoutes.test.ts:139`, which asserts the session passed to the service, becomes a
     `loadLapContext` test of the lap scope (no lap histories, no `topSpeed`);
   - the live-capture fusion test at `replayRoutes.test.ts:216` stubs `getTrajectory` so the route's fusion runs; it
     moves to the service tests, stubbing `getFullTrajectory`;
   - new service tests: the three reads start before any is awaited, a DuckDB read rejection falls back to replay data,
     the player source, annotate order.
4. **Corner passes service.** Move `sessionCornerPasses` (the 7 lookups wired from the server context) to
   `server/corners/`. Its input is a type declared there with only the fields it reads (replay name, metadata, session
   drivers and laps, matched cars), so `server/corners` does not import `server/replay`; the loaded session replay
   fits it by shape. `/replay/distances` and `/replay/corner-passes` call it.
- Done when the three bodies are unchanged (or differ only where the two player sources disagreed) and the endpoint is
  not slower.

### Phase 3: small moves and close

1. **Road-water codec.** `shared/domain/scenery/roadWaterWire.ts` with `encodeRoadWaterWire` (the packing now inline in
   the route), `decodeRoadWaterWire` and `RoadWaterPair` (moved from the client module; update its importers). Same
   layout, documented next to the replay cache format's road water section. Tests: round trip; the route test's bytes
   unchanged.
2. **Sequence-map regeneration job.** `server/corners/sequenceMapRegeneration.ts` owns `regenerating`, `failed` and the
   queue loop; the router starts it and reports its state. The existing `cornerRoutes` regeneration and failure tests
   pass unchanged.
3. **Live settings.** `server/live/liveSettings.ts`: `readLiveSettingsPatch(body, current)` returns the merged settings
   or the 400 message, next to where settings are saved. The route keeps its three apply lines (`setReserveSeconds`,
   `setVoice`, the capture diagnostics flag): no `LiveService.applySettings`, which would own only part of the
   settings. The existing `liveRoutes` settings tests (each invalid field → 400) pass unchanged.
4. **Close.** Update `docs/CODE_MAP.md` (route → service ownership, the error handler, the matcher), the replay cache
   format for the road-water codec, then delete this plan and its README entry.

## Not in scope

- Any change to what a response contains beyond the player-source decision and the error statuses.
- The rest of the replay router's assembly: the race replay store adapter (`replayRoutes.ts:53`) and `/replay`'s
  driver handling, retirement and race timeline.
- The reference and system routers' own catches, and the other thin routers.
- Performance work: only "not slower" is required (Phase 2).
