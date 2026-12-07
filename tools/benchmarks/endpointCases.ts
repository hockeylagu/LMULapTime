import type { SessionDatabase } from '../../server/core/db.js';
import { dataPlugin } from '../../server/plugins/dataPlugin.js';
import { carModelId } from '../../shared/domain/vehicleMapping.js';
import type { BenchmarkCase } from './endpointInventory.js';

export interface BenchmarkCohort {
  boards: Array<{ layout: string; carClass: string }>;
  sessions: string[];
  telemetry?: { sessionId: string; driverOrdinal: number; lapOrdinal: number };
  diffId?: number;
}

/** The most driven car: its page is the largest one. */
function mostDrivenCar(store: SessionDatabase): string | undefined {
  const row = store.getDb().prepare(`SELECT car_class,car_type FROM session_summary_facts WHERE car_type<>'' AND laps_count>0
    GROUP BY car_class,car_type ORDER BY sum(laps_count) DESC,car_class,car_type LIMIT 1`).get() as { car_class: string; car_type: string } | undefined;
  return row ? carModelId(row.car_class, row.car_type) : undefined;
}

/**
 * The session with the most telemetry files, the setup with the most settings and the saved setup with the most lines:
 * the largest setup reads.
 */
function largestSetupSubjects(store: SessionDatabase): { sessionId?: string; setupId?: number; saved?: string } {
  const db = store.getDb();
  const session = db.prepare(`SELECT matched_session_id id FROM telemetry_metadata WHERE matched_session_id IS NOT NULL
    GROUP BY matched_session_id ORDER BY count(*) DESC,matched_session_id LIMIT 1`).get() as { id: string } | undefined;
  const setup = db.prepare('SELECT setup_id id FROM car_setup_settings GROUP BY setup_id ORDER BY count(*) DESC,setup_id LIMIT 1')
    .get() as { id: number } | undefined;
  const saved = db.prepare(`SELECT v.id,v.car_class,v.car_model FROM saved_setups v JOIN saved_setup_settings s ON s.saved_setup_id=v.id
    GROUP BY v.id ORDER BY count(*) DESC,v.id LIMIT 1`).get() as { id: number; car_class: string; car_model: string } | undefined;
  return { sessionId: session?.id, setupId: setup?.id,
    saved: saved ? `/api/cars/${encodeURIComponent(carModelId(saved.car_class, saved.car_model))}/saved-setups/${saved.id}` : undefined };
}

