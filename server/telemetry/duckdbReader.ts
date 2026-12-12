import type { DuckDBConnection, DuckDBInstance, DuckDBValue } from '@duckdb/node-api';
import {
  DuckDbChannelEntry,
  DuckDbEventEntry,
  DuckDbLapSummary,
  DuckDbLapTelemetry,
} from './duckdbTypes.js';
import { ReplayTrajectoryPoint, type StrategyLapState } from '../../shared/types/index.js';
import { FFB_OUTPUT_TABLE, STEERING_TORQUE_TABLE, addSteeringForce, ffbPctOf, parseSetupSteering, steerTorqueNmOf } from './steeringChannels.js';

export interface DuckDbSessionMetadata {
  trackName?: string;
  sessionType?: string;
  driverName?: string;
  carType?: string;
  startTime?: string;
  [key: string]: string | undefined;
}

/**
 * Maps LMU's exported G-force channels to canonical ISO 8855 vehicle coordinate axes:
 * - Longitudinal (a_x): positive power / acceleration, negative braking.
 * - Lateral (a_y): positive left turn (+Y), negative right turn (-Y).
 * LMU's labels are swapped: its "G Force Long" table holds lateral G (already positive in a
 * left turn) and "G Force Lat" holds longitudinal G (positive under braking). Verified against
 * the GPS track's turn direction; see docs/TELEMETRY_FORMAT.md "Sign conventions (ISO 8855)".
 */
export function normalizeDuckDbGForces(
  exportedLatG: number | undefined,
  exportedLongG: number | undefined
): { accelLatG: number | undefined; accelLonG: number | undefined; accelTotalG: number | undefined } {
  const accelLatG = exportedLongG;
  const accelLonG = exportedLatG !== undefined ? -exportedLatG : undefined;
  const accelTotalG = accelLatG !== undefined && accelLonG !== undefined
    ? parseFloat(Math.hypot(accelLatG, accelLonG).toFixed(2))
    : undefined;
  return { accelLatG, accelLonG, accelTotalG };
}

export class DuckDbReader {
  private db: DuckDBInstance | null = null;
  private connection: DuckDBConnection | null = null;
  private opening: Promise<void> | null = null;
  private filePath: string;
  private cachedTables: string[] | null = null;
  private cachedLapList: Promise<DuckDbLapSummary[]> | null = null;
  private connectionGeneration = 0;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  public async open(): Promise<void> {
    if (this.connection) return;
    if (this.opening) return this.opening;
    this.opening = (async () => {
      // Loaded on first open, so modules that only import the reader skip the native addon.
      const { DuckDBInstance } = await import('@duckdb/node-api');
      const database = await DuckDBInstance.create(this.filePath, { access_mode: 'READ_ONLY' });
      try {
        this.connection = await database.connect();
        this.db = database;
      } catch (error: unknown) {
        database.closeSync();
        throw error;
      }
    })();
    try { await this.opening; }
    finally { this.opening = null; }
  }

  public async close(): Promise<void> {
    await this.opening;
    this.connectionGeneration++;
    this.cachedTables = null;
    this.cachedLapList = null;
    try { this.connection?.closeSync(); }
    finally {
      this.connection = null;
      this.db?.closeSync();
      this.db = null;
    }
  }

  public async queryAll<T>(sql: string, params: DuckDBValue[] = []): Promise<T[]> {
    await this.open();
    const result = await this.connection!.runAndReadAll(sql, params);
    return result.getRowObjects() as T[];
  }

