import path from 'node:path';
import Database from 'better-sqlite3';
import { readSession } from '../../server/core/sessionRows/reader.js';
import { queryCarSetupDefinition } from '../../server/core/setups/definitionQueries.js';
import { querySessionSetups } from '../../server/core/setups/queries.js';
import { readCarSetup } from '../../server/core/setups/store.js';
import { DataPlugin } from '../../server/plugins/dataPlugin.js';
import { readSessionLapStates, type SessionStrategySource } from '../../server/sessions/sessionStrategy.js';
import { getTelemetryLapCacheFilenames, getTelemetryMetadata } from '../../server/core/dbTelemetryStore.js';
import { selectCleanLapCandidates } from '../../shared/domain/lapComparison.js';
import { median } from '../../shared/domain/pitStops.js';
import { resolveVehicleHandling } from '../../shared/domain/vehicles/handling.js';
import { listedCarId, resolveVehicle } from '../../shared/domain/vehicleMapping.js';
import type { LapData, ReplayTrajectoryPoint } from '../../shared/types/index.js';
import { computeUnderOversteer } from '../../src/utils/computedTelemetry.js';
import { applyTelemetryPostProcessing } from '../../src/utils/telemetryPostProcessing.js';
import { readLapSlip } from './setupReview/liveSlip.js';
import {
  balanceByPhase, CORNER_PHASES, countDips, FAST_FROM_KMH, quantile, SLOW_BELOW_KMH, SPEED_BANDS, treadSpread, treadTemps, WHEELS,
  type BalanceSample, type TreadTemps,
} from './setupReview/measures.js';
import { findNativeLap, lapChannelMean, lapWheelMean, openSessionFiles, type WheelValues } from './setupReview/nativeLaps.js';
import { differencesFromTrackSetup } from './setupReview/trackSetupDiff.js';

// Read-only setup review of one drive (.claude/skills/setup-review/SKILL.md): the setup and how it sits against the
// track's game and Coach Dave setups (data package), then per measurable the numbers over the clean laps: balance
// by corner phase, tyre temperatures across the tread, hot pressures and wear, brake temperatures, ride height,
// lockups and wheelspin, top speed against the class. A channel the drive did not record prints "not recorded".
// Conditions are never mixed: the dry clean laps by default, the wet ones with --wet.
// Usage: tsx --env-file-if-exists=.env.local tools/analysis/reviewSetupDrive.ts <sessionId part or recording date> [--wet] [dbPath]
const wet = process.argv.includes('--wet');
const [filter, dbArg] = process.argv.slice(2).filter(arg => arg !== '--wet');
if (!filter) throw new Error('Usage: reviewSetupDrive.ts <sessionId part, e.g. 2026_11_27_15_59, or recording date, e.g. 2026-11-27T20> [--wet] [dbPath]');
const db = new Database(path.resolve(dbArg ?? path.join('server', 'lmu_cache.db')), { readonly: true, fileMustExist: true });
const conditions = wet ? 'wet' : 'dry';
const plugin = new DataPlugin(process.env.LMU_PLUGIN_ROOT);
const source: SessionStrategySource = {
  getDb: () => db, getSessionById: id => readSession(db, id),
  getTelemetryMetadata: id => getTelemetryMetadata(db, id), getTelemetryLapCacheFilenames: id => getTelemetryLapCacheFilenames(db, id),
};

const MAX_SESSIONS = 6;
const GRAVITY = 9.80665;
/** A per-wheel ride height at or under this counts as a dip toward the ground (mm). */
const DIP_MM = 0;
const fixed = (value: number | null | undefined, digits = 1): string => (value == null || !Number.isFinite(value) ? '-' : value.toFixed(digits));
const signed = (value: number | null | undefined, digits = 1): string => (value == null || !Number.isFinite(value) ? '-' : `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`);
const col = (text: string, width: number): string => text.padStart(width);
const wheelMedian = (rows: readonly WheelValues[], wheel: number): number | null => median(rows.map(row => row[wheel]));

