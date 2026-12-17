# Code Map: Where Things Live and How They Flow

A fast index: find the right file without searching. `AGENTS.md` holds the rules, the format docs hold the
data contracts, and module header comments hold each module's design rules; this file only says **who owns
what**. Keep it current (section 9).

- Contracts: `shared/types/` (`index.ts` is the only barrel). Own-module contracts, imported directly to avoid
  cycles: `server/telemetry/duckdbTypes.ts`, `server/core/replay/replayStorageTypes.ts`,
  `server/replay/decode/replayTrajectoryTypes.ts`, `src/components/replay/telemetry/telemetryChartTypes.ts`,
  `src/components/replay/map/gpsTrackMapTypes.ts`.
- Circuit navigation: `track=<full display layout name>` on every page (`URLSearchParams`, no JSON identities,
  no venue/course split); layout matching only in `getCircuitSpecification`.

---

## 1. Data Sources and Ingest

| Source | Files on disk | Ingest entry | Stored in (SQLite `server/lmu_cache.db`) |
|---|---|---|---|
| XML results log | `UserData/LOG/Results/*.xml` | `server/core/dbSessionSync.ts` → `LmuParser.parseSessionXml` (`server/sessions/parser.ts`) | `sessions` + `session_recordings`, `session_drivers`, `session_laps`, `session_lap_passes`, `session_events`; dictionaries `drivers`, `vehicles`, `teams` |
| Binary replay | `UserData/Replays/*.Vcr` | `server/core/replay/dbReplaySync.ts` → `server/replay/worker/replayTrajectoryWorker*.ts` → `replayTrajectory.ts` → `replayFacts.ts` | `replay_metadata`, `replay_trajectories`, `replay_facts`, `replay_laps`, `replay_conditions`, `replay_driver_events`, `replay_running_order`, `replay_corner_passes`, `replay_sequence_passes`, `corner_sequence_maps`, `replay_road_water` (`server/replay/roadWaterBuild.ts`) |
| App live capture | `server/live-captures/*.live.duckdb` | `server/live/capture/controller.ts` → recording worker; XML reconciliation | Raw streams in DuckDB; SQLite holds attachments and forecast examples |
| Native 100 Hz telemetry | `UserData/Telemetry/*.duckdb` | `server/telemetry/telemetryCatalog.ts` → `telemetryMatcher.ts` (`enrichDuckDbFileInfo`: metadata, laps, `CarSetup` via `carSetup.ts`) → `duckdbReader.ts` (G axes by the lap's own layout, `duckdbGForces.ts`); a catalogued file with no setup row is read once more | `telemetry_metadata`, `telemetry_lap_cache`; setups in `car_setups`, `car_setup_settings`, `car_setup_gears`, `telemetry_file_setups` (the driver's saved setups, user data, in `saved_setups`, `saved_setup_settings`) |

### SQLite storage
- **DDL**: `server/core/dbSchema.ts`; projections `server/core/sessionSummaries/schema.ts`; replay matching facts
  rebuilt at startup by `refreshReplayMatchingFacts` (`server/core/replay/dbReplayMetadataStore.ts`); cache versions and compression `server/core/dbCache.ts`.
- **Session rows** (`server/core/sessionRows/`): `specs.ts`/`fields.ts` column contracts, `schema.ts` DDL and
  indexes, `writer.ts` (`writeSessionRows`, `updateDerivedColumns`), `reader.ts` (`readSession`), `access.ts`
  (`loadSessions`, `readStoredLinkState`), `targeted.ts` (link/name/telemetry/condition updates),
  `replayContext.ts` (roster, link, official timing). Round-trip fixtures in `test/server/core/sessionRows/`.
  Drivers match on `drivers.normalized_name`, cars on `vehicles.car_model`; trim/lowercase the argument once in
  JS, never `LOWER(TRIM())` per row.