/** Stored once: later runs use the same boards, sessions and lap instead of drifting to the latest race. */
export function discoverCohort(store: SessionDatabase): BenchmarkCohort {
  const db = store.getDb();
  const boards = db.prepare(`SELECT s.layout_key layout,d.driver_class carClass,count(*) n
    FROM sessions s JOIN session_drivers d ON d.session_id=s.id
    WHERE s.layout_key!='unknown' AND d.is_player=1 AND d.driver_class IS NOT NULL
    GROUP BY s.layout_key,d.driver_class ORDER BY n DESC,s.layout_key,d.driver_class LIMIT 2`).all() as BenchmarkCohort['boards'];
  const sessions = db.prepare(`SELECT s.id,count(l.lap_ordinal) n FROM sessions s
    JOIN session_laps l ON l.session_id=s.id GROUP BY s.id ORDER BY n DESC,s.id LIMIT 2`).all() as Array<{ id: string }>;
  const candidates = db.prepare(`SELECT s.id,s.recording_name,d.driver_ordinal,coalesce(n.name,'') driver_name
    FROM sessions s JOIN session_drivers d ON d.session_id=s.id LEFT JOIN drivers n ON n.driver_id=d.driver_id
    WHERE d.is_player=1 AND s.recording_name IS NOT NULL
    ORDER BY (s.duckdb_filename IS NOT NULL) DESC,s.timestamp DESC,s.id LIMIT 100`).all() as Array<{
      id: string; recording_name: string; driver_ordinal: number; driver_name: string;
    }>;
  let telemetry: BenchmarkCohort['telemetry'];
  for (const candidate of candidates) {
    const metadata = store.getStoredReplayMetadata(candidate.recording_name);
    const driver = metadata?.drivers.find(item => item.name.trim().toLowerCase() === candidate.driver_name.trim().toLowerCase());
    if (driver?.slot === undefined) continue;
    const lap = db.prepare(`SELECT l.lap_ordinal FROM session_laps l
      JOIN replay_trajectories r ON r.filename=? AND r.driver_slot=? AND r.lap_key=l.lap_number
      WHERE l.session_id=? AND l.driver_ordinal=? AND l.is_valid=1 AND l.lap_time>0
        AND coalesce(l.is_pit_stop,0)=0 AND coalesce(l.is_out_lap,0)=0
      ORDER BY EXISTS(SELECT 1 FROM telemetry_lap_cache c JOIN telemetry_metadata t ON t.filename=c.filename
        WHERE t.matched_session_id=l.session_id AND c.lap_number=l.lap_number) DESC,l.lap_time,l.lap_ordinal LIMIT 1`)
      .get(candidate.recording_name, driver.slot, candidate.id, candidate.driver_ordinal) as { lap_ordinal: number } | undefined;
    if (lap) {
      telemetry = { sessionId: candidate.id, driverOrdinal: candidate.driver_ordinal, lapOrdinal: lap.lap_ordinal };
      break;
    }
  }
  const diff = db.prepare('SELECT id FROM benchmark_diff_history ORDER BY id DESC LIMIT 1').get() as { id: number } | undefined;
  return { boards: boards.map(({ layout, carClass }) => ({ layout, carClass })), sessions: sessions.map(row => row.id), telemetry, diffId: diff?.id };
}