const sessions = db.prepare(`SELECT s.id, s.layout_key layoutKey, s.session_type sessionType FROM sessions s
  WHERE (s.id LIKE @id OR EXISTS (SELECT 1 FROM telemetry_metadata t WHERE t.matched_session_id = s.id AND t.filename LIKE @file))
    AND EXISTS (SELECT 1 FROM telemetry_metadata t WHERE t.matched_session_id = s.id AND t.laps_count > 0)
  ORDER BY s.timestamp`).all({ id: `%${filter.replace(/-/g, '_')}%`, file: `%${filter.replace(/:/g, '_')}%` }) as
  Array<{ id: string; layoutKey: string; sessionType: string }>;
if (!sessions.length) console.log(`No session with native telemetry matches "${filter}".`);
if (sessions.length > MAX_SESSIONS) console.log(`${sessions.length} sessions match; the first ${MAX_SESSIONS} are reviewed. Narrow the filter for others.`);

for (const row of sessions.slice(0, MAX_SESSIONS)) {
  await reviewSession(row.id, row.layoutKey);
}
db.close();

async function reviewSession(sessionId: string, layoutKey: string): Promise<void> {
  const session = readSession(db, sessionId);
  const player = session?.playerDriver ?? session?.drivers.find(driver => driver.isPlayer);
  if (!session || !player) { console.log(`\n${sessionId}: no player driver`); return; }
  const model = resolveVehicle(player.carType)?.model ?? player.carType;
  const clean = selectCleanLapCandidates(player.laps);
  const measured = clean.filter(lap => Boolean(lap.conditions) === wet);
  const others = clean.length - measured.length;
  console.log(`\n== ${sessionId} · ${layoutKey} · ${session.sessionType} · ${player.carClass} ${model}`);
  console.log(`   laps ${player.laps.length}, clean ${clean.length}, clean ${conditions} ${measured.length} (the measures below use these`
    + `${others ? `; the other ${others} with${wet ? 'out' : ''} --wet` : ''})${session.weather ? `; weather ${session.weather.condition}` : ''}`);

  printSetup(sessionId, layoutKey, player.carClass, model);

  const readers = await openSessionFiles(db, sessionId);
  try {
    if (!readers.length) { console.log('   native telemetry: not on disk (every measure below needs it)'); return; }
    await printNativeMeasures(readers, measured, player.carClass, model);
  } finally {
    await Promise.all(readers.map(({ reader }) => reader.close().catch(() => undefined)));
  }
  await printWear(sessionId, measured);
  await printSlip(sessionId, measured);
  printTopSpeed(sessionId, layoutKey, player.carClass, measured);
}

/** The session's setup (its main run), what other runs changed, and where it sits against the track's shipped setups. */
function printSetup(sessionId: string, layoutKey: string, carClass: string, model: string): void {
  const setups = querySessionSetups(db, sessionId, []);
  const main = setups?.runs.find(run => run.main);
  if (!setups?.setup || !main?.setupId) { console.log('\n-- Setup: not recorded'); return; }
  console.log(`\n-- Setup #${main.setupId} (${setups.fixedSetup ? 'fixed session: only the free settings could change' : 'open'}), run ${main.run} of ${setups.runs.length}, ${main.laps} laps`);
  for (const run of setups.runs.filter(item => !item.main && item.changes?.length)) {
    console.log(`   run ${run.run} (${run.laps} laps) changed: ${run.changes!.map(change => `${change.name}${change.wheel ? ` ${change.wheel}` : ''} ${change.before} -> ${change.after}`).join('; ')}`);
  }
  const carId = listedCarId(carClass, model);
  const definition = carId && plugin.setupDefinitions().length ? queryCarSetupDefinition(db, carId, plugin.setupDefinitions(), layoutKey) : null;
  if (!definition?.trackDefaults) {
    console.log(`   track setups: not compared (${plugin.status.state !== 'ready' ? 'no data package: set LMU_PLUGIN_ROOT' : 'no package definition for this car'})`);
    return;
  }
  const driven = readCarSetup(db, main.setupId)!;
  for (const kind of ['coachDave', 'game'] as const) {
    const track = definition.trackDefaults[kind];
    if (!track) { console.log(`   ${kind === 'game' ? 'game' : 'Coach Dave'} setup on this track: none in the package`); continue; }
    const differences = differencesFromTrackSetup(driven, definition.settings, track.positions);
    console.log(`   against ${kind === 'game' ? 'the game' : 'Coach Dave'}'s "${track.setup}": ${differences.length ? `${differences.length} settings differ` : 'the same on every garage setting it sets'}`);
    for (const diff of differences) console.log(`     ${diff.name.padEnd(26)} ${diff.track.trim()} -> ${diff.driven.trim()}${diff.steps === null ? ' (range differs)' : ` (${signed(diff.steps, 0)} step${Math.abs(diff.steps) === 1 ? '' : 's'})`}`);
  }
}