- **Car setups** (`server/core/setups/`): `schema.ts` DDL (one row per setup content; the same-setup key `carSetupKey` is computed on read, never stored;
  file links with the session's `fixed_setup` rule, and a fixed file's free setting keys in `telemetry_file_free_settings`), `store.ts`
  (`storeTelemetryFileSetup`, `readCarSetup`, `readFreeSettingKeys`; `readSetupReadFilenames` leaves out a fixed file with no free-setting rows,
  so the next scan reads it once more), `queries.ts` (session runs against the main run, each run's `freeKeys`, a car's setups by layout from runs
  with laps with the union of their `freeKeys` when every run is fixed and known, one setup view). Kept through lap-cache pruning and "clear
  telemetry cache". Domain: `shared/domain/setups/` (`setupKeys.ts` key table, the per-run set `isPerRunKey` (the load only: fuel, capacity, virtual energy, planned stops and their fuel) and `isNotInGarageKey` (planned stops and stop fuel: not in the game's garage, never a builder row or a difference), `setupDefaults.ts` (`defaultSetupRecord`: a new setup, every garage setting at the definition's default or a track setup's position; `trackStartKind`: the pick, else the game's, else the defaults; `startPositions`), `setupView.ts`, `setupCompare.ts`,
  `setupLocks.ts`: `isLockedSetting` / `isLockedRow`, a setting a fixed session did not leave free); contract `shared/types/cars/carSetup.ts`.
  The game's setup files (`server/setups/`, docs/SVM_FORMAT.md), never stored: `svmReader.ts` (`parseSvm`, the file's car
  `svmCar`, `SetupLines`: a setup as a file states it), `svmNames.ts` (line → telemetry key), `setupFolder.ts` (`listSetupFiles` of `context.settingsDir`, the optional setups folder set in Settings like the other folders and read on each request, cached by
  path, write time and size), `setupMatch.ts` (`readsSameAs`: every recorded setting not per run reads the same; a file line the recording does not carry never counts), `setupFileView.ts` (`buildSetupFileView`: a file or a saved setup as a
  `SetupViewContent`, ranges and captions from the car's driven settings, an unknown range null). The routes pass the
  listing into `queryCarSetups` / `querySessionSetups` (`files`, `fileNames`) and `queryCarSetupFile`
  (`GET /api/cars/:id/setup-files/:folder/:name`, the file found by folder and name, never by path).
  **Saved setups** (the driver's library, user data, never cleared): `saved_setups` (source kind driven, file, saved or defaults;
  `fixed_setup`) + `saved_setup_settings` (key, position, label per line, as a file states it; no range, caption or gear) +
  `saved_setup_free_settings` (a fixed copy's free keys) in `schema.ts`; table access in `savedStore.ts`
  (`readSavedSetups`: `fixed` only with free keys, `savedNameClash`, `insertSavedSetup`, `updateSavedSetup` (identity, lines and rule in
  one transaction), `deleteSavedSetup`); `queries.ts` `saveCarSetup` (POST: source a setup driven in the car (a fixed one's free keys
  kept, fixed), a car's file by exact folder and name, a saved setup `{savedId}` ("Save as new"), or `{defaults:true}` on the circuit's
  layout definition; the identity and the built `settings` / `symmetric` / `fixed` from the builder; `withBuiltValues` refuses a locked key
  of a fixed setup, `lockedError`), `replaceSavedSetup` (PUT: the builder's "Save" over one of the driver's setups, its identity and
  values together, the name checked free on its circuit), `CarSetups.latestCircuit` (`latestCircuit`: the car's
  latest session's circuit, else the driver's: where a new setup starts), `querySavedSetupView`; `CarSetups.saved`, `CarSetupUse.savedNames` /
  `SessionSetupRun.savedNames` by `readsSameAs`. Body checks in `server/routes/savedSetupBody.ts` (`readSavedSetupBody`: the whole
  identity required, the built values optional, nothing else; `readSavedSetupCreate` adds the source); contract `SavedSetupBody` /
  `SavedSetupCreate` in `shared/types/cars/carSetup.ts`.
  **Setup definitions** (the builder's ranges, from the data package's `vehicles/setups.json`, kept by `dataPlugin.setupDefinitions()`):
  `server/setups/carDefinition.ts` (`pickCarDefinitions`: a car takes the definition serving most of its vehicle ids;
  `buildCarDefinition`: settings by telemetry key via `svmNames.ts` `definitionSettingKey`; the game picks upgrade levels
  per track and the builder offers none: `firstLevelOverrides` applies, of each garage type whose levels change a shown
  range or label (axle compound lists included), its level 0 (none where no level 0 is listed: the base rows); a level's
  range replaces first/step/count, its labels replace the base's by position, `=` and `-=` move the default; a type whose
  levels name `circuits` is track-picked: `trackOverrides` applies the level naming the asked layout, base lists otherwise; on a layout, `trackDefaultsOn` gives the definition's `trackDefaults` (the game's and Coach Dave's setup there, else their "Default" entry; positions by key, clamped); then `bopOverrides.ts` (the BoP book in force, `shared/domain/bop/bopBooks.ts`): a Hypercar's axle compounds = the track's dry compounds then Wet, an LMP2's fuel and stop fuel up to its `fuelTankL`; test `bopOverrides.test.ts` against `test/fixtures/setups/v40BopLists.json`), `definitionLabels.ts`
  (each position's label: package text, else derived as the stored labels write it once two stored positions verify, `positionWriter`:
  exactly, else without one trailing bracketed part such as fuel's track-dependent laps, the value alone; else the
  label seen, else "n of count"; only stored labels whose recording had the definition's number of positions), `server/core/setups/definitionQueries.ts` (`queryCarSetupDefinition` for
  `GET /api/cars/:id/setup-definition?layout=<layoutKey>` (layout checked by `getCircuitSpecification`
  in `savedSetupBody.ts`) and every built save, whose POST or PUT carries the `layout` it was built
  on (never stored) and is checked on its own circuit's layout (`queries.ts` `withBuiltValues`; `moveCompoundPicks` moves
  compound picks between layouts' lists by name), `applyBuiltSettings`: built positions onto a start's file lines, a wheel's compound
  as a choice of its axle's list; the builder asks on its track's layout, `builder/builderEntry.ts` `circuitLayout` / `newSetupCircuit`). Builder state: `shared/domain/setups/setupBuilder.ts` (editable keys: more than one position, the load included, not the planned stops or stop fuel, no axle compound; Symmetric linking,
  change and step counts; tyre compounds per wheel from the axle setting's package labels, `compoundChoices`, matched to
  the start by label, `matchCompound`; a definition setting with no key, such as the upshift revs, is not in it; `rebaseBuilder` carries the values onto another
  track's definition); contract
  `shared/types/cars/setupDefinition.ts`.
- **Summaries**: `sessionSummaries/store.ts`, `aggregateStore.ts`, `buildSessionSummaryProjection.ts`;
  `cards.ts` (`readSessionCards`); class finish/grid/gain in `shared/domain/classResult.ts`.
  `server/routes/summaryReadiness.ts` returns 503 while summaries rebuild.
- **Comparison queries**: `sessionSummaries/comparisonQueries.ts` (`queryTelemetryComparableLaps`,
  `markPagePersonalBests`); scopes in `shared/domain/compareLapScope.ts`; replay lap availability from
  `replay_driver_roster` (`server/core/replay/replayLapAvailability.ts`, primary-key lookups only).
- **Benchmarks**: `createBenchmarkLookup` / `calculateBenchmarkPace` (`shared/domain/paceCategory.ts`),
  `createPaceCalculator` (`server/benchmarks/referenceLaptimes.ts`).
- **Shared session helpers**: `shared/domain/timing/` (`timeFormat.ts`, `lapTimes.ts`),
  `shared/domain/sessions/` (`sessionOrder.ts`, `sessionLaps.ts`, `weekendSessions.ts`, `trackDisplayName.ts`),
  `shared/domain/vehicles/steering.ts`.
- **Steering force**: `shared/domain/vehicles/steeringForce.ts` (driver force from the FFB, its two moments, the replay
  estimate `estimateFfbPct`); measured on DuckDB laps by the reader (`server/telemetry/steeringChannels.ts`), estimated
  in the client for replay-only laps of a fitted car (`withEstimatedSteeringForce`, `src/utils/telemetryPostProcessing.ts`).
  Per-car fits in `steering_force_fit` (`server/core/dbSteeringForceFitStore.ts`), attached by the lap telemetry route,
  written by `tools/analysis/fitSteeringForce.ts --write` (fetches paired laps from the running app; rerun after an FFB
  strength change).

### Background work
- `server/core/serverContext.ts` (`ServerContext`) owns scans (`backgroundScan.ts`), live-session holding, and SSE scan status;
  `server/core/ingest/sessionReconciler.ts` (`SessionReconciler`) owns replay link reconciliation, DuckDB telemetry ownership, and benchmark diff impact enrichment.
- Workers: `server/core/ingest/fileIngestWorker*.ts` (XML + replay metadata), replay decode, corner passes,
  race poses. Clients filter with `isWorkerMessage` (`server/core/workerThreads.ts`). Corner passes and
  poses use `runWorkerJob` to finish on reply. Live reads use `runWorkerOnce` to wait for handle release.
  Native lap and live evidence readers own separate `ReadQueue` instances. Only live limits the backlog.
- Main-thread loops yield every 5 ms (`server/core/yieldSlice.ts`). Decode queue and attempts:
  `dbReplayIngestStore.ts`. Telemetry ownership: `server/telemetry/telemetryLinks.ts`, `telemetryMatcher.ts`.
  `telemetrySource.ts` checks recording generations. `dbTelemetryStore.ts` archives replaced recordings.
  Strategy, tyre wear and setup review use `sessionRecordingsOnDisk` to open linked source files in
  recording order. Replay can also use cached laps from missing recordings.
  Replay, sequence maps and setup review share interval selection in `server/telemetry/nativeLap.ts`.
- Client: `src/api/useRequest.ts` (data/error/loading bound to one request), `src/api/useAppData.ts`
  (scan polling, `dataRevision`, quiet retry while the dev server restarts).

---

## 2. Life of a Session (XML → Screen)

```
Results XML ──> LmuParser ──> dbSessionSync ──> Normalized SQLite Rows
                                                       │
                                      GET /api/sessions/:id (ratings + pit stops)
                                                       ▼
                                         SessionDetail (React UI)
```

1. **Parse** (`server/sessions/`): `parser.ts` with `sessionXmlTypes.ts`, `sessionXmlStream.ts`;
   `sessionLapTiming.ts` (`applyLapTiming`: inferred laps, out-laps, pit loss); `shared/domain/raceTraffic.ts`;
   `sessionLapClassification.ts` (`lapConditions.ts`, `lapRepresentativeness.ts`); `resolveVehicle`
   (`shared/domain/vehicleMapping.ts`); `replayMatching.ts`.
2. **Store**: `dbSessionSync.ts` (`DB_PARSER_VERSION`) → `sessionRows/writer.ts` + `aggregateStore.ts`.
   Replay rain reclassifies laps in `server/core/dbSessionConditions.ts`.
3. **Serve**: `server/routes/sessionRoutes.ts` (`rateSessionDetail`, `querySessionContext`, pit stops via
   `sessionPitStops.ts` + `shared/domain/pitStops.ts`).
4. **Client** (`src/components/session-detail/`, `useSessionDetailData.ts`, `SessionDetail.tsx`):
   - `overview/`, `standings/`, `chart/`.
   - `table/`: `SessionLapTableRow.tsx`, `SessionLapDetailsRow.tsx`, `lapDetailSections.ts`, `pitStopText.ts`;
     class ranks via `shared/domain/lapPlaces.ts`.
   - `debrief/` (`SessionDebriefSection.tsx`): `DrivingHabitsCard.tsx` (`useDrivingHabits.ts`,
     `drivingHabits.ts`, `habitText.ts`; corner analysis, section 3; `FocusCornerMap.tsx` draws the focus corners, pinned at
     the advice turn from `LayoutCorners.turns`, on the outline through `centerlineStation` of `replay/map/scene/GpsCornerLayer.tsx`; shared pieces in `debriefParts.tsx`), `DebriefMistakes.tsx` (a race's big mistakes, collapsed), `SessionStrategyCard.tsx` +
     `StrategyPlanVsActual.tsx` (`GET /api/sessions/:id/strategy`, `server/sessions/sessionStrategy.ts`,
     `shared/domain/strategy/sessionStrategy.ts`; read from native DuckDB, never stored),
     `SessionRadioCard.tsx` (`GET /api/sessions/:id/radio`), `SessionSetupBlock.tsx` (the side pane's Setup block where no
     Race strategy block carries "View setup"). The debrief reads `GET /api/sessions/:id/setups` (`fetchSessionSetups`) only with a
     `duckdbFilename`; "View setup" shows once a run has a setup, beside "View full strategy" in a race.
   - `setup/`: `SessionSetupDialog.tsx` (`ViewSetupButton` and its dialog: facts with `runSetupPhrase`, "All settings", "Car setups",
     the main run's sheet trimmed by its `freeKeys`), `SessionSetupRuns.tsx` (each other run's changes, `describeRunChanges` in `setups/setupText.ts`).

---

## 3. Life of a Replay Lap (VCR → Telemetry Studio)

```
Binary .Vcr ──> Worker Decode ──> Facts & Trajectory Blobs (SQLite) ──> Corner passes (worker)
                                                 │
        GET /api/sessions/:id/replay[/poses|/distances|/road-water|/corner-passes], …/drivers/:d/laps/:l/telemetry
                                                 ▼
                                     ReplayInspectorPage (React UI)
```

### Decode and storage
- `server/replay/decode/`: `replayContainer.ts` (header and slice offsets), `replayParser.ts` (metadata and weather),
  `replayTrajectory.ts` (opcodes,
  [VCR format](VCR_FORMAT.md)), `replayPose.ts`, `replayTrajectoryFinalizer.ts`, `replayPitCodes.ts`,
  `replayLapBuilder.ts`, `replayLapPoints.ts`, `garageState.ts`, `replayLapClassification.ts`.
  `isCleanReplayLap` in `shared/domain/lapComparison.ts`.
- Worker: `worker/replayTrajectoryWorkerClient.ts`, `replayDriverSamples.ts` (TEMP staging); commit in
  `server/core/replay/dbReplayDriverStore.ts` (`resolveReplayPrimarySlot`).
- Rows: `dbReplayLapStore.ts` (facts), `dbReplayTrajectoryStore.ts` + `replayTrajectoryCodec.ts` +
  `lapColumnsCodec.ts` ([replay cache format](REPLAY_CACHE_FORMAT.md)), `trajectoryDownsampler.ts`,
  `dbReplayLapRows.ts`. Rows hold served values; rule changes rewrite rows offline.
- Road water: `replaySurface.ts` (surface events, §4.21; `buildRoadWater`) → `dbRoadWaterStore.ts` (`replay_road_water`,
  [format](REPLAY_CACHE_FORMAT.md#road-water)) → `GET /api/sessions/:sessionId/replay/road-water?t=`. Built once a replay's laps
  are stored (`server/replay/roadWaterBuild.ts`, on the file ingest worker; offline `tools/analysis/buildRoadWater.ts` for replays stored before their layout's package); `LMU_CACHE_DB` points the server at another
  database (a copy). Client: `scenery/roadWater.ts` (interpolation) → `useRaceScene` / `useReplayScene` → `realRoad.ts` `setWater` (per vertex, smoothed over the road triangles' neighbours, `refresh` as chunks arrive) and `medianWater` (the track median road decals take) → `materials/wetRoad.ts`.

### Corners (`server/corners/`, `shared/domain/cornerAnalysis/`, `shared/domain/cornerSequences/`)
Design rules are in the module comments (`turnLists.ts`, `cornerPasses.ts`, `sequenceMapService.ts`,
`sequenceMap.ts`, `habitFocus.ts`, `cornerTrends.ts`, `cornerInsight.ts`). Types: `shared/types/corners/`.

| Piece | Owners |
|---|---|
| Turn passes | `onReplayStored` → `refreshReplayCorners` (`sequenceMapService.ts`) → `cornerPassService.ts` → worker `cornerPassWorkerClient.ts` → `cornerPassBuild.ts`, `cornerPasses.ts`; turns placed by `shared/domain/circuitTurns/placeTurns.ts`; rows `server/core/replay/dbCornerPassStore.ts` (`replay_corner_passes` + builds) |
| Turn sequences | `sequenceMapService.ts`, `sequenceLaps.ts`, `shared/domain/cornerSequences/` (`speedTurningPoints.ts`, `sequenceMap.ts`, `sequenceLabel.ts`); rows `dbSequenceMapStore.ts`; work serialized by `queueCornerWork`; client invalidation `sequenceMapsChanged` (`src/api/cornerApi.ts`); Settings `src/components/settings/sequences/` |
| Analysis engine | `analyzeCorners.ts`, `habitRules.ts`, `turnUsual.ts`, `habitFocus.ts`, `paceGoal.ts`, `oneOffMistakes.ts` (a race's big one-offs over every racing lap, causes from the game's incident log); server `cornerAnalysisService.ts` + `server/core/replay/dbCornerAnalysisStore.ts`; pins `server/core/dbHabitFocusStore.ts` (`habit_focus_pins`) |
| Corner trends (track page) | `cornerTrends.ts`, `server/core/replay/dbCornerTrendStore.ts`; UI `src/components/track-detail/corner-trends/` (`CornerTrendsSection.tsx`, `cornerTrendRows.ts`, `CornerHabitLine.tsx`, `cornerHabitText.ts`) |
| Lap view corners | `GET /api/layouts/:key/corners` (`layoutCorners`) → `loadLayoutCorners` → `src/components/replay/inspector/useLapSegments.ts` (`useLapSegmentState`) → `computeLapSegmentComparisons` (`computeLapSegmentComparisonResult`, unrounded `compactSplit`); selection owner `src/components/replay/corners/` (`cornerSelection.ts`, `useCornerSelectionOwner.ts`, `CornerPanelHeader.tsx`, `CornerInsightOverview.tsx`, `CornerInsightSelected.tsx`, `CornerTechniquePanel.tsx`, `RaceCornerReviewPanel.tsx`, `useRaceTechniqueLap.ts`, `raceLapRequest.ts` shared with cockpit); conclusion `src/components/replay/analysis/conclusion/` (`cornerLapDifference.ts`, `cornerConclusion.ts`) |
| Corner card | `src/components/replay/cornerCard/` (`cornerInsight.ts`, `useCornerInsightIndex.ts` (generation-keyed shared cache), `PassContext.tsx`, `CornerStrip.tsx` (shared pass-history deviation chart), `CornerInsightCard.tsx`, `LapCornerCard.tsx`, `RaceCornerCard.tsx`, `cornerCardShown.ts`) |
| Consistency panel | `useCornerConsistency.ts`, `src/utils/cornerConsistency.ts`, `analysis/consistencySegments.ts`, `analysis/ConsistencyPanel.tsx` (lap and race, ranked by `stdDev` in seconds, selected by segment kind and ID) |
| Shared UI | `src/components/common/HabitTags.tsx`, `CostSparkline.tsx` |
| Offline tools | `tools/analysis/buildCornerPasses.ts` (rebuilds, app stopped), `buildRoadWater.ts` (replays without road water, app stopped), `buildSequenceMaps.ts`, `cornerAnalysis.ts`, `habitOutcomeCheck.ts` |

Routes (`server/routes/cornerRoutes.ts`, summary readiness gated): `/api/sessions/:id/corner-analysis`,
`/api/sessions/:id/replay/corner-passes[?segments=sequences&driverOrdinal=]` (`sessionCornerPasses.ts`, `wet: null` for replay laps without matched session flags),
`/api/layouts/:key/corners`, `/api/layouts/:key/corner-trends`, `/api/corner-sequences/maps[/regenerate]`, `/api/habit-focus/pin|unpin`.

### Serving
- `server/telemetry/telemetryFusion.ts` materializes [native columns](TELEMETRY_FORMAT.md#native-lap-cache)
  into the request's own lap. `server/tracks/serverTrackSync.ts` handles projection and sample ownership
  with `lapLineCut.ts`, `trackProjection.ts` and `stationGlitches.ts`.
- `GET /api/sessions/:id/replay` (`replayRoutes.ts`): the session replay both modes read (header, drivers with their session
  laps, steering and result, weather, and the race timeline). Client: `fetchSessionReplay` (one shared request per session;
  the lap view asks fresh), `raceOverview` (the race mode's view of it).
- `GET /api/sessions/:id/drivers/:driverOrdinal/laps/:lapOrdinal/telemetry` (`replayRoutes.ts`, `ReplayTrajectoryService` / `ReplayTelemetryService`): one lap, with the
  player's verified live capture fused in on the server (`getLiveLapEvidence` → `fuseLiveTelemetry`) and replay wheel slip.
- Race replay (`server/traffic/`): `raceReplayService.ts` (`getTimeline` for `/replay`, `/replay/poses?window=N`), `racePoses.ts` +
  `racePosesWorkerClient.ts`, `raceDistances.ts` (`/replay/distances`); `shared/domain/raceReplay/`
  (`raceEvents.ts`, `poseWindow.ts`, `raceCars.ts`). Built on demand, in-memory LRU only.

### Replay Inspector UI (`src/components/replay/`, route `/telemetry`)
- Page and data: `ReplayInspectorPage.tsx`, `telemetryVisit.ts`, `useReplayInspectorData.ts`,
  `replayPlaybackCursor.ts`, `useReplayPersonalBest.ts`, `useReferenceLapSuggestion.ts`.
- Header and layout: `ReplayHeaderShell.tsx`, `ReplayInspectorTitle.tsx`, `inspector/PanelResizeHandle.tsx`,
  `ReplayInspectorSidebar.tsx`.
- Keys: `src/utils/replayShortcuts.ts` (`useReplayKeys`, scopes, pointer vs keyboard focus).
- `map/`: `replayMapUtils.ts` (heatmaps, cull box), `scene/` (segments, surfaces, `markerPlacement.ts`,
  `cornerRibbonClearance.ts`, `startFinishPlacement.ts`, `GpsCornerLayer.tsx`), `display/`
  (`mapLayers.ts`, `useTrackMarkerPlacement.ts`, `liveSectorSplit.ts`), `GpsSceneCarMarkers.tsx`,
  `ghostSync.ts` + `inspector/ghostSyncContext.ts`, `useGpsMapShortcuts.ts`, `telemetry/` fullscreen dock
  (`GpsMapTelemetryDock.tsx`, `GpsMapPlaybackStrip.tsx`, `GpsMapLapTimingPanel.tsx`, `GpsMapCompactTrace.tsx`).
- `telemetry/`: strip charts, `telemetryViewport.ts`, `TelemetryScrubCursor.tsx`, `TelemetryDeltaMarker.tsx`
  (marker A), `presets/`, `telemetryChartPathBuilders.ts`; `telemetryChannels.ts` is each chart channel's value and
  scale (`CHANNEL_VALUES`, `channelShare`, `chartY`), read by the chart paths and the 3D trace curtains alike.
  `channels/ChannelCursor.tsx` shares cursor placement and delta values with the map dock.
  `channels/TelemetryWheelTrace.tsx` draws the wheel traces, legend and values in the same wheel order.
- Track hover rows (speed, delta, pedal, distance): `src/utils/trackHoverRows.ts`, shared by the 2D
  `GpsTrackHoverTooltip.tsx` and the 3D `TraceHover.tsx`.
- Track hover line: the 2D line and the 3D trace curtain set the hovered lap distance (`map/telemetry/trackHover.ts`);
  `telemetry/TelemetryHoverLine.tsx` draws a dim chart line there. One way, and the car never moves.
- `analysis/`: phase cards, consistency, conclusion; handling balance `src/utils/handlingBalance/evidence.ts`.
- `race/` (URL `mode=race`, `t`, `car`): `RaceReplayView.tsx`, `RaceReplayHeader.tsx`, `raceModeContext.ts`,
  `raceClock.ts`, `racePoseCache.ts`, `RaceMapScene.tsx`, `RaceCarMarkers.tsx`, `RaceStandingsTower.tsx` +
  `raceStandings.ts`, `RaceLapTiming.tsx` + `raceLaps.ts`, `RacePlaybackBar.tsx`, `RaceIncidentSelect.tsx`,
  `useRaceReplayControls.ts`, `Race3DView.tsx`, `RaceMinimap.tsx`.

---

## 4. 3D Replay (`src/components/replay/view3d/`)

Package contract (what each value means): [PLUGINS.md](PLUGINS.md#3d-scenery-and-vehicle-bodies-package-schema-12).
Open work, night included: [3D plan](plans/proposed/REPLAY_3D.md).

| Folder / file | Owns |
|---|---|
| `scene/sceneShell.ts`, `sceneShells.ts` | Renderer, stream, ground, sky, exposure, reflection, cameras, draw loop; one shell per layout kept across lap ↔ race (`SceneContent` plugs in); `shownMatrices.ts`, `dayLight.ts`, `timeOfDay.ts`, `pointerSurface.ts`, `useSceneHost.ts`, `Scene3DFrame.tsx`, `loadProgress.ts`, `Replay3DLoading.tsx`; native→render handedness in `scene/replayPose.ts` |
| `scenery/` | `residency.ts`, `sceneryStream.ts`, `chunkLoader.ts` (+ `cachedKtx2Loader.ts`), `streamView.ts`, `sceneryGround.ts` (BVH contact and camera rays; `roadHeightAt` first), `sceneryBatches.ts`, `lampSize.ts`, `realRoad.ts`, `warmup/`: `sceneWarmup.ts`, `geometryWarmup.ts`, `firstDraws.ts` (each new material drawn once a frame, main pass and sun shadow, before a car joins); `textureFocus.ts` (`textureFocusPart`), `materials/`: `configureSurfaceMaterial.ts` (a scenery mesh's composed surface), `surfaceProgram.ts` (a surface's parts on the lit template; `surfaceFamilyPart` and `surfaceValues` for the cars too), `shaderParts.ts` (family GLSL and its uniforms, UV sets as per-material weights), `coreSurface.ts` (car standard materials on the core maps share one program per part set: missing maps on a default texture, switched by uniforms), `sceneryReflection.ts` (`reflectionPart`: the package rule on shared or a car's own uniforms; the wet-path occlusion of the cube light where a surface's `flags.wetEffects` is set), `gltfSurface.ts` (glTF materials without a surface on the plain surface), `billboardCard.ts` (card turn and its shadow material) |
| `batching/batchedParts.ts` | The one `BatchedMesh` toolkit for scenery and cars |
| `cars/` | `carParts.ts` (the part table owns every world matrix in its car: three's updates skip them, `sync` writes them; model measures read local matrices via `frameWithin` / `modelBox`), `carBatching.ts` (batches lit-template materials; batches shared by several cars draw from a camera-near origin, `sharedBatchOrigin`, as float32 world positions made number plates fight the body), `carMotion.ts`, `drawnCar.ts`, `keptCar.ts`, `carTemplates.ts`, `carModels.ts`, `farCars.ts` (far parts composed from the glTF material), `farGlows.ts`, `wheelGeometry.ts`, `wheelAnimation.ts`, `wheelMotion.ts`, `carObject.ts` (ghost: `composedGhost`, environment kept), `ghostFade.ts` |
| `car/` | Materials and per-car effects, all composed on the lit template: `carMaterials.ts` (`createCarMaterial`: one entry, rear-view glass included; surface, paint and standard families), `carStandardSurface.ts` (`carMapPart`, `carStandardPart`), `carPaint.ts` (`carPaint`: the paint part), `wetPaint.ts` (`WET_PAINT`: raindrops on the clear coat, built up and faded by the last 30 s of rain), `paintLayers.ts` (`paintAlbedo`, shared with the far paint), `carContactShadow.ts` (the shade under a car, on its contact plane `createContactPlane`, which `cars/wheelAnimation.ts` lays through the tyres), `underCarBake.ts`, `carReflection.ts` (`carSurfaceProbe`; the probe as a material's own environment, `setOwnEnvironment`), `overheadMap.ts`, `cockpitOcclusion.ts` (`cockpitOcclusionPart`), `carLamps.ts`, `lampStates.ts`, `numberPlateGlow.ts` (`numberPlateGlowPart`), `readoutDraw.ts`, `readoutCanvas.ts` |
| `laps/` | Lap view: `replayScene.ts`, `useReplayScene.ts`, `lapLayer.ts`, `racingLine.ts`, `drivingMarks.ts`, `useCornerFocus.ts`, `CornerFocusBar.tsx`, `Replay3DView.tsx`. Trace curtains (a chart channel stood up over the racing line, in place of the ribbon): `traceCurtain.ts` (geometry, fade, top edges), `curtainLayer.ts` (lap + baseline curtains, cursor line in the trace's colour at the car's place between samples, camera fade), `traceValues.ts` (channel → curtain values on the chart's bounds), the channel is the fullscreen dock's (`map/telemetry/dockChannel.ts`, shared by the 2D and 3D docks) shown while the dock's 3D trace button is on (localStorage `lmu-3d-trace-shown-v1`), Throttle + Brake as one two-edge curtain; `TraceLegend.tsx`, `tracePick.ts` (ray against the strip in 50 m cells, occlusion via `surfaceWithin`; a miss also picks the nearest foot within 16 px past the near fade, `pickStripFoot`, as the sheet stands edge-on, thin or at 0), `traceReadout.ts`, `TraceHover.tsx` (tooltip plus a see-through hover line with a ring round its foot, from `curtainLayer.hover`; click moves the lap cursor). The Line menu's 3D trace group and the split view's chart titles (`telemetry/channels/ChannelTitle.tsx`, while a 3D view is open) pick the channel and stand it; on/off is shared in `dockChannel.ts` (`useTraceShown`); picking a line turns it off. The height is the value, so it never follows the camera smoothly: 3 m from the car cameras and trackside; orbit and overhead step it 3 / 10 / 30 / 100 m by the view at the lap's nearest point, so turning keeps it, with slack going down (`curtainStep` with `CameraRig.lapReachM`), and the legend names the step (`laps/curtainHeight.ts`). A rise attribute stands it up in the shader; `curtainLift` stands the pick's vertices the same way. Edges and cursor lines keep a pixel width (`metresPerPixel`, the scene block's `view_pixel`). Replay route, lap data and 3D scene loading share the viewport anchor in `ReplayViewportLoading.tsx`. Bench: `--trace <channel>` |
| `race/` | Race view: `raceScene.ts`, `raceField.ts` (near/far tiers), `standInCars.ts`, `blobShadows.ts`, `racePosePoints.ts`, `raceBeams.ts`, `carPick.ts`, `RaceCarHover.tsx`, `useRaceScene.ts` |
| `camera/` | `cameraRig.ts` (mouse = OrbitControls' defaults: drag orbits, right-drag pans, wheel zooms; development builds add `window.lmuGameCameraPose({eye, forward, fovDeg})`, a game camera's LMU-world pose, for side-by-side checks against game frames), `cameraModes.tsx` (modes, keys, `shadowCascadeSet`, `exposureType`), `cameraTracking.ts`, `cameraNavigation.ts`, `driverCameras.ts`, `tracksideCameras.ts` (TV spots every 320 m, raised and back from the road on the outside of the lap, the other side only when blocked; the rig zooms with the car and scales LOD by the zoom), `tracksideSight.ts` (keeps the trackside view clear of trees and buildings: one-pixel `PointerSurface.within` sight checks of the scenery alone, cars hidden, from each place, run by `sceneShell` after each frame), `cornerFraming.ts`, `heldKeys.ts` (horizontal WASD at half the distance to the lap per second, 25 m/s at least, the point looked at riding the ground, E/Q for height, Shift ×4; steps run in the rig each frame). OrbitControls handles drag and wheel, and the rig uses its dolly methods for keyboard and toolbar zoom in non-driver views. Replay keys moved for them: marker A is X, the 2D/3D switch R, reset 0 only, 9 the whole circuit from the air (`CameraRig.overview`: 15° down, at 45° to the lap's long axis; also under the camera menu's modes), a drag in trackside hands over to orbit (`Scene3DFrame`), `useHeldCameraKeys.ts` (keyup, blur) |
| `sceneEnvironment.ts`, `atmosphere/` | Sun and weather (`setSun`; each render writes the composed light, `shaders/sceneLight.ts`), `skyDome.ts`, `hosekSky.ts`, `timeOfDay.ts`, `haze.ts`, `clouds.ts`, `sunMeter.ts`, `cloudLayer.ts` (composed on the lit template), venue probe; `irradianceProbes.ts` (the local probes' weights from the camera by the game's rule and the cube blend: the scene's environment is the blend, the scenery reflection the heaviest probe's) |
| `night/` | `skyBodies.ts`, `nightLight.ts`, `nightMoment.ts`, `nightDome.ts`, `trackLightProgram.ts` (package-baked `TRACK_LIGHT_ATTRIBUTE`, car per-vertex lights), `carSpots.ts`, `cockpitLight.ts`, `nightSwitch.ts` |
| `shadows/` | `shadowCascades.ts`, `cascadeShadows.ts`, `cascadeSampling.ts` (`cascadeLookupPart` for unlit composed programs, `cascadeShadowPart` for lit ones), `shadowCasterPass.ts` |
| `shaders/` | Shader composer: our own programs, never three's shader text edited; three's chunks come only by `#include`, unchanged, and parts fill named slots in one fixed order (design and results: [REPLAY_3D.md](plans/proposed/REPLAY_3D.md) Performance). `composer.ts` (parts, `SLOTS` order, `composedMaterial` keyed on the description; `composedParts`, `composedTemplate`, `composedTextures` for `assertHazed`, the car batches and the warm-up, `composedCutOut` and `composedVariant` for the shadow pass, `composedGhost` for a ghost's part values), `unlitTemplate.ts`, `depthTemplate.ts` (three's depth packing; `depthCutOutPart`, a composed caster's own cut-out read where its surface reads it, by `surfaceUv`), `litTemplate.ts` (three's physical model on our light loop: one directional light and the environment, `lights: false`; `setOwnEnvironment` for a car's probe), `sceneBlock.ts` (the two std140 blocks every template declares first, one `UniformsGroup` each: `LmuScene`, the values constant over a frame, written in place with `setScene`; `LmuScenePass`, four floats of the values that differ between a frame's renders, `setPass`/`withPass`; both typed arrays, uploaded at each render; owners write their members: cascades `cascadeSampling.ts`, night lights `trackLightProgram.ts`/`carSpots.ts`/`cockpitLight.ts`, haze `haze.ts`, day share and crown sun `sceneEnvironment.ts`, card turn and shadow eye `billboardCard.ts`, lamp pixel `lampSize.ts`, clock `surfaceAnimation.ts`, reflection terms `sceneryReflection.ts`, paint box `carPaint.ts`), `sceneLight.ts` (writes the sun and environment terms the lit programs share; the environment map stays a uniform), `ambientLookup.ts` (`ambientLookupPart`), `plainSurface.ts` (three's standard material of one colour, roughness, metalness and environment share, all uniforms, under the haze: one program; `isPlainSurface` for the car batches and the ghost). Composed: every scenery surface and glTF scenery material (`scenery/materials/surfaceProgram.ts`, `gltfSurface.ts`) and the cards' shadow (`billboardCard.ts`), every car material (`car/carMaterials.ts`, far parts `cars/farCars.ts`), contact shadow (`carContactShadow.ts`), racing line and driving marks (`racingLine.ts` `exposureDivide`), clouds (`cloudLayer.ts`), plain surfaces (pose marker `carObject.ts`, race stand-ins `standInCars.ts`, rear-view glass); haze as `hazePart` (its terms in the scene block, distance scale a uniform; composed materials leave three's fog off). No program in view3d is patched (no `onBeforeCompile`) |
| `autoExposure.ts`, `bloom.ts` | Main HDR pass with opaque draws grouped by shader composition, GPU metering, white balance, tone curve, bloom, output encode |

Loaders: `src/api/sceneryApi.ts` (layouts, chunks, first-view texture batches, cloud maps and road height grid via
`shared/domain/scenery/textureBundle.ts`, `cloudMaps.ts`, `roadHeight.ts`), `src/api/vehicles/bodyApi.ts`, `bodyStore.ts`.
2D/3D switch: `ReplayMapContainer`; Line menu in `GpsMapModeBar.tsx`.

---

## 5. Features

| Feature | Server | Shared domain | Client |
|---|---|---|---|
| Dashboard | `/api/dashboard` (`sessionSummaries/dashboardQueries.ts`; distance = track length × laps in SQL; `collection` layouts/classes progress) | `paceCategory.ts` | `components/dashboard/` |
| Session wins | `sessionSummaries/winsQueries.ts` (`querySessionWinsForDetail` on `GET /api/sessions/:id` `historyContext.sessionWins`; `querySessionWinsById` on `/api/dashboard` `trends.latestOuting.sessionWins`); `session_driver_condition_summaries` (`longest_clean_run`, `best_ten_lap_avg`) and `session_summary_facts` (`finish_status`), `SESSION_SUMMARY_PROJECTION_VERSION = 8`; excludes guests and respects `isSessionSummaryReady` | `shared/domain/sessionWins/` (`evaluateSessionWins.ts`, `lapStints.ts`); contract `shared/types/sessionWins.ts` | `components/common/wins/` (`WinPanels.tsx`, `SessionHighlights.tsx`, `formatHighlight.ts`), wired into `session-detail/overview/` (`DriverPerformancePanel`, `BestLapBlock`, `DriverTimingMetricsRow`, `SummaryStat`), `session-detail/standings/DriverRaceStandingsRow.tsx`, and `dashboard/` (`DashboardHero`, `DashboardPaceSparkline`, `DrivingOverviewCard`) |
| Session list | `/api/dashboard` (`pageQueries.ts`, `cards.ts`) | | `components/session-list/` |
| Guest sessions | `PUT /api/sessions/:id/guest` (`markGuestSession` in `sessionSummaries/store.ts`: the mark, then the session's summaries rebuilt), `guest` on `GET /api/sessions/:id`, session cards and progression points; `sessionSummaries/guestSessions.ts` (`guest_sessions`, user state never cleared). A guest's session stays in the session lists and opens on its own pages (detail, debrief, setups, replay, telemetry) but counts in nothing of the driver's: `persistSessionProjection` stores it with no player (no player figures in `session_summary_facts`, no condition rows for the player's car), which takes it out of the dashboard, Cars, car pages, rated pace, the leaderboard and rivals; reads of the player's rows that bypass the projection use `notGuest` / `notGuestPlayer`: dashboard session counts, track summaries and position averages, personal bests (`queryPersonalBest`, live too), compare-lap history and gold PB (one session's own laps kept), corner habit history and trends, tyre wear profiles, benchmark impact; `learningProjectionInputs` gives a guest's capture no inputs (its learning goes stale). Pit lane losses keep it (the limiter sets them). | | `session-detail/overview/GuestSessionToggle.tsx` (Guest button in the session header); `GuestMark` (`common/PaceBadge.tsx`, `guest` prop) beside the pace tag in session lists, the session's best lap and compare laps; `ImprovementChart` skips guest points |
| Tracks | `/api/tracks`, `/api/tracks/:trackName` (`trackQueries.ts`) | `circuitSpecs.ts`, `circuitDefinitions.ts` | `components/track-summaries/`, `track-detail/` |
| Cars | `/api/cars` (`sessionSummaries/carQueries.ts`: every `VEHICLE_MODELS` car with the player's totals by class, its own pace level and the records it holds; the laps split over all classes; per class the benchmark pace level by driving day and by rated session, and the circuits it counts, from `ratedSessionsCte`) | `vehicleMapping.ts`, `paceCategory.ts`; contract `shared/types/cars/` | `components/cars/` (`CarsPage`: pace chart, `CarsClassSplit` and `CarsCircuitStrengths` on the shared rows of `carsPanelRows.ts`, cards (`CarCard`: the car's outline in the picture slot) or the one-table `CarsTable`; chart rows in `carsPaceSeries.ts`, by date or by session evenly spaced) |
| Car page | `/car/:id` (id `carModelId`: class + model slug); `/api/cars/:id` (`sessionSummaries/carDetailQueries.ts`: the list's own `CarSummary` via `queryCarsOverview`, the car's pace by `queryClassPace` scoped to the car, per layout its best lap and the class best from `layoutRecordsSql`, latest twelve sessions, the package catalog's facts every record of the car agrees on; 404 for an unknown id); setups: `/api/cars/:id/setups` (each car setup per layout), `/api/sessions/:id/setups` (runs with laps, the main run's setup, what each other run changed from it), `/api/setups/:id` (one setup view), all `server/core/setups/queries.ts` | `vehicleMapping.ts` (`carModelId`), `setups/`; contracts `shared/types/cars/carDetail.ts`, `carSetup.ts` | `components/car-detail/` (`CarDetailPage`, `CarDetailHeader` with the car's outline, `CarLatestSessions`, `CarCircuitsTable` sorted by `carCircuitSort.ts`, `CarSetupsCard` on its own request, two ticks open the comparison; chart is the list's `CarsPaceChart` with one series); a listed car's name links here from other pages through `components/vehicle/` (`carHref.ts`, `CarPageLink.tsx`, `CarIdentity linked`); tests `test/components/car-detail/`, `test/server/core/sessionSummaries/carDetailQueries.test.ts` |
| Car setups | `/api/cars/:id/setups`, `/api/setups/:id`, `/api/cars/:id/setup-files/:folder/:name` (see Car page); saved setups `POST /api/cars/:id/saved-setups` (the builder's "Save" of a new or based-on setup, and "Save as new"), `GET`/`PUT`/`DELETE /api/cars/:id/saved-setups/:savedId` (`PUT`: the builder's "Save", identity and values together); `GET /api/cars/:id/setup-definition?layout=<layoutKey>` (404 without one, 400 for an unknown layout) (Setups row of SQLite storage) | `setups/setupCompare.ts` (`compareSetups`: what differs, by label; a one-position setting is a readout and never differs), `setupView.ts` (names: `VM_FUEL_LEVEL` is the fuel ratio with virtual energy), `settingExplanations.ts` (`settingExplanation`: fixed wording per setting id, what it is, the two physical directions, works with; only SETUP_EFFECTS §10 True claims) | `components/setups/`: `CarSetupsPage` (`/car/:carId/setups?a=&b=`, a slot a setup id, `file:<folder>/<name>` or `saved:<id>`, preloaded by `routePages.ts` as `car/setups`), `SetupSheet` (groups in panes, `splitPanes`; rows from `setupSheetRows.ts`: front/rear or four wheels, range text and meter `SetupMeter` (none for an unknown range), difference marks; one setup's panes in `SetupSheet`, a pair's in `SetupPairPane` (A's value, arrow, B's value per position, `rowPairs` / `pairSteps` / `pairLabels` in `setupSheetRows.ts`; a driven setup's side of a row only the file or saved setup beside it has reads "not recorded", never a difference); no gear top speeds on any setup page for now (the API's `gears` kept); `perRunApart` on the car's page: per-run rows (the load) never a difference, styled like any row, no explaining line; `freeKeys` per setup: a row a fixed session locked (`setupLocks.ts`) hides with the ones not adjustable until "All settings", and a pair whose hidden rows differ says so, `hiddenDifferencesText`; of a pair, "All settings" adds only the hidden rows that read differently (`samePair`), the rest counted, `hiddenSameText`; the compound row is one `CompoundSquare` per setup from `common/tyres/CompoundDot.tsx`: four of the lap table's own `CompoundDot`), `SetupSheetSwitches` (`SetupSwitch` in a `SetupSwitchWell`, the filter control's shape, shared with the builder's `BuilderSwitches`; "Differences only" with its count, `differenceCount`), `SetupSheetCard` (the sheet's card: switches, Swap on a pair (B becomes A; the sheet's legend says A → B and the click colours), Edit (the builder) on any one setup, Delete (`settings/controls/InlineConfirm`) on a saved setup, a fixed saved setup trimmed by its `freeKeys`, its note; nothing saves here), `SetupColumnHead` (`SetupSource`: a driven setup, its facts led by its names, a setup file, "Setup file · folder · saved", or a saved setup, "Saved setup · circuit · session · conditions · Fixed or Open · saved"; a comparison's heads side by side over the sheet, each led by its `SetupTag` "A" or "B"), `SettingName` (a setting's name in the sheet, the pair pane and the builder: a 400 ms hover, focus or a click opens its explanation panel, `role="tooltip"`, anchored with `useAnchoredPanel`; the row's note (not adjustable, locked, not in the garage) its last line; a setting without one keeps the note as its hover), `SetupNames` (the saved setups, then the game's setup files, a driven setup reads the same as; shared by the car card, the setup head and the session's setup facts), `setupText.ts` (slots `SetupSlot`, hrefs incl. `setupEditHref` / `newSetupHref`, tag words, fixed-setup hint, `savedRuleHint`, run changes), `setupSlotViews.ts` (a slot's view loader, its source and `saveSourceOf`, shared with the builder), `NewSetupButton` (a link to the new setup, or disabled with the reason for a car without a definition); the builder `setups/builder/` (`/car/:carId/setups/edit?setup=<slot>` and `/car/:carId/setups/new`, preloaded as `car/setups/edit` and `car/setups/new`, reached by "Edit" on any one setup or "New setup", a car with a definition): `SetupBuilderPage` (loads the slot's setup or none (the defaults, `defaultSetupRecord`), its `BuilderEntry` and opening identity, the definition on the track's layout), `builderEntry.ts` (`SetupIdentity`, `BuilderEntry`, `entryIdentity`: a saved setup's own, a driven setup's circuit and tags named "Spa, 30 Nov", a file's name on the new-setup circuit; `basedOnText`, `entryFreeKeys` / `entryFixed`, `sameIdentity`, the circuit list `circuitChoices`, `newSetupCircuit`), `BuilderIdentity` (the heading's identity row: Name, Track (the only track control), Session, Conditions, Start from for a new setup (`builderStart.ts`: `startView`, the disabled reason, the fallback line, the heading's based-on text), Rule for a setup with free keys; the note line), `BuilderSwitches` (Symmetric, Changes only, All settings), `SetupBuilderCard` (a track change refetches the definition and rebases, a new setup's untouched values onto its start there; a new setup saves every value off the car's defaults (`builderStart.ts` `newSetupSettings`, the start's compounds included), a fixed setup's locked rows readouts, Save: PUT over a saved setup or POST from `BuilderEntry.from`, Save as new: POST; leave guard `useLeaveGuard.ts`: in-app links and reload only, not the browser Back button, which `BrowserRouter` cannot hold), `BuilderPane` and `BuilderStepper` (one spin button per value, < and > after it), `ResetCount` (a changed row's count as its reset), `BuilderCompound` (the compound row: the 2x2 tyre square, each tyre a Select with the `indicator` trigger where its axle has a list, `setBuilderCompound`), `BuilderFooter` (Reset then Undo reset until the next change, Save as new, Save ("Save changes" over a saved setup), the disabled reason, the server's refusal), rows from `builderSheet.ts` (a row the start lacks named by the definition's game `caption`; `unlabeled` cells ("7 of 12", no text known) grey with a caveat line; each group's `hidden` rows named in its heading); a save lands on the setups page with `SavedNotice.tsx` (history state: "Saved" / "Changes saved" and Undo: a new setup deleted, an overwrite written back with `builderRevertSettings`); requests in `src/api/savedSetupApi.ts` (`postJson`, `putJson`, `deleteRequest` in `apiClient.ts`); tests `test/components/setups/`; the car page's card is `car-detail/CarSetupsCard.tsx`: one list with a filter, All / Mine / Driven / Game files with counts (`CarSetupsFilterPills`), the table `CarSetupsList.tsx` with a row per kind (`CarSetupRows.tsx`: `SavedSetupRow`, `DrivenSetupRow`, `SetupFileRow`; shared cells in `setupRowParts.tsx`), the model in `carSetupList.ts` (`carSetupEntries`: latest first by each kind's date, driven setups numbered per circuit name; counts, `drivenRuns`, the empty texts); Edit on a driven setup or a file is `CopyEditLink.tsx` (the builder on a copy); two Compare ticks over every row (`SetupCompareTick.tsx`) |
| Setup review (offline, read only) | `tools/analysis/reviewSetupDrive.ts <session> [--wet]`: a drive's setup against the track's game and Coach Dave setups (`setupReview/trackSetupDiff.ts`, by place in the range), and over its clean laps the balance estimate by corner phase and speed band (the app's `computeUnderOversteer`, yaw from the native lateral g; `setupReview/measures.ts`), tread temperatures inner/middle/outer (`setupReview/nativeLaps.ts`), hot pressures, wear, brake and ride-height peaks, lockups and wheelspin (`setupReview/liveSlip.ts`, live recording), top speed against the class | | `.claude/skills/setup-review/` ([log](evidence/SETUP_REVIEW_LOG.md)); tests `test/tools/analysis/setupReview/` |
| Leaderboard & rivals | `leaderboardRoutes.ts`, `dbRivalStore.ts` | `leaderboard.ts`, `rivals.ts`, `sessions/sessionRivals.ts` | `src/api/leaderboardApi.ts`, `components/leaderboard/` |
| Lap comparison | `/api/laps` (`comparisonQueries.ts`, `comparisonLapRows.ts`) | `lapComparison.ts`, `compareLapScope.ts` | `components/leaderboard/`, `useCompareLapsData.ts`, `src/utils/telemetryCompareLink.ts` |
| Rival debrief | | `rankDebriefCorners` (`src/utils/sessionDebrief.ts`) | `components/leaderboard/debrief/loadLapDebrief.ts` |
| Benchmarks | `referenceRoutes.ts`, `server/benchmarks/`, `dbReferenceLaptimeStore.ts` | `paceCategory.ts` | `src/api/referenceApi.ts`, `common/BenchmarkLadder.tsx` |
| Settings & scans | `systemRoutes.ts` (`/settings/folders`: results, replays, telemetry and the optional setups folder, `/scan`, `/sessions/clear`), `/replays/cache` | `folderPath.ts` | `components/settings/` |
| Track geometry, logos & car outlines | `dataPluginRoutes.ts` (`/api/data-plugin/...`; `/vehicles/outlines`: one outline SVG per listed car by car id, the body serving most of its ids, `server/plugins/carOutlines.ts`), `server/tracks/trackGeometryStore.ts` (package only, `PackagedTrackGeometry`) | `trackGeometry.ts` (`hasCompatibleTrackStations`), `resolveCarManufacturer`, `resolveVehicle` | `src/api/vehicles/vehicleLogosApi.ts`, `CarLogo.tsx`, `CarIdentity.tsx`; `vehicleOutlinesApi.ts` (checks each SVG with the contract's `isOutlineSvg`, keeps path data only), `useCarOutline.ts`, `CarOutline.tsx` (drawn as React elements) |

### Cross-cutting
- Routing and code splitting: `src/App.tsx`, `src/routePages.ts` (custom preload, idle prefetch in production).
- Dropdowns: `src/components/common/dropdown/Select.tsx` is the only single-choice control.
- Panels: `src/components/common/layout/SectionCard.tsx` is every section panel and compact tile (dashboard, Cars top row); `MessageCard.tsx` is a page's empty, not-found or failed-load card.
- Data tables: `src/components/common/table/` is every data table's grammar: `tableStyles.ts` (table, head, header cell, body, sticky scroll-box header), `SortHeaderCell.tsx` (every column header, sortable or not; `TableSort` + `nextTableSort` with a per-column first direction) and `TablePagination.tsx` (every paged list: sessions, compare lap picker, cached replays).
- Segmented controls: `src/components/common/controls/` is every filter row and choice control: `segmentStyles.ts` (the well, filter chip and view segment classes, `SEGMENT_RESTING`/`SEGMENT_NARROWED`), `SegmentedControl.tsx` (view switches), `ToggleChip.tsx` (on/off chips; the session lists' pair is `session-list/SessionFilterToggles.tsx`) and `SearchField.tsx` (every free-text filter).
- Dialogs: `src/components/common/modal/Modal.tsx` (`Modal`, `MODAL_PANEL`) is every dialog, over `useModalFocus.ts`; its close control is `IconButton`.
- Icon buttons and links: `common/controls/IconButton.tsx` (every icon-only close, dismiss or remove), `TEXT_LINK` and `NAME_LINK` in `common/buttonStyles.ts`.
- Errors: `src/components/common/LoadError.tsx` is every part's "could not load" notice (`tone` failed or stale).
- Loading: a part's API request goes through `src/api/useRequest.ts`; a settings form reads with it and lets what a save answered win. Hand-rolled loading is left only where the answer is not simply shown: polls on a timer (peripherals), an answer merged into the driver's edits (setup builder track switch), a session load that feeds the inspector's lap and driver picks (`useReplayInspectorData`), a lap shown before its extras (`useRaceCockpitLap`), searches over the race pose cache, and the 3D scene's asset streams.
- Formats: `src/utils/format/`: `signedFormat.ts` (`formatSigned`, `signedTone`, `SIGNED_TONE_TEXT`), `countFormat.ts` (`formatNumber`, `plural`, `pluralize`, `formatBytes`), `dateFormat.ts` (`formatDay`, `formatDayMonth`, `formatClock`, `formatDateTime`). A count's word, a date or a difference is never built inline.
- Numbers in `shared/`: `shared/domain/numbers.ts` (`median`, `roundTo`).
- Class colours: `src/components/common/carClassTone.ts` (badge, race map and tower, Cars page). Labels: `common/labelStyles.ts` (`READOUT_LABEL`, `FIELD_LABEL`).
- Car and lap API: `src/api/vehicles/carsApi.ts` (`fetchCarsOverview`, `fetchCarDetail`, `fetchCarSetups`), `src/api/lapsApi.ts` (`fetchComparableLaps`, `ComparableLapsPage`).
- Remembered view choices: `src/utils/storedSetting.ts` (`storedSetting`, `useStoredSetting`) for a choice shared by every view (corner card, dock channel, 3D trace, Consistency corners, 3D time of day); `replay/map/useStoredToggle.ts` for one component's switch.
- Map controls: `mapControlClass` in `replay/map/MapControlsOverlay.tsx` is every 28px button over the 2D and 3D maps; their menus close through `useOutsidePress`.
- Focus: `FOCUS_RING` and `ROW_FOCUS_RING` in `src/components/common/buttonStyles.ts`, imported, never typed out.
- Session cards draw bundled `/track-outlines/<layoutKey>.svg`, never metric geometry.
- Baseline identity = session id + driver ordinal + lap ordinal.

### Data packages (`server/plugins/`)
`dataPlugin.ts` (manifest, catalogs, lazy track files from `LMU_PLUGIN_ROOT`), `scenePackage.ts`,
`bodyPackage.ts`, `carOutlines.ts` (`pickCarOutlines`: each listed car's outline). `shared/packageContract/` is generated by the pipeline (`sync-contract`): never edit, not
linted. Contract: [PLUGINS.md](PLUGINS.md#contract).

### Live Race Dashboard
- Client: `src/api/liveStream.ts` (SSE), `LiveTimingStore` (5 Hz), views `LiveRaceView`, `LivePracticeView`,
  `LiveRacePlan.tsx` (`raceColumns.ts`, `raceAction.ts`), `LiveRaceStrategy.tsx`, `LiveGarageChecklist.tsx`,
  `LiveDamageRow.tsx`, `LiveSessionReview.tsx`, `liveScreens.ts`, `LivePedalTrace`.
- Demo: `demo/LiveDemoPage.tsx` (`/live?demo=1`, `demoScenarios.ts`, `demoGarage.ts`, `demoDeployment.ts`)
  runs the real page on sample data. Anonymization: `src/api/anonymizeData.ts` (URL flags only).
- Server (`server/live/`): `rf2Layout.ts`, `rf2Decode.ts`, `sharedMemory.ts`, `liveReader.ts`, `gameProcess.ts`,
  `livePitPoller.ts` + `lmuHttp.ts` ([REST reference](LMU_REST_API.md)), `lmuNavigation.ts`,
  `liveIdentityResolver.ts`; recorder tool `tools/telemetryRecorder.ts`.
- Strategy engines (`shared/domain/live/`, `shared/domain/strategy/`): `liveLapTiming.ts`, `liveLapsLeft.ts`,
  `liveResourcePlan.ts`, `livePitTime.ts`, `raceStrategy.ts`, `strategyHistory.ts` (+ `readStrategyHistory`;
  `strategyHistoryRaces.ts` picks the same car's races when two measured, else the class's, and scales VE per lap
  to today's BoP),
  `liveCarCondition.ts`, `liveWeather.ts`, `liveInsights.ts`, `liveTyreCrossover.ts`, `livePitLane.ts`
  (+ `dbPitLaneStore.ts`), `liveAudit.ts`; race plan saved by `server/core/live/dbRacePlanStore.ts`.
- Balance of Performance: `shared/domain/bop/bopBooks.ts` (`bopBookAt`, `bopTrack`, `bopCarRows`,
  `bopStintEnergyMJ`) over LMU's public books in `shared/domain/bop/books/<version>.json`, read from the PDF by
  `node tools/release/readBopBook.mjs <book.pdf> <version>`.
- Deployment advice: `shared/domain/live/energy/` (`deploymentGuidance.ts`, `deploymentTracker.ts`),
  `src/components/live/race/deploymentReadout.ts`.
- Tyre wear: `server/sessions/sessionTyreWear.ts`, `shared/domain/strategy/tyreWear.ts`; wheel slip
  `shared/domain/live/wheelSlip.ts` (event detection and membership), `replayWheelSlip.ts` and `liveTelemetryFusion.ts`.

### Radio calls ([plan](plans/proposed/LIVE_VOICE_CALLS.md))
| Step | Owners |
|---|---|
| Propose | `shared/domain/live/radio/liveCalls.ts`, `racePlanMode.ts`; field calls `shared/domain/live/radio/field/` (`fieldCalls.ts`, `fieldTrack.ts`, `spokenCar.ts`, `greenFlagCall.ts` for the class starts, `leaderLastLapCall.ts` for the leader's last lap), `server/live/radio/layoutTurns.ts`, `layoutPitLane.ts`, `decodeField` (`shared/types/liveField.ts`) |
| Schedule and log | `server/live/radio/radioScheduler.ts`, `server/core/live/dbRadioLogStore.ts` (`live_radio_calls`); SSE `call`, `POST /api/live/calls/:id/outcome`, `/calls/ready` |
| Speak | `src/components/live/display/radioPlayer.ts`, `LiveRadio.tsx`; `src/components/live/voice/` (`clipVoice.ts`, `callPieces.ts`, `browserVoice.ts`, `audioOutput.ts`); `settings/RadioOutputSetting.tsx` |
| Clips | `shared/domain/live/radio/radioSentences.ts`, `tools/dev/prepareVoiceClips.ts` → uncommitted `public/voice/george/` |
| Demo | `demo/LiveStrategySpeech.tsx`, `useStrategyRadio.ts`, `DemoRadioSampler.tsx`, `demoRadio.ts` |

### Live capture and forecast records ([format](LIVE_CAPTURE_FORMAT.md), [open checks](plans/README.md#live-dashboard))
| Owner | Responsibility |
|---|---|
| `server/live/capture/controller.ts`, `recordingWorker.ts`, `recordingStore.ts` | Player capture, worker-owned DuckDB writes, recovery |
| `capture/decode.ts`, `channels.ts`, `terrain.ts`, `readRecording.ts` | Channel catalog, terrain dictionary, version normalisation on read |
| `capture/diagnostics.ts`, `liveReaderWorker.ts` | Session diagnostics |
| `server/core/live/dbLiveCaptureStore.ts`, `capture/reconcile.ts` | Attachment index and XML ownership |
| `capture/evidenceService.ts`, `evidenceReader.ts`; `shared/domain/live/liveTelemetryFusion.ts` (fused into `/telemetry` on the server) | Read-only lap evidence and its use |
| `shared/domain/learning/` (`capture.ts`, `examples.ts`) | Frozen fuel/VE forecasts at lap start and their lap's measured use, for the race reviews (no correction is fitted) |
| `server/live/learning/` (`service.ts`, `reader.ts`, `inputs.ts`) | Off-track projection of the forecast events into compact examples |
| `server/core/live/dbLiveLearningStore.ts` | Forecast examples (`live_learning_examples`, `live_learning_sources`) |
| `tools/analysis/listLearningErrors.ts`, `evaluateTyreWear.ts`, `listWheelSlipEvents.ts`, `.claude/skills/race-review/` | Post-race review ([log](evidence/RACE_REVIEW_LOG.md)) |

Vite and the dev watcher ignore `server/live-captures/` (active recordings are locked on Windows).
Allocation check: `tools/benchmarks/livePerformance/allocations.mjs`.

### Peripherals ([setup](PLUGINS.md#peripheral-plugins-separate-from-data-packages), [acceptance](plans/README.md#peripheral-acceptance))
`server/peripherals/` (`peripheralHost.ts`, `pluginRegistry.ts` + `REGISTERED_PERIPHERALS`,
`sessionLoadDetector.ts`, `presetSwitchRunner.ts`), `server/core/peripherals/peripheralStore.ts`,
`server/routes/peripherals/peripheralRoutes.ts`, `shared/types/peripherals/`, `shared/domain/peripherals/`,
`src/api/peripheralsApi.ts`, `src/components/settings/peripherals/`; `PeripheralStatusChip.tsx` only in
`LiveConnectedPage` (`LivePage.tsx`). The package lives in `../SimagicWheelDeamon`.

### Windows desktop (`server/desktop/`)
`systemTray.ts` runs `bin/systemTray-win32-x64.exe` (`systemTray.c`, `monitorBrowser.c`, `npm run build:tray`;
`LMU_TRAY=0` disables). Browser monitor setting: `browserSettings.ts`, `/api/desktop/browser`,
`BrowserMonitorSetting.tsx`; auto-open consumed once by `useAppEvents`. Tray Exit → graceful shutdown;
`tools/dev/runServer.mjs` owns the dev watcher and exit signal.

---

## 6. Cache Versions: What to Bump

| Constant | File | Bump when | Effect |
|---|---|---|---|
| `DB_PARSER_VERSION` | `server/core/dbSessionSync.ts` | XML parser or lap classification rules change | Every session reparsed from XML |
| `SESSION_SUMMARY_PROJECTION_VERSION` | `shared/types/sessionSummaries.ts` | Summary facts or derived column rules change | Rebuild from stored rows |
| `REPLAY_MATCHING_PROJECTION_VERSION` | `server/core/replay/dbReplayMatchingStore.ts` | Replay matching criteria change | Rebuild from retained metadata |
| `REPLAY_CACHE_VERSION` | `server/core/dbCache.ts` | Replay decoding or blob format changes | Offline migration: re-decode on-disk replays, rewrite rows of deleted ones |
| `DUCKDB_TELEMETRY_CACHE_VERSION` | `server/core/dbCache.ts` | [Native lap cache](TELEMETRY_FORMAT.md#native-lap-cache) | v15 only. The cache returns shared LMTB columns, materialized at fusion. |
| `CORNER_PASS_VERSION` | `server/corners/cornerPasses.ts` | Pass rules or rows change | Offline `tools/analysis/buildCornerPasses.ts`, app stopped |
| `SEQUENCE_MAP_VERSION` | `shared/domain/cornerSequences/sequenceMap.ts` | Sequence map rules change | Maps then sequence passes rebuilt offline (same tool) |
| `TELEMETRY_LINK_RULE` | `server/telemetry/telemetryLinks.ts` | DuckDB linking changes | Re-evaluate rebuildable links, preserve archived evidence and ownership |
| `LIVE_MODEL_VERSION` | `shared/domain/live/liveAudit.ts` | Live plan behaviour changes | New audit cohort |
| `LIVE_BASELINE_MODEL_VERSION` | `shared/domain/live/liveAudit.ts` | Fuel/VE forecast formula changes | Stored forecasts keep their version |
| `LIVE_CAPTURE_NORMALIZATION_VERSION` | `shared/types/liveCapture.ts` | Recorded channels or units change | New recordings only; versions 3 and newer stay readable |

---

## 7. Recipes

- **XML lap/driver fact**: `sessionXmlTypes.ts` → `parser.ts` → `LapData`/`DriverData` (`shared/types/session.ts`)
  → bump `DB_PARSER_VERSION` → test in `test/server/sessions/`.
- **Fact from a linked replay**: read via `dbReplayLapStore.ts` → pure logic in `shared/domain/` → attach in
  `sessionRoutes.ts`.
- **Expanded lap row line**: `table/lapDetailSections.ts` (+ `lapPlaces.ts`) → test
  `test/components/session-detail/lapDetailSections.test.ts`.
- **Session/driver/lap column**: `sessionRows/specs.ts` → `writer.ts`/`reader.ts` + round-trip tests; if derived,
  `shared/domain/sessionSummaries/` + bump `SESSION_SUMMARY_PROJECTION_VERSION` (+ `cards.ts`).
- **API endpoint**: `server/routes/<domain>Routes.ts` (mount in `server/index.ts`) → supertest in
  `test/server/routes/` → fetcher in `src/api/`.
- **SQLite table**: DDL in `dbSchema.ts` → `server/core/db<Name>Store.ts` taking `Database`.
- **Circuit layout**: `shared/domain/circuitDefinitions.ts` (incl. its `shortName`, the name every page shows; only the circuit's own page shows the full name: rule in `DESIGN.md`, Circuit names) + basic SVG in `public/track-outlines/`.
- **Vehicle**: `VEHICLE_MODELS` row in `shared/domain/vehicleMapping.ts`, then
  `node tools/release/updateVehicleKeys.mjs <getAllVehicles.json> <.veh folder>`; dimensions in
  `vehicleDimensions.ts`.
- **Session list filter**: `DashboardFilterBar.tsx` + `TrackSessionsToolbar.tsx`; reset in `resetFilters`
  (`Dashboard.tsx`) and `resetSessionFilters` (`useTrackDetailState.ts`).
- **Navigation link**: `Link` with a concrete `to`; custom clicks via `src/utils/linkClick.ts`.
- **Dynamics channel**: ISO 8855 (positive left), converted once at ingest (`replayTrajectory.ts`,
  `duckdbReader.ts`); handling calibration `shared/domain/vehicles/handling.ts` → `computeUnderOversteer`.
- **Colours**: `lmu-*` roles (`src/index.css` `@theme`); chart colours `src/utils/themeColors.ts`.

Tests: commands in `AGENTS.md`; fixtures `test/fixtures/{results,replays,telemetry}`, synthetic VCR
`test/utils/mockVcr.ts`. Other docs: [docs index](README.md).

---

## 8. Smells That Need Attention

### UI
- **Standings sorting vs class position**: standings emphasize class position while sorting and gains use
  overall results (`SessionRaceStandings.tsx`, `SessionRaceStandingsRow.tsx`).
- **Keyboard navigation**: focus containment and Escape restoration for session detail dialogs and the
  fullscreen replay map (`SessionRulesModal.tsx`, `useMapFullscreenFocus.ts`, `ReplayShortcutHelp.tsx`).
- **Focus speed cue**: a focus row's speed target (`speedTarget`, `debrief/drivingHabits.ts`) reads "→ min 89 km/h
  (you 91)" even where the driver is already quicker, under a "Brake later" headline.
- **Goal sentence not shown**: `DebriefGoal.line` (`debrief/drivingHabits.ts`) is built and tested, but the
  card draws the goal from `level`, `next` and `title`.
- **Corner comparison apex sampling**: `computeLapSegmentComparisons` reads the baseline's minimum speed at the
  primary lap's slowest point (`segmentComparisons.ts`); `baselineMinDistM` already finds the baseline's own.
- **Race pick sizes**: `race/raceScene.ts` pick projects with the canvas client size while
  `RaceCarHover.tsx` measures the pointer against the host rect.

### File size watchlist (counted 2026-11-15)
- Near 1,000 lines: `tools/telemetryRecorder.ts` (968), `server/telemetry/duckdbReader.ts` (871),
  `shared/domain/circuitDefinitions.ts` (774), `server/live/capture/recordingStore.ts` (759); tests
  `serverContext.test.ts` (907), `db.test.ts` (819), `liveService.test.ts` (800).
- Directories over 20 files (not linted): `test/utils/` (21). At 20: `src/components/settings/`,
  `view3d/scenery/materials/`, `shared/types/`, `shared/domain/live/`, `src/utils/`, `replay/telemetry/`.
- Components near 300 lines: `ReplayInspectorModalBody.tsx` (299), `ReplayInspectorContent.tsx` (289),
  `ReplayInspectorSidebar.tsx` (283), `TelemetryPresetModal.tsx` (273), `GpsSceneMarkers.tsx` (272).

### Settled, not smells (do not re-flag)
- **Corner sequences (2026-11-19)**: no guard for an empty fresh map in a recheck; a pass-worker run with no
  map to read; offline `buildCornerPasses.ts` needing a second run on a new database; race replay `act(...)`
  warnings (never reproduced).
- **Night (2026-11-26)**: `scenery/lampSize.ts` reading unscaled Float32 positions; bloom level count and the
  dome below turbidity 1.2 (outside package ranges); the day/night button inert without a session clock; the
  dusk light step waiting for a 0.25° sun step (an open night item in `REPLAY_3D.md`); working-tree CRLF on LF files.

---

## 9. Keeping This File Current

Update this file in the same commit when you add, move or rename a module or directory, or change an API
endpoint, SQLite table, client route or cache version. Fixed smells leave section 8; review findings are fixed,
not parked here. Behaviour and design rules go in the module's header comment, not here.

Refactoring boundaries: keep coupled replay selection/swap/retry transitions together unless explicit
transition tests cover an extraction. Corner analysis and corner consistency read the same passes but keep
their own lap and traffic eligibility. Scalar telemetry channels share rendering, not a broad config schema.
