import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// Node unit test files that call vi.mock(), override @vitest-environment, assign global.fetch,
// or rely on fresh module state. All other *.test.ts files run in `unit-fast` (worker threads
// with isolate: false) to avoid ~250 ms of worker/module-graph startup per file.
const ISOLATED_UNIT_TESTS = [
  'test/api/anonymizeData.test.ts',
  'test/api/vehicles/bodyApi.test.ts',
  'test/api/vehicles/bodyStore.test.ts',
  'test/api/vehicles/vehicleLogosApi.test.ts',
  'test/api/vehicles/vehicleOutlinesApi.test.ts',
  'test/components/leaderboard/debrief/loadLapDebrief.test.ts',
  'test/components/live/voice/kokoroWorker.test.ts',
  'test/components/replay/map/scene/useGpsSceneCameraFocus.test.ts',
  'test/components/replay/map/scene/useGpsSceneDynamics.test.ts',
  'test/components/replay/map/useGpsMapShortcuts.test.ts',
  'test/components/replay/map/useStableCullViewBox.test.ts',
  'test/components/replay/view3d/car/carReflection.test.ts',
  'test/components/replay/view3d/car/overheadMap.test.ts',
  'test/components/replay/view3d/cars/drawnCar.test.ts',
  'test/components/replay/view3d/laps/replaySceneLaps.test.ts',
  'test/components/replay/view3d/race/raceField.test.ts',
  'test/components/replay/view3d/sceneEnvironment.test.ts',
  'test/components/replay/view3d/scenery/sceneryGround.test.ts',
  'test/components/replay/view3d/scenery/textureFocus.test.ts',
  'test/server/benchmarks/referenceChange.test.ts',
  'test/server/benchmarks/referenceLaptimes.test.ts',
  'test/server/core/sessionSummaries/comparisonQueries.test.ts',
  'test/server/core/sessionSummaries/readTimePace.test.ts',
  'test/server/desktop/systemTray.test.ts',
  'test/server/live/capture/evidenceReader.test.ts',
  'test/server/live/capture/recordingWorkerDirect.test.ts',
  'test/server/live/capture/restTransport.test.ts',
  'test/server/replay/replayTrajectoryService.test.ts',
  'test/server/replay/worker/replayTrajectoryWorker.test.ts',
  'test/server/replay/worker/replayTrajectoryWorkerDirect.test.ts',
  'test/server/routes/cornerRoutes.test.ts',
  'test/server/routes/desktopBrowserRoutes.test.ts',
  'test/server/routes/leaderboardRoutes.test.ts',
  'test/server/routes/referenceRoutes.test.ts',
  'test/server/routes/sessionRoutes.test.ts',
  'test/server/routes/setupFolderSetting.test.ts',
  'test/server/routes/systemRoutes.test.ts',
  'test/server/sessions/sessionTyreWear.test.ts',
  'test/server/telemetry/telemetryCatalog.test.ts',
  'test/server/telemetry/telemetryMatcher.test.ts',
  'test/server/tracks/serverTrackSync.test.ts',
  'test/server/tracks/trackGeometryMigration.test.ts',
  'test/tools/dev/runServer.test.ts',
];

export default defineConfig({
  plugins: [react()],
  test: {
    resolveSnapshotPath: (testPath, extension) => testPath.endsWith('lapAlignmentGolden.test.ts')
      ? path.resolve(process.env.LMU_PERSONAL_FIXTURES || '.tmp/personal-regressions', '__snapshots__', path.basename(testPath) + extension)
      : path.join(path.dirname(testPath), '__snapshots__', path.basename(testPath) + extension),
    globals: true,
    css: false,
    // The default (all cores but one) oversubscribes the CPU: replay tests start their own worker
    // threads and DOM files are heavy, so single tests stall past a second. 70% runs the suite as fast.
    maxWorkers: '70%',
    projects: [
      {
        test: {
          name: 'unit-fast',
          environment: 'node',
          pool: 'threads',
          isolate: false,
          include: ['test/**/*.test.ts'],
          exclude: ISOLATED_UNIT_TESTS,
        },
      },
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ISOLATED_UNIT_TESTS,
        },
      },
      {
        test: {
          name: 'dom',
          environment: 'happy-dom',
          pool: 'vmThreads',
          include: ['test/**/*.test.tsx'],
          setupFiles: ['./test/setup.ts'],
          // vmThreads loads externals again in every file: lucide-react's CommonJS build cost ~80 ms
          // per file, about half that pre-bundled. Bundling jest-dom or Testing Library cost more.
          deps: { optimizer: { client: { enabled: true, include: ['lucide-react'] } } },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}', 'server/**/*.ts', 'shared/**/*.ts'],
      exclude: [
        'server/test_parser.ts',
        'src/main.tsx',
        '**/*.d.ts',
      ],
      thresholds: {
        // Just under the measured coverage (2026-09-27: 93% lines, 91% statements, 92% functions, 81% branches).
        lines: 90,
        statements: 90,
        functions: 90,
        branches: 80,
      },
    },
  },
});