interface LapMeasures {
  lapNumber: number;
  balance: BalanceSample[];
  tread: TreadTemps[] | null;
  pressure: WheelValues | null;
  brakePeak: WheelValues | null;
  rideMin: WheelValues | null;
  rideP1: WheelValues | null;
  rideDips: WheelValues | null;
  topKmh: number | null;
  airTrack: number[] | null;
}

async function printNativeMeasures(readers: Awaited<ReturnType<typeof openSessionFiles>>, laps: readonly LapData[], carClass: string, model: string): Promise<void> {
  const vehicle = plugin.vehicle({ carType: model, carClass });
  const measures: LapMeasures[] = [];
  let steering = 'none';
  for (const lap of laps) {
    const native = await findNativeLap(readers, lap.lapNumber, lap.lapTime!);
    const telemetry = native ? await native.reader.getLapTelemetry(native.lap.lapNumber) : null;
    if (!native || !telemetry) continue;
    const calibration = resolveVehicleHandling(vehicle ?? undefined, telemetry.setupSteering);
    steering = `wheelbase ${calibration.wheelbaseSource}, steering ${calibration.steeringSource}`;
    // The app's processing and balance formula (computedTelemetry.ts); a native lap has no heading, so the yaw rate is the
    // steady-state one the measured lateral g gives (r = a_y / v), which the balance then compares the steering against.
    const points = applyTelemetryPostProcessing(telemetry.points, calibration);
    const yawRates = points.map((point, i) => {
      const speed = (point.speedKmh ?? 0) / 3.6, latG = telemetry.points[i].accelLatG;
      return latG === undefined || speed < 1 ? 0 : (((latG * GRAVITY) / speed) * 180) / Math.PI;
    });
    const balance = computeUnderOversteer(points, yawRates, calibration);
    const balanceSamples = points.flatMap((point, i): BalanceSample[] => {
      const latG = telemetry.points[i].accelLatG;
      const dt = (points[i + 1]?.timeSec ?? point.timeSec ?? 0) - (point.timeSec ?? 0);
      return latG === undefined ? [] : [{ speedKmh: point.speedKmh ?? 0, latG, brakePct: point.brake ?? 0, throttlePct: point.throttle ?? 0,
        understeerDeg: balance[i], dtSec: Math.max(0, dt) }];
    });
    const wheelSeries = (read: (point: ReplayTrajectoryPoint) => WheelValues | undefined) => {
      const rows = telemetry.points.map(read).filter((value): value is WheelValues => value !== undefined);
      return rows.length ? WHEELS.map((_, wheel) => rows.map(item => item[wheel])) : null;
    };
    const brakes = wheelSeries(point => point.brakeTemps);
    const rides = wheelSeries(point => point.rideHeight);
    const pressures = wheelSeries(point => point.tirePressures);
    const [left, centre, right] = await Promise.all(['TyresTempLeft', 'TyresTempCentre', 'TyresTempRight'].map(table => lapWheelMean(native.reader, native.lap, table)));
    const [air, trackTemp] = await Promise.all(['Ambient Temperature', 'Track Temperature'].map(table => lapChannelMean(native.reader, native.lap, table, ['value'])));
    measures.push({
      lapNumber: lap.lapNumber,
      balance: balanceSamples,
      tread: left && centre && right ? WHEELS.map((wheel, i) => treadTemps(wheel, left[i], centre[i], right[i])) : null,
      pressure: pressures ? pressures.map(values => values.reduce((sum, value) => sum + value, 0) / values.length) as WheelValues : null,
      brakePeak: brakes ? brakes.map(values => Math.max(...values)) as WheelValues : null,
      rideMin: rides ? rides.map(values => Math.min(...values)) as WheelValues : null,
      rideP1: rides ? rides.map(values => quantile(values, 0.01) ?? Number.NaN) as WheelValues : null,
      rideDips: rides ? rides.map(values => countDips(values, DIP_MM)) as WheelValues : null,
      topKmh: Math.max(...telemetry.points.map(point => point.speedKmh ?? 0)),
      airTrack: air && trackTemp ? [air[0], trackTemp[0]] : null,
    });
  }
  console.log(`\n   native laps read: ${measures.length} of ${laps.length} (${measures.map(item => item.lapNumber).join(', ') || 'none'})`);
  if (!measures.length) return;
  const weatherLaps = measures.flatMap(item => (item.airTrack ? [item.airTrack] : []));
  console.log(`   air ${fixed(median(weatherLaps.map(item => item[0])))} C, track ${fixed(median(weatherLaps.map(item => item[1])))} C (median of the laps; tyre and brake temperatures move with them)`);

  const cells = balanceByPhase(measures.flatMap(item => item.balance));
  console.log(`\n-- Balance: understeer estimate in degrees (+ push, - rotation), median [p10..p90] and seconds per phase and speed band`);
  console.log(`   (${steering}; yaw from lateral g; cornering = |lat g| >= 0.5 above 50 km/h; entry = brake >= 5 %, exit = throttle >= 50 %, mid between;`
    + ` slow < ${SLOW_BELOW_KMH}, fast >= ${FAST_FROM_KMH} km/h)`);
  console.log(`   ${'phase'.padEnd(6)}${SPEED_BANDS.map(band => col(band, 26)).join('')}`);
  for (const phase of CORNER_PHASES) {
    console.log(`   ${phase.padEnd(6)}${SPEED_BANDS.map(band => {
      const cell = cells[phase][band];
      return col(cell.seconds < 1 ? '-' : `${signed(cell.medianDeg, 2)} [${signed(cell.p10Deg)}..${signed(cell.p90Deg)}] ${cell.seconds.toFixed(0)}s`, 26);
    }).join('')}`);
  }

  const treadLaps = measures.flatMap(item => (item.tread ? [item.tread] : []));
  console.log(`\n-- Tyres (median of the laps' means, C; inner/outer from the car's sides, see measures.ts)`);
  if (!treadLaps.length) console.log('   tread temperatures: not recorded');
  else {
    console.log(`   ${'wheel'.padEnd(6)}${['inner', 'middle', 'outer', 'in-out', 'mid-edges', 'hot kPa'].map(name => col(name, 10)).join('')}`);
    WHEELS.forEach((wheel, i) => {
      const at = (read: (temps: TreadTemps) => number) => median(treadLaps.map(lap => read(lap[i])));
      const temps = { inner: at(lap => lap.inner)!, middle: at(lap => lap.middle)!, outer: at(lap => lap.outer)! };
      const spread = treadSpread(temps);
      const pressure = wheelMedian(measures.flatMap(item => (item.pressure ? [item.pressure] : [])), i);
      console.log(`   ${wheel.padEnd(6)}${[fixed(temps.inner), fixed(temps.middle), fixed(temps.outer), signed(spread.innerMinusOuter),
        signed(spread.middleMinusEdges), fixed(pressure)].map(text => col(text, 10)).join('')}`);
    });
  }

  const brakeLaps = measures.flatMap(item => (item.brakePeak ? [item.brakePeak] : []));
  console.log(`\n-- Brakes: peak disc temperature per lap, median and highest (C)`);
  console.log(brakeLaps.length ? `   ${WHEELS.map((wheel, i) => `${wheel} ${fixed(wheelMedian(brakeLaps, i), 0)} / ${fixed(Math.max(...brakeLaps.map(lap => lap[i])), 0)}`).join('   ')}`
    : '   brake temperatures: not recorded');

  const rideLaps = measures.flatMap(item => (item.rideMin && item.rideP1 && item.rideDips ? [item] : []));
  console.log(`\n-- Ride height per wheel (mm): lowest, 1st percentile (median of laps), dips to ${DIP_MM} mm or under per lap`);
  console.log(rideLaps.length ? `   ${WHEELS.map((wheel, i) => `${wheel} ${fixed(Math.min(...rideLaps.map(lap => lap.rideMin![i])))} / ${fixed(median(rideLaps.map(lap => lap.rideP1![i])))}`
    + ` / ${fixed((rideLaps.reduce((sum, lap) => sum + lap.rideDips![i], 0)) / rideLaps.length)}`).join('   ')}` : '   ride heights: not recorded');
  console.log('   packer or third-spring contact: not read (Front3rdDeflection / Rear3rdDeflection are in the file; no threshold is established)');

  const tops = measures.flatMap(item => (item.topKmh ? [item.topKmh] : []));
  console.log(`\n-- Native top speed per lap (km/h): median ${fixed(median(tops))}, highest ${fixed(Math.max(...tops))}`);
}