export function benchmarkCases(cohort: BenchmarkCohort, store: SessionDatabase): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];
  const collections: Record<string, BenchmarkCase['requiredCollection']> = {
    '/api/leaderboard': 'entries', '/api/tracks/:trackName': 'sessions', '/api/laps': 'laps',
  };
  const add = (id: string, route: string, url?: string, skip = 'No matching data in this cohort.') => cases.push({
    id, route, ...(url ? { url } : { skip }), ...(collections[route] ? { requiredCollection: collections[route] } : {}),
  });
  for (const [id, url] of Object.entries({
    status: '/api/status', peripherals: '/api/peripherals', scan: '/api/scan/status',
    logos: '/api/data-plugin/vehicles/logos', outlines: '/api/data-plugin/vehicles/outlines',
    references: '/api/reference-laptimes', 'reference-diffs': '/api/reference-laptimes/diffs',
    dashboard: '/api/dashboard?page=1&pageSize=25&hideEmpty=true', 'dashboard-page-2': '/api/dashboard?page=2&pageSize=25&hideEmpty=true', tracks: '/api/tracks', cars: '/api/cars',
    'leaderboard-layouts': '/api/leaderboard/layouts',
    'replay-cache': '/api/replays/cache',
    'corner-sequence-maps': '/api/corner-sequences/maps',
    'live-settings': '/api/live/settings',
    'live-learning': '/api/live/learning/readiness',
  })) add(id, url.split('?')[0], url);
  add('live-stream', '/api/live/stream', undefined, 'Server-sent event stream: stays open, has no response time.');
  for (const resource of ['devices', 'presets', 'mappings', 'loaded-presets']) add(`peripheral-${resource}`, `/api/peripherals/:id/${resource}`, undefined, 'Requires enabled hardware integration; covered by fake-plugin route tests.');
  add('app-events', '/api/events', undefined, 'Server-sent event stream: stays open, has no response time.');
  add('desktop-browser', '/api/desktop/browser', undefined, 'Desktop display enumeration depends on the Windows host; covered by native helper integration tests.');
  // The most driven car's page is the largest one; it is read from the benchmarked database each run.
  const car = mostDrivenCar(store);
  add('car', '/api/cars/:id', car ? `/api/cars/${encodeURIComponent(car)}` : undefined);
  add('car-setups', '/api/cars/:id/setups', car ? `/api/cars/${encodeURIComponent(car)}/setups` : undefined);
  add('car-setup-definition', '/api/cars/:id/setup-definition', car ? `/api/cars/${encodeURIComponent(car)}/setup-definition` : undefined);
  add('car-setup-file', '/api/cars/:id/setup-files/:folder/:name', undefined, "The harness has no game settings folder, so no setup file to read; covered by route tests.");
  // Read from the benchmarked database each run, like the car.
  const setupSubjects = largestSetupSubjects(store);
  add('session-setups', '/api/sessions/:id/setups', setupSubjects.sessionId ? `/api/sessions/${encodeURIComponent(setupSubjects.sessionId)}/setups` : undefined);
  add('setup', '/api/setups/:id', setupSubjects.setupId !== undefined ? `/api/setups/${setupSubjects.setupId}` : undefined);
  add('saved-setup', '/api/cars/:id/saved-setups/:savedId', setupSubjects.saved, 'No saved setup in the benchmarked database yet.');
  add('reference-diff', '/api/reference-laptimes/diffs/:id', cohort.diffId ? `/api/reference-laptimes/diffs/${cohort.diffId}` : undefined);
  const geometry = cohort.boards.find(board => dataPlugin.trackGeometry(board.layout));
  add('track-geometry', '/api/data-plugin/tracks/:layoutKey', geometry ? `/api/data-plugin/tracks/${geometry.layout}` : undefined, 'No metric geometry for the fixed cohort.');
  const scenery = cohort.boards.map(board => dataPlugin.sceneryLayout(board.layout)).find(value => value !== null);
  add('track-scenery', '/api/data-plugin/scenery/:layoutKey', scenery ? `/api/data-plugin/scenery/${scenery.layoutKey}` : undefined, 'No 3D scenery for the fixed cohort; synthetic scenery routes are tested.');
  add('rendering-clouds', '/api/data-plugin/rendering/clouds', scenery ? '/api/data-plugin/rendering/clouds' : undefined, 'No 3D scenery for the fixed cohort; synthetic scenery routes are tested.');
  add('vehicle-body', '/api/data-plugin/vehicles/:identity/body', undefined, 'Optional private 3D body capability; exact identity is covered by synthetic route tests.');
  for (const [index, board] of cohort.boards.entries()) {
    const query = new URLSearchParams(board).toString();
    const track = encodeURIComponent(board.layout);
    add(`board-${index}`, '/api/leaderboard', `/api/leaderboard?${query}`);
    add(`track-${index}`, '/api/tracks/:trackName', `/api/tracks/${track}?carClass=${encodeURIComponent(board.carClass)}&pageSize=25`);
    // The track page's corner trends: every stored pass of the class at the layout.
    add(`corner-trends-${index}`, '/api/layouts/:layoutKey/corner-trends', `/api/layouts/${encodeURIComponent(board.layout)}/corner-trends?${new URLSearchParams({ carClass: board.carClass }).toString()}`);
    if (index === 0) {
      add('board-with-rival', '/api/leaderboard', `/api/leaderboard?${query}&includeRival=true`);
      for (const [id, suffix] of Object.entries({ 'compare-player': 'playerOnly=true', 'compare-all': 'playerOnly=false',
        'picker-player': 'playerOnly=true&telemetryOnly=true', 'picker-all': 'playerOnly=false&telemetryOnly=true' })) {
        add(id, '/api/laps', `/api/laps?track=${track}&carClass=${encodeURIComponent(board.carClass)}&pageSize=50&${suffix}`);
      }
      // The lap view's corner windows: the class's map (or the official turns) placed on the layout.
      add('layout-corners', '/api/layouts/:layoutKey/corners', `/api/layouts/${encodeURIComponent(board.layout)}/corners?${new URLSearchParams({ carClass: board.carClass }).toString()}`);
    }
  }
  if (!cohort.boards.length) {
    for (const [id, route] of [['board', '/api/leaderboard'], ['track', '/api/tracks/:trackName'], ['compare', '/api/laps'], ['layout-corners', '/api/layouts/:layoutKey/corners'], ['corner-trends', '/api/layouts/:layoutKey/corner-trends']]) add(id, route);
  }
  for (const [index, id] of cohort.sessions.entries()) add(`session-${index}`, '/api/sessions/:id', `/api/sessions/${encodeURIComponent(id)}`);
  const sessionId = cohort.telemetry?.sessionId ?? cohort.sessions[0];
  const session = sessionId ? store.getSessionById(sessionId) : null;
  // Discovery saved the player's ordinal; preserve it even when raw XML flags omit isPlayer.
  const player = cohort.telemetry?.driverOrdinal ?? (session?.playerDriver
    ? session.drivers.indexOf(session.playerDriver) : session?.drivers.findIndex(driver => driver.isPlayer) ?? -1);
  add('personal-best-player', '/api/sessions/:id/drivers/:driverOrdinal/personal-best', session?.drivers[player] ? `/api/sessions/${encodeURIComponent(session.id)}/drivers/${player}/personal-best` : undefined);
  const opponent = session?.drivers.findIndex((_driver, index) => index !== player) ?? -1;
  if (session && opponent >= 0) add('personal-best-opponent', '/api/sessions/:id/drivers/:driverOrdinal/personal-best', `/api/sessions/${encodeURIComponent(session.id)}/drivers/${opponent}/personal-best`);
  // The telemetry cohort's session has a native recording: the strategy reads it.
  add('session-strategy', '/api/sessions/:id/strategy', session ? `/api/sessions/${encodeURIComponent(session.id)}/strategy` : undefined);
  add('session-radio', '/api/sessions/:id/radio', session ? `/api/sessions/${encodeURIComponent(session.id)}/radio` : undefined);
  if (!cohort.sessions.length) add('session', '/api/sessions/:id');
  const locator = cohort.telemetry;
  const base = locator ? `/api/sessions/${encodeURIComponent(locator.sessionId)}` : undefined;
  add('session-replay', '/api/sessions/:sessionId/replay', base ? `${base}/replay` : undefined);
  for (const source of ['auto', 'vcr']) {
    add(`telemetry-${source}`, '/api/sessions/:sessionId/drivers/:driverOrdinal/laps/:lapOrdinal/telemetry', locator ? `${base}/drivers/${locator.driverOrdinal}/laps/${locator.lapOrdinal}/telemetry?pointSpacingM=2${source === 'vcr' ? '&source=vcr' : ''}` : undefined);
  }
  // Every car's passes: what the session debrief reads.
  add('corner-passes', '/api/sessions/:sessionId/replay/corner-passes', base ? `${base}/replay/corner-passes` : undefined);
  // Every car's passes through its class's sequences: what the corner card reads.
  add('corner-sequence-passes', '/api/sessions/:sessionId/replay/corner-passes', base ? `${base}/replay/corner-passes?segments=sequences` : undefined);
  // The player's corner habits and mistakes: the session's and the layout's other sessions' passes, then the engine.
  add('corner-analysis', '/api/sessions/:sessionId/corner-analysis', base ? `${base}/corner-analysis` : undefined);
  // The first window: the server resamples its laps on a worker the first time, then serves it from memory.
  add('race-poses', '/api/sessions/:sessionId/replay/poses', base ? `${base}/replay/poses?window=0` : undefined);
  add('race-distances', '/api/sessions/:sessionId/replay/distances', base ? `${base}/replay/distances` : undefined);
  // The largest stored road water (most elements, then snapshots), read at its middle.
  const water = store.getDb().prepare(`SELECT s.id, max(w.time_sec) last FROM replay_road_water w JOIN sessions s ON s.recording_name = w.filename
    GROUP BY s.id ORDER BY max(w.elements) * count(*) DESC, s.id LIMIT 1`).get() as { id: string; last: number } | undefined;
  add('road-water', '/api/sessions/:sessionId/replay/road-water',
    water ? `/api/sessions/${encodeURIComponent(water.id)}/replay/road-water?t=${Math.floor(water.last / 2) + 1}` : undefined);
  return cases;
}