  public async getTables(): Promise<string[]> {
    if (this.cachedTables) return this.cachedTables;
    await this.open();
    const generation = this.connectionGeneration;
    const rows = await this.queryAll<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'main'`
    );
    const tables = rows.map((r) => r.table_name);
    if (generation === this.connectionGeneration) this.cachedTables = tables;
    return tables;
  }

  public async hasTable(tableName: string): Promise<boolean> {
    const tables = await this.getTables();
    return tables.some((t) => t.toLowerCase() === tableName.toLowerCase());
  }

  public async hasColumn(tableName: string, columnName: string): Promise<boolean> {
    try {
      const cols = await this.queryAll<{ column_name: string }>(`DESCRIBE "${tableName}"`);
      return cols.some((c) => c.column_name.toLowerCase() === columnName.toLowerCase());
    } catch {
      return false;
    }
  }

  public async getMetadata(): Promise<DuckDbSessionMetadata> {
    if (!(await this.hasTable('metadata'))) {
      return {};
    }
    const rows = await this.queryAll<{ key: string; value: string }>(
      'SELECT key, value FROM metadata ORDER BY key'
    );
    const result: DuckDbSessionMetadata = {};
    for (const r of rows) {
      result[r.key] = r.value;
      const lowerKey = r.key.toLowerCase();
      if (lowerKey.includes('track')) result.trackName = r.value;
      if (lowerKey.includes('session')) result.sessionType = r.value;
      if (lowerKey.includes('driver')) result.driverName = r.value;
      // `CarSetup` (the setup JSON) also holds 'car' and sorts after `CarName`.
      if (lowerKey.includes('car') && lowerKey !== 'carsetup') result.carType = r.value;
      if (lowerKey.includes('start') || lowerKey.includes('time')) result.startTime = r.value;
    }
    return result;
  }

  public async getChannelsList(): Promise<DuckDbChannelEntry[]> {
    if (!(await this.hasTable('channelsList'))) {
      return [];
    }
    return this.queryAll<DuckDbChannelEntry>(
      'SELECT channelName, frequency, unit FROM channelsList ORDER BY channelName'
    );
  }

  public async getEventsList(): Promise<DuckDbEventEntry[]> {
    if (!(await this.hasTable('eventsList'))) {
      return [];
    }
    return this.queryAll<DuckDbEventEntry>(
      'SELECT eventName, unit FROM eventsList ORDER BY eventName'
    );
  }

  public async getLapList(): Promise<DuckDbLapSummary[]> {
    // A telemetry read often resolves a lap number first, then reads its samples. Both steps need
    // the same lap boundaries, so keep the parsed list for this connection instead of querying and
    // rebuilding it a second time.
    if (!this.cachedLapList) {
      let pending: Promise<DuckDbLapSummary[]>;
      pending = this.loadLapList().catch((error: unknown) => {
        // A transient query failure must not make every later read on this connection fail too.
        // The identity check keeps an older request from clearing a newer connection's cache.
        if (this.cachedLapList === pending) this.cachedLapList = null;
        throw error;
      });
      this.cachedLapList = pending;
    }
    return this.cachedLapList;
  }

  private async loadLapList(): Promise<DuckDbLapSummary[]> {
    if (!(await this.hasTable('Lap'))) {
      return [];
    }

    const lapEvents = await this.queryAll<{ ts: number; value: number }>(
      'SELECT ts, value FROM "Lap" ORDER BY ts ASC'
    );
    if (lapEvents.length === 0) return [];

    let sectorEvents: Array<{ ts: number; value: number }> = [];
    if (await this.hasTable('Current Sector')) {
      sectorEvents = await this.queryAll<{ ts: number; value: number }>(
        'SELECT ts, value FROM "Current Sector" ORDER BY ts ASC'
      );
    }

    let minGpsTime = lapEvents[0].ts;
    if (await this.hasTable('GPS Time')) {
      const firstGps = await this.queryAll<{ value: number }>('SELECT value FROM "GPS Time" LIMIT 1');
      if (firstGps.length > 0 && typeof firstGps[0].value === 'number') {
        minGpsTime = firstGps[0].value;
      }
    }

    // Filter lap events to distinct lap number transitions, keeping the first event for each distinct value
    const distinctEvents: Array<{ ts: number; value: number }> = [];
    for (const evt of lapEvents) {
      if (distinctEvents.length === 0 || evt.value !== distinctEvents[distinctEvents.length - 1].value) {
        distinctEvents.push({ ...evt });
      }
    }

    if (distinctEvents.length === 0) return [];

    // If the first distinct event is value=0 (outlap in progress), start its timestamp at the beginning of session telemetry
    if (distinctEvents[0].value === 0) {
      distinctEvents[0].ts = Math.min(minGpsTime, distinctEvents[0].ts);
    }

    const summaries: DuckDbLapSummary[] = [];
    let sectorStart = 0;

    for (let i = 0; i < distinctEvents.length - 1; i++) {
      const current = distinctEvents[i];
      const next = distinctEvents[i + 1];

      const startTs = current.ts;
      const endTs = next.ts;
      const lapTimeSec = parseFloat((endTs - startTs).toFixed(3));
      if (lapTimeSec <= 0) continue;

      // Both streams are ordered. Advance past earlier laps, retaining the 50 ms overlap
      // at boundaries, then search only this window instead of filtering the entire session.
      while (sectorStart < sectorEvents.length && sectorEvents[sectorStart].ts < startTs - 0.05) sectorStart++;
      let s2Event: { ts: number; value: number } | undefined;
      let s3Event: { ts: number; value: number } | undefined;
      for (let j = sectorStart; j < sectorEvents.length && sectorEvents[j].ts <= endTs + 0.05; j++) {
        const event = sectorEvents[j];
        if (event.value === 2 && event.ts > startTs) { s2Event = event; break; }
      }
      for (let j = sectorStart; j < sectorEvents.length && sectorEvents[j].ts <= endTs + 0.05; j++) {
        const event = sectorEvents[j];
        if (event.value === 3 && event.ts > (s2Event?.ts || startTs)) { s3Event = event; break; }
      }

      let s1Sec: number | undefined;
      let s2Sec: number | undefined;
      let s3Sec: number | undefined;

      if (s2Event && s3Event) {
        s1Sec = parseFloat((s2Event.ts - startTs).toFixed(3));
        s2Sec = parseFloat((s3Event.ts - s2Event.ts).toFixed(3));
        s3Sec = parseFloat((endTs - s3Event.ts).toFixed(3));
      }

      summaries.push({
        lapNumber: current.value,
        startTs,
        endTs,
        lapTimeSec,
        s1Sec,
        s2Sec,
        s3Sec,
      });
    }

    return summaries;
  }

  /**
   * The factor that turns a channel into percent: 100 when the whole channel holds 0-1 fractions,
   * 1 when it is already in percent. Decided once per channel from its largest value, never per
   * sample: in a percent channel a pedal passing through 0-1 % would otherwise read as 0-100 %.
   */
  public async percentScale(tableName: string | null, columns: string[] = ['value']): Promise<number> {
    if (!tableName) return 1;
    const largest = columns.map(column => `MAX(ABS("${column}"))`).join(', ');
    const rows = await this.queryAll<Record<string, number | null>>(`SELECT ${largest} FROM "${tableName}"`);
    const max = Math.max(0, ...Object.values(rows[0] ?? {}).map(value => value ?? 0));
    return max > 1.01 ? 1 : 100;
  }

  /**
   * The fuel, VE and tread at each line crossing, for the strategy debrief: lap N's state is the one when the lap
   * counter turns N (the end of lap N); lap 0 is the start of the recording, on the grid. Channel rows are found by
   * their rate against the GPS time, as in `getLapTelemetry`. A whole race reads in about 0.2 s (Le Mans 2026-10-22).
   */
  public async getLapEndStates(): Promise<StrategyLapState[]> {
    if (!(await this.hasTable('Lap')) || !(await this.hasTable('GPS Time'))) return [];
    const firstTable = async (names: string[]) => {
      for (const name of names) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Stops at the first name the file uses.
        if (await this.hasTable(name)) return name;
      }
      return null;
    };
    const [fuelTable, veTable, wearTable, channels, lapEvents, gps] = await Promise.all([
      firstTable(['Fuel Level', 'FuelLevel', 'Fuel']),
      firstTable(['Virtual Energy', 'VirtualEnergy']),
      firstTable(['Tyres Wear', 'TyresWear', 'Tyre Wear', 'Tire Wear']),
      this.getChannelsList(),
      this.queryAll<{ ts: number; value: number }>('SELECT ts, value FROM "Lap" ORDER BY ts ASC'),
      this.queryAll<{ value: number }>('SELECT value FROM "GPS Time"'),
    ]);
    const gpsHz = channels.find(channel => channel.channelName === 'GPS Time')?.frequency || 100;
    const read = async (table: string | null, columns: string[]) => {
      if (!table) return null;
      const hz = channels.find(channel => channel.channelName.toLowerCase() === table.toLowerCase())?.frequency || gpsHz;
      const [rows, scale] = await Promise.all([
        this.queryAll<Record<string, number | null>>(`SELECT ${columns.map(column => `"${column}"`).join(', ')} FROM "${table}"`),
        this.percentScale(table, columns),
      ]);
      return { rows, hz, scale };
    };
    const wearColumns = ['value1', 'value2', 'value3', 'value4'];
    const [fuel, ve, wear] = await Promise.all([read(fuelTable, ['value']), read(veTable, ['value']), read(wearTable, wearColumns)]);
    const times = gps.map(row => row.value);
    const indexAt = (ts: number) => {
      let low = 0;
      let high = times.length - 1;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (times[middle] < ts) low = middle + 1; else high = middle;
      }
      return low;
    };
    const rowAt = (channel: NonNullable<Awaited<ReturnType<typeof read>>>, index: number) =>
      channel.rows[Math.min(channel.rows.length - 1, Math.floor((index * channel.hz) / gpsHz))];
    const states: StrategyLapState[] = [];
    for (const event of lapEvents) {
      if (states.at(-1)?.lap === event.value) continue;
      const index = indexAt(event.ts);
      const fuelRow = fuel ? rowAt(fuel, index) : undefined;
      const veRow = ve ? rowAt(ve, index) : undefined;
      const wearRow = wear ? rowAt(wear, index) : undefined;
      states.push({
        // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- An event table's value column may be BIGINT, which DuckDB hands over as a bigint; queryAll's row type is a cast.
        lap: Number(event.value),
        fuel: fuelRow?.value == null ? null : fuelRow.value,
        ve: veRow?.value == null || !ve ? null : veRow.value * ve.scale,
        tread: wearRow && wear ? wearColumns.map(column => ((wearRow[column] ?? 0) * wear.scale) / 100) as StrategyLapState['tread'] : null,
      });
    }
    return states;
  }

  public async getLapTelemetry(lapNumber: number, targetLapTimeSec?: number): Promise<DuckDbLapTelemetry | null> {
    const laps = await this.getLapList();
    if (laps.length === 0) return null;

    let targetLap: DuckDbLapSummary | undefined;
    if (targetLapTimeSec && targetLapTimeSec > 0) {
      let minDiff = Infinity;
      for (const l of laps) {
        const diff = Math.abs(l.lapTimeSec - targetLapTimeSec);
        if (diff < minDiff) {
          minDiff = diff;
          targetLap = l;
        }
      }
      if (minDiff > 0.5) {
        targetLap = undefined;
      }
    }

    if (!targetLap && (!targetLapTimeSec || targetLapTimeSec <= 0)) {
      targetLap = laps.find((l) => l.lapNumber === lapNumber);
      if (!targetLap && laps[0]?.lapNumber === 0) {
        targetLap = laps.find((l) => l.lapNumber === lapNumber - 1);
      }
    }
    return targetLap ? this.readLapInterval(targetLap, lapNumber) : null;
  }

  /** Read the selected recording interval directly. A restarted run may repeat its lap numbers. */
  public async readLapInterval(targetLap: DuckDbLapSummary, lapNumber = targetLap.lapNumber): Promise<DuckDbLapTelemetry | null> {
    const { startTs, endTs, lapTimeSec } = targetLap;

    // Determine sampling frequency and timeline
    const channels = await this.getChannelsList();
    const speedChannel = channels.find(
      (c) => c.channelName.toLowerCase() === 'ground speed' || c.channelName.toLowerCase() === 'speed'
    );
    const declaredHz = speedChannel?.frequency || 100;

    const hasGpsTime = await this.hasTable('GPS Time');
    // Keep insertion-order indices, including duplicate/regressing timestamps. DuckDB scans
    // the column for bounds, but only the selected lap's timestamps cross into JavaScript.
    let startIdx = Math.max(0, Math.floor(startTs * declaredHz));
    let endIdx = Math.max(startIdx, Math.floor(endTs * declaredHz));
    let gpsCount = 0;
    if (hasGpsTime) {
      const [bounds] = await this.queryAll<{ sampleCount: number; startIdx: number | null; endIdx: number | null }>(`
        SELECT COUNT(*)::DOUBLE AS sampleCount,
          (MIN(sample_index) FILTER (WHERE COALESCE(value, 0) >= ? AND NOT isnan(COALESCE(value, 0))))::DOUBLE AS startIdx,
          (MIN(sample_index) FILTER (WHERE COALESCE(value, 0) >= ? AND NOT isnan(COALESCE(value, 0))))::DOUBLE AS endIdx
        FROM (SELECT row_number() OVER () - 1 AS sample_index, value FROM "GPS Time")`, [startTs, endTs]);
      gpsCount = bounds.sampleCount;
      if (gpsCount > 0) {
        startIdx = bounds.startIdx ?? 0;
        endIdx = bounds.endIdx ?? gpsCount - 1;
      }
    }

    const rowCount = endIdx - startIdx + 1;
    if (rowCount <= 0) return null;
    const gpsTimes = gpsCount > 0
      ? (await this.queryAll<{ value: number }>('SELECT value FROM "GPS Time" LIMIT ? OFFSET ?', [rowCount, startIdx])).map(row => row.value)
      : [];

    // Detect continuous channel tables
    const speedTable = (await this.hasTable('Ground Speed'))
      ? 'Ground Speed'
      : (await this.hasTable('Speed'))
      ? 'Speed'
      : null;

    const throttleTable = (await this.hasTable('Throttle Pos'))
      ? 'Throttle Pos'
      : (await this.hasTable('Throttle Pos Unfiltered'))
      ? 'Throttle Pos Unfiltered'
      : (await this.hasTable('Throttle'))
      ? 'Throttle'
      : null;

    const brakeTable = (await this.hasTable('Brake Pos'))
      ? 'Brake Pos'
      : (await this.hasTable('Brake Pos Unfiltered'))
      ? 'Brake Pos Unfiltered'
      : (await this.hasTable('Brake'))
      ? 'Brake'
      : null;

    const steerTable = (await this.hasTable('Steering Pos'))
      ? 'Steering Pos'
      : (await this.hasTable('Steering Pos Unfiltered'))
      ? 'Steering Pos Unfiltered'
      : (await this.hasTable('Steering Input'))
      ? 'Steering Input'
      : (await this.hasTable('Steering'))
      ? 'Steering'
      : null;

    const rpmTable = (await this.hasTable('Engine RPM'))
      ? 'Engine RPM'
      : (await this.hasTable('RPM'))
      ? 'RPM'
      : null;

    const gForceLatTable = (await this.hasTable('G Force Lat')) ? 'G Force Lat' : null;
    const gForceLongTable = (await this.hasTable('G Force Long')) ? 'G Force Long' : null;

    const rideHeightTable = (await this.hasTable('RideHeights')) ? 'RideHeights' : null;
    const frontRideHeightTable = (await this.hasTable('FrontRideHeight')) ? 'FrontRideHeight' : null;
    const rearRideHeightTable = (await this.hasTable('RearRideHeight')) ? 'RearRideHeight' : null;

    const pressureTable = (await this.hasTable('TyresPressure'))
      ? 'TyresPressure'
      : (await this.hasTable('Tyres Pressure'))
      ? 'Tyres Pressure'
      : (await this.hasTable('Tyre Pressure'))
      ? 'Tyre Pressure'
      : (await this.hasTable('Tire Pressure'))
      ? 'Tire Pressure'
      : null;

    const wheelSpeedTable = (await this.hasTable('Wheel Speed')) ? 'Wheel Speed' : null;
    const wheelSpeedChannel = channels.find(
      (c) => c.channelName.toLowerCase() === 'wheel speed'
    );

    const brakeTempTable = (await this.hasTable('Brakes Temp'))
      ? 'Brakes Temp'
      : (await this.hasTable('Brake Temp'))
      ? 'Brake Temp'
      : null;

    const tireWearTable = (await this.hasTable('Tyres Wear'))
      ? 'Tyres Wear'
      : (await this.hasTable('TyresWear'))
      ? 'TyresWear'
      : (await this.hasTable('Tyre Wear'))
      ? 'Tyre Wear'
      : (await this.hasTable('Tire Wear'))
      ? 'Tire Wear'
      : null;

    const tireTempTable = (await this.hasTable('TyresTempCentre'))
      ? 'TyresTempCentre'
      : (await this.hasTable('TyresRubberTemp'))
      ? 'TyresRubberTemp'
      : (await this.hasTable('TyresCarcassTemp'))
      ? 'TyresCarcassTemp'
      : (await this.hasTable('TyresTemp'))
      ? 'TyresTemp'
      : (await this.hasTable('Tyre Temp'))
      ? 'Tyre Temp'
      : (await this.hasTable('Tyres Temp'))
      ? 'Tyres Temp'
      : (await this.hasTable('Tire Temp'))
      ? 'Tire Temp'
      : null;

    const fuelTable = (await this.hasTable('Fuel Level'))
      ? 'Fuel Level'
      : (await this.hasTable('FuelLevel'))
      ? 'FuelLevel'
      : (await this.hasTable('Fuel'))
      ? 'Fuel'
      : null;

    const virtualEnergyTable = (await this.hasTable('Virtual Energy'))
      ? 'Virtual Energy'
      : (await this.hasTable('VirtualEnergy'))
      ? 'VirtualEnergy'
      : null;

    const socTable = (await this.hasTable('SoC'))
      ? 'SoC'
      : (await this.hasTable('SOC'))
      ? 'SOC'
      : (await this.hasTable('State of Charge'))
      ? 'State of Charge'
      : null;

    const regenRateTable = (await this.hasTable('Regen Rate'))
      ? 'Regen Rate'
      : (await this.hasTable('RegenRate'))
      ? 'RegenRate'
      : null;

    // Check discrete vs continuous for ABS, TC, Gear
    const hasTc = await this.hasTable('TC');
    const tcHasTs = hasTc ? await this.hasColumn('TC', 'ts') : false;

    const hasAbs = await this.hasTable('ABS');
    const absHasTs = hasAbs ? await this.hasColumn('ABS', 'ts') : false;

    const hasGear = await this.hasTable('Gear');
    const gearHasTs = hasGear ? await this.hasColumn('Gear', 'ts') : false;

    // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- Each call names its channel's row shape (one value or four wheels); queryAll casts the rows to it.
    const fetchContinuousChannel = async <T>(
      tableName: string | null,
      columns: string,
      defaultHz: number = declaredHz
    ): Promise<{ rows: T[]; hz: number }> => {
      if (!tableName) return { rows: [], hz: defaultHz };
      const ch = channels.find((c) => c.channelName.toLowerCase() === tableName.toLowerCase());
      const hz = ch?.frequency || defaultHz;
      const chStart = Math.floor((startIdx * hz) / declaredHz);
      const chCount = Math.ceil((rowCount * hz) / declaredHz) + 2;
      const rows = await this.queryAll<T>(
        `SELECT ${columns} FROM "${tableName}" LIMIT ${chCount} OFFSET ${chStart}`
      );
      return { rows, hz };
    };

    // A timestamped channel (Gear, ABS, TC) only logs a row when its state changes. The state at
    // the lap start is the last row at or before it, however long ago: in top gear down a long
    // straight the last shift can be well before the line.
    const fetchEventChannel = async (tableName: string, endPadSec: number): Promise<Array<{ ts: number; value: number }>> => {
      const [before, during] = await Promise.all([
        this.queryAll<{ ts: number; value: number }>(
          `SELECT ts, value FROM "${tableName}" WHERE ts <= ? ORDER BY ts DESC LIMIT 1`,
          [startTs]
        ),
        this.queryAll<{ ts: number; value: number }>(
          `SELECT ts, value FROM "${tableName}" WHERE ts > ? AND ts <= ? ORDER BY ts ASC`,
          [startTs, endTs + endPadSec]
        ),
      ]);
      return [...before, ...during];
    };

    // Settings the recording logs as change events (ts, value), and the engine temperatures; older recordings may lack them.
    const settingTables = {tcMap: 'TCLevel', tcCut: 'TCCut', tcSlip: 'TCSlipAngle', absMap: 'ABSLevel', engineMixture: 'FuelMixtureMap', brakeBiasRear: 'Brake Bias Rear'} as const;
    const settingEvents = Object.fromEntries(await Promise.all(Object.entries(settingTables).map(async ([key, table]) =>
      [key, (await this.hasTable(table)) && (await this.hasColumn(table, 'ts')) ? await fetchEventChannel(table, 1) : []] as const)));
    const [oilTempData, waterTempData, steerTorqueData, ffbData, metadata] = await Promise.all([
      fetchContinuousChannel<{ value: number }>((await this.hasTable('Engine Oil Temp')) ? 'Engine Oil Temp' : null, 'value', 7),
      fetchContinuousChannel<{ value: number }>((await this.hasTable('Engine Water Temp')) ? 'Engine Water Temp' : null, 'value', 7),
      fetchContinuousChannel<{ value: number }>((await this.hasTable(STEERING_TORQUE_TABLE)) ? STEERING_TORQUE_TABLE : null, 'value'),
      fetchContinuousChannel<{ value: number }>((await this.hasTable(FFB_OUTPUT_TABLE)) ? FFB_OUTPUT_TABLE : null, 'value'),
      this.getMetadata(),
    ]);
    /** A setting's value at `ts`: its last event at or before it (none before the first). */
    const settingAt = (key: keyof typeof settingTables, ts: number): number | undefined => {
      const events = settingEvents[key];
      let value: number | undefined;
      // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- An event table's value column may be BIGINT, which DuckDB hands over as a bigint; queryAll's row type is a cast.
      for (const event of events) { if (event.ts <= ts) value = Number(event.value); else break; }
      return value;
    };

    const [
      speedData,
      throttleData,
      brakeData,
      steerData,
      rpmData,
      gForceLatData,
      gForceLongData,
      rideHeightData,
      frontRideHeightData,
      rearRideHeightData,
      pressureData,
      wheelSpeedData,
      brakeTempData,
      tireWearData,
      tireTempData,
      tcData,
      absData,
      gearData,
      gearEvents,
      absEvents,
      tcEvents,
      fuelData,
      virtualEnergyData,
      socData,
      regenRateData,
    ] = await Promise.all([
      fetchContinuousChannel<{ value: number }>(speedTable, 'value', declaredHz),
      fetchContinuousChannel<{ value: number }>(throttleTable, 'value', 50),
      fetchContinuousChannel<{ value: number }>(brakeTable, 'value', 50),
      fetchContinuousChannel<{ value: number }>(steerTable, 'value', declaredHz),
      fetchContinuousChannel<{ value: number }>(rpmTable, 'value', declaredHz),
      fetchContinuousChannel<{ value: number }>(gForceLatTable, 'value', 10),
      fetchContinuousChannel<{ value: number }>(gForceLongTable, 'value', 10),
      fetchContinuousChannel<{ value1: number; value2: number; value3: number; value4: number }>(
        rideHeightTable,
        'value1, value2, value3, value4',
        declaredHz
      ),
      fetchContinuousChannel<{ value: number }>(frontRideHeightTable, 'value', declaredHz),
      fetchContinuousChannel<{ value: number }>(rearRideHeightTable, 'value', declaredHz),
      fetchContinuousChannel<{ value1: number; value2: number; value3: number; value4: number }>(
        pressureTable,
        'value1, value2, value3, value4',
        10
      ),
      fetchContinuousChannel<{ value1: number; value2: number; value3: number; value4: number }>(
        wheelSpeedTable,
        'value1, value2, value3, value4',
        declaredHz
      ),
      fetchContinuousChannel<{ value1: number; value2: number; value3: number; value4: number }>(
        brakeTempTable,
        'value1, value2, value3, value4',
        50
      ),
      fetchContinuousChannel<{ value1: number; value2: number; value3: number; value4: number }>(
        tireWearTable,
        'value1, value2, value3, value4',
        10
      ),
      fetchContinuousChannel<{ value1: number; value2: number; value3: number; value4: number }>(
        tireTempTable,
        'value1, value2, value3, value4',
        declaredHz
      ),
      hasTc && !tcHasTs
        ? fetchContinuousChannel<{ value: boolean | number }>('TC', 'value', declaredHz)
        : Promise.resolve({ rows: [], hz: declaredHz }),
      hasAbs && !absHasTs
        ? fetchContinuousChannel<{ value: boolean | number }>('ABS', 'value', declaredHz)
        : Promise.resolve({ rows: [], hz: declaredHz }),
      hasGear && !gearHasTs
        ? fetchContinuousChannel<{ value: number }>('Gear', 'value', declaredHz)
        : Promise.resolve({ rows: [], hz: declaredHz }),
      hasGear && gearHasTs ? fetchEventChannel('Gear', 5) : Promise.resolve([]),
      hasAbs && absHasTs ? fetchEventChannel('ABS', 1) : Promise.resolve([]),
      hasTc && tcHasTs ? fetchEventChannel('TC', 1) : Promise.resolve([]),
      fetchContinuousChannel<{ value: number }>(fuelTable, 'value', 20),
      fetchContinuousChannel<{ value: number }>(virtualEnergyTable, 'value', 20),
      fetchContinuousChannel<{ value: number }>(socTable, 'value', 20),
      fetchContinuousChannel<{ value: number }>(regenRateTable, 'value', declaredHz),
    ]);

    const getChannelRow = <T>(channelData: { rows: T[]; hz: number }, i: number): T | undefined => {
      if (channelData.rows.length === 0) return undefined;
      const idx = Math.min(
        channelData.rows.length - 1,
        Math.max(0, Math.floor((i * channelData.hz) / declaredHz))
      );
      return channelData.rows[idx];
    };

    const points: ReplayTrajectoryPoint[] = [];
    let cumulativeDistM = 0;
    const dt = 1.0 / declaredHz;

    let gearEventIdx = 0;
    let absEventIdx = 0;
    let tcEventIdx = 0;

    let currentGear = 1;
    let currentAbs = false;
    let currentTc = false;

    // Find initial state of discrete events at startTs
    for (const g of gearEvents) {
      if (g.ts <= startTs) currentGear = g.value;
      else break;
    }
    for (const a of absEvents) {
      if (a.ts <= startTs) currentAbs = a.value > 0;
      else break;
    }
    for (const t of tcEvents) {
      if (t.ts <= startTs) currentTc = t.value > 0;
      else break;
    }

    const speedUnit = speedChannel?.unit?.toLowerCase() || 'm/s';
    const wheelSpeedUnit = wheelSpeedChannel?.unit?.toLowerCase() || 'm/s';
    const steerChannel = steerTable
      ? channels.find((c) => c.channelName.toLowerCase() === steerTable.toLowerCase())
      : null;
    const steerUnit = steerChannel?.unit?.toLowerCase() || '';
    const [throttleScale, brakeScale, tireWearScale] = await Promise.all([
      this.percentScale(throttleTable),
      this.percentScale(brakeTable),
      this.percentScale(tireWearTable, ['value1', 'value2', 'value3', 'value4']),
    ]);
    const wearPercent = (value: number) => parseFloat((value * tireWearScale).toFixed(1));

    for (let i = 0; i < rowCount; i++) {
      const pointTime = i < gpsTimes.length ? gpsTimes[i] : startTs + i * dt;
      const lapElapsedSec = Math.max(0, pointTime - startTs);

      // Advance discrete event states or read continuous channels
      if (gearHasTs) {
        while (gearEventIdx < gearEvents.length && gearEvents[gearEventIdx].ts <= pointTime) {
          currentGear = gearEvents[gearEventIdx].value;
          gearEventIdx++;
        }
      } else if (hasGear) {
        const gRow = getChannelRow(gearData, i);
        // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- An event table's value column may be BIGINT, which DuckDB hands over as a bigint; queryAll's row type is a cast.
        if (gRow) currentGear = Number(gRow.value);
      }

      if (absHasTs) {
        while (absEventIdx < absEvents.length && absEvents[absEventIdx].ts <= pointTime) {
          currentAbs = absEvents[absEventIdx].value > 0;
          absEventIdx++;
        }
      } else if (hasAbs) {
        const aRow = getChannelRow(absData, i);
        if (aRow) currentAbs = Boolean(aRow.value);
      }

      if (tcHasTs) {
        while (tcEventIdx < tcEvents.length && tcEvents[tcEventIdx].ts <= pointTime) {
          currentTc = tcEvents[tcEventIdx].value > 0;
          tcEventIdx++;
        }
      } else if (hasTc) {
        const tRow = getChannelRow(tcData, i);
        if (tRow) currentTc = Boolean(tRow.value);
      }

      // Read continuous values with frequency-adjusted indexing
      const speedRow = getChannelRow(speedData, i);
      const rawSpeed = speedRow?.value ?? 0;
      const speedKmh = speedUnit.includes('km') ? rawSpeed : rawSpeed * 3.6;
      const speedMs = speedUnit.includes('km') ? rawSpeed / 3.6 : rawSpeed;

      if (i > 0) {
        cumulativeDistM += speedMs * dt;
      }

      const throttleRow = getChannelRow(throttleData, i);
      const rawThrottle = throttleRow?.value ?? 0;
      const throttle = rawThrottle * throttleScale;

      const brakeRow = getChannelRow(brakeData, i);
      const rawBrake = brakeRow?.value ?? 0;
      const brake = rawBrake * brakeScale;

      const steerRow = getChannelRow(steerData, i);
      const rawSteer = steerRow?.value ?? 0;
      const absSteer = Math.abs(rawSteer);
      let steerYaw = rawSteer;
      if (steerUnit.includes('%') || steerUnit.includes('percent') || (absSteer > 1.01 && absSteer <= 100.0 && !steerUnit.includes('deg'))) {
        steerYaw = rawSteer / 100;
      } else if (absSteer > 1.01 && steerUnit.includes('deg')) {
        steerYaw = rawSteer / 270;
      } else if (absSteer > 1.01 && steerUnit.includes('rad')) {
        steerYaw = rawSteer / Math.PI;
      }
      // LMU's "Steering Pos" reads positive to the right; ISO 8855 steering is positive to the left.
      steerYaw = parseFloat(Math.max(-1, Math.min(1, -steerYaw)).toFixed(4)) || 0;

      const rpmRow = getChannelRow(rpmData, i);
      const engineRpm = rpmRow?.value ?? 0;
      const nativeG = normalizeDuckDbGForces(
        getChannelRow(gForceLatData, i)?.value,
        getChannelRow(gForceLongData, i)?.value
      );

      const rideHeightRow = getChannelRow(rideHeightData, i);
      const frontRideHeight = getChannelRow(frontRideHeightData, i)?.value;
      const rearRideHeight = getChannelRow(rearRideHeightData, i)?.value;
      const rideHeight: [number, number, number, number] | undefined = rideHeightRow
        ? [rideHeightRow.value1, rideHeightRow.value2, rideHeightRow.value3, rideHeightRow.value4].map(value => parseFloat((value * 1000).toFixed(1))) as [number, number, number, number]
        : frontRideHeight !== undefined && rearRideHeight !== undefined
          ? [frontRideHeight, frontRideHeight, rearRideHeight, rearRideHeight].map(value => parseFloat((value * 1000).toFixed(1))) as [number, number, number, number]
          : undefined;

      const pressureRow = getChannelRow(pressureData, i);
      const tirePressures: [number, number, number, number] | undefined = pressureRow
        ? [pressureRow.value1, pressureRow.value2, pressureRow.value3, pressureRow.value4]
        : undefined;

      const wheelSpeedRow = getChannelRow(wheelSpeedData, i);
      const wheelSpeeds: [number, number, number, number] | undefined = wheelSpeedRow
        ? [
            wheelSpeedUnit.includes('km') ? wheelSpeedRow.value1 : wheelSpeedRow.value1 * 3.6,
            wheelSpeedUnit.includes('km') ? wheelSpeedRow.value2 : wheelSpeedRow.value2 * 3.6,
            wheelSpeedUnit.includes('km') ? wheelSpeedRow.value3 : wheelSpeedRow.value3 * 3.6,
            wheelSpeedUnit.includes('km') ? wheelSpeedRow.value4 : wheelSpeedRow.value4 * 3.6,
          ]
        : undefined;

      const brakeTempRow = getChannelRow(brakeTempData, i);
      const brakeTemps: [number, number, number, number] | undefined = brakeTempRow
        ? [
            Math.round(brakeTempRow.value1),
            Math.round(brakeTempRow.value2),
            Math.round(brakeTempRow.value3),
            Math.round(brakeTempRow.value4),
          ]
        : undefined;

      const tireWearRow = getChannelRow(tireWearData, i);
      const tireWear: [number, number, number, number] | undefined = tireWearRow
        ? [
            wearPercent(tireWearRow.value1),
            wearPercent(tireWearRow.value2),
            wearPercent(tireWearRow.value3),
            wearPercent(tireWearRow.value4),
          ]
        : undefined;

      const tireTempRow = getChannelRow(tireTempData, i);
      const tireTemps: [number, number, number, number] | undefined = tireTempRow
        ? [
            Math.round(tireTempRow.value1),
            Math.round(tireTempRow.value2),
            Math.round(tireTempRow.value3),
            Math.round(tireTempRow.value4),
          ]
        : undefined;

      const fuelRow = getChannelRow(fuelData, i);
      const fuel = fuelRow?.value !== undefined ? parseFloat(fuelRow.value.toFixed(2)) : undefined;

      const veRow = getChannelRow(virtualEnergyData, i);
      const virtualEnergy = veRow?.value !== undefined ? parseFloat(veRow.value.toFixed(1)) : undefined;

      const socRow = getChannelRow(socData, i);
      const soc = socRow?.value !== undefined ? parseFloat(socRow.value.toFixed(1)) : undefined;

      const regenRow = getChannelRow(regenRateData, i);
      const regenRate = regenRow?.value !== undefined ? parseFloat(regenRow.value.toFixed(1)) : undefined;
      const oilTemp = getChannelRow(oilTempData, i)?.value, waterTemp = getChannelRow(waterTempData, i)?.value;
      const steerTorqueNm = steerTorqueNmOf(getChannelRow(steerTorqueData, i)?.value), ffbPct = ffbPctOf(getChannelRow(ffbData, i)?.value);
      const settings = Object.fromEntries((Object.keys(settingTables) as Array<keyof typeof settingTables>)
        .flatMap(key => { const value = settingAt(key, pointTime); return value === undefined ? [] : [[key, value]]; }));

      points.push({
        x: 0,
        y: 0,
        z: 0,
        timeSec: parseFloat(lapElapsedSec.toFixed(3)),
        distM: parseFloat(cumulativeDistM.toFixed(1)),
        speedKmh: parseFloat(speedKmh.toFixed(1)),
        throttle: parseFloat(throttle.toFixed(1)),
        brake: parseFloat(brake.toFixed(1)),
        steerYaw: parseFloat(steerYaw.toFixed(4)),
        gear: currentGear,
        absActive: currentAbs,
        tcActive: currentTc,
        engineRpm: Math.round(engineRpm),
        ...nativeG,
        rideHeight,
        tirePressures,
        wheelSpeeds,
        brakeTemps,
        tireWear,
        tireTemps,
        fuel,
        virtualEnergy,
        soc,
        regenRate,
        ...settings,
        ...(oilTemp === undefined ? {} : { oilTemp: parseFloat(oilTemp.toFixed(1)) }),
        ...(waterTemp === undefined ? {} : { waterTemp: parseFloat(waterTemp.toFixed(1)) }),
        ...(steerTorqueNm === undefined ? {} : { steerTorqueNm }),
        ...(ffbPct === undefined ? {} : { ffbPct }),
      });
    }

    const setupSteering = parseSetupSteering(metadata.CarSetup);
    addSteeringForce(points, setupSteering);
    return {
      lapNumber,
      lapTimeSec,
      pointsCount: points.length,
      sampleRateHz: declaredHz,
      points,
      signConvention: 'iso8855',
      setupSteering,
    };
  }
}