async function printWear(sessionId: string, laps: readonly LapData[]): Promise<void> {
  const states = new Map((await readSessionLapStates(source, sessionId)).map(state => [state.lap, state.tread]));
  const wear = laps.flatMap(lap => {
    const before = states.get(lap.lapNumber - 1), after = states.get(lap.lapNumber);
    return before && after ? [before.map((value, i) => (value - after[i]) * 100) as WheelValues] : [];
  });
  console.log(`\n-- Tread wear per clean ${conditions} lap (% of the tread): ${wear.length ? WHEELS.map((wheel, i) => `${wheel} ${fixed(wheelMedian(wear, i), 2)}`).join('   ')
    : 'not recorded'}${wear.length ? ` (median of ${wear.length} laps)` : ''}`);
}

async function printSlip(sessionId: string, laps: readonly LapData[]): Promise<void> {
  const slip = await readLapSlip(db, sessionId).catch(() => null);
  const own = slip ? laps.flatMap(lap => (slip.get(lap.lapNumber) ? [slip.get(lap.lapNumber)!] : [])) : [];
  console.log('\n-- Lockups and wheelspin (live recording, the app\'s detection; counts over the clean ' + conditions + ' laps)');
  if (!own.length) { console.log('   not recorded (no verified live recording of this drive)'); return; }
  const sum = (read: (item: typeof own[number]) => number[], i: number) => own.reduce((total, item) => total + read(item)[i], 0);
  console.log(`   ${own.length} laps · lockups ${WHEELS.map((wheel, i) => `${wheel} ${sum(item => item.lockups, i)}`).join(' ')}`
    + ` · wheelspin ${WHEELS.map((wheel, i) => `${wheel} ${sum(item => item.wheelspin, i)}`).join(' ')}`
    + ` · seconds in events ${WHEELS.map((wheel, i) => `${wheel} ${sum(item => item.seconds, i).toFixed(2)}`).join(' ')}`);
  const worst = own.toSorted((a, b) => b.seconds.reduce((x, y) => x + y, 0) - a.seconds.reduce((x, y) => x + y, 0))[0];
  if (worst.seconds.some(seconds => seconds > 0)) console.log(`   most on lap ${worst.lapNumber}: lockups ${worst.lockups.join('/')}, wheelspin ${worst.wheelspin.join('/')} (FL/FR/RL/RR)`);
}

/** The XML top speeds: the driver's measured laps, the session's class, and the class best at this layout in the cache. */
function printTopSpeed(sessionId: string, layoutKey: string, carClass: string, laps: readonly LapData[]): void {
  const own = laps.flatMap(lap => (lap.topSpeed ? [lap.topSpeed] : []));
  const rivals = db.prepare(`SELECT max_top_speed top FROM session_drivers WHERE session_id = ? AND driver_class = ? AND is_player = 0
    AND max_top_speed > 0`).all(sessionId, carClass) as Array<{ top: number }>;
  const best = db.prepare(`SELECT d.max_top_speed top, v.car_type car FROM session_drivers d JOIN sessions s ON s.id = d.session_id
    LEFT JOIN vehicles v ON v.vehicle_id = d.vehicle_id WHERE s.layout_key = ? AND d.driver_class = ? ORDER BY d.max_top_speed DESC LIMIT 1`)
    .get(layoutKey, carClass) as { top: number; car: string | null } | undefined;
  console.log(`\n-- Top speed (XML, km/h; the tow is in every number): yours median ${fixed(median(own))}, best ${fixed(own.length ? Math.max(...own) : null)};`
    + ` this session's ${carClass} rivals median of bests ${fixed(median(rivals.map(item => item.top)))} (${rivals.length} cars);`
    + ` the ${carClass} best at this layout in the cache ${fixed(best?.top)}${best?.car ? ` (${best.car})` : ''}`);
}
