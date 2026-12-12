/**
 * The driver's laps in the session's native DuckDB files (multi-file sessions included, docs/TELEMETRY_FORMAT.md), read
 * through the app's reader (`DuckDbReader`), and the channels the reader's lap points leave out: each tread's left,
 * centre and right temperature. Read-only review helper for tools/analysis/reviewSetupDrive.ts.
 */
import type { Database } from 'better-sqlite3';
import { getTelemetryLapCacheFilenames, getTelemetryMetadata } from '../../../server/core/dbTelemetryStore.js';
import { DuckDbReader } from '../../../server/telemetry/duckdbReader.js';
import type { DuckDbLapSummary } from '../../../server/telemetry/duckdbTypes.js';
import { selectNativeLap } from '../../../server/telemetry/nativeLap.js';
import { TelemetryLinks } from '../../../server/telemetry/telemetryLinks.js';

export type WheelValues = [number, number, number, number];

/** Opens every on-disk native file of the session, in recording order; the caller closes them. */
export async function openSessionFiles(db: Database, sessionId: string): Promise<Array<{ filename: string; reader: DuckDbReader }>> {
  const source = { getTelemetryMetadata: (id?: string) => getTelemetryMetadata(db, id), getTelemetryLapCacheFilenames: (id?: string) => getTelemetryLapCacheFilenames(db, id) };
  const links = TelemetryLinks.load(source, sessionId);
  const files = links.filesForSession({ id: sessionId }).filter(filename => links.isOnDisk(filename));
  const readers: Array<{ filename: string; reader: DuckDbReader }> = [];
  for (const filename of files) {
    const reader = new DuckDbReader(links.row(filename)!.filePath);
    try { await reader.open(); readers.push({ filename, reader }); } catch { await reader.close().catch(() => undefined); }
  }
  return readers;
}

/** Keep the selected interval for additional channels that are absent from the telemetry points. */
export async function readSetupLap(readers: ReadonlyArray<{ reader: DuckDbReader }>, lapNumber: number, lapTimeSec: number) {
  const candidates: Array<{ reader: DuckDbReader; lap: DuckDbLapSummary }> = [];
  for (const { reader } of readers) {
    for (const lap of await reader.getLapList()) candidates.push({ reader, lap });
  }
  const selected = selectNativeLap(candidates, lapNumber, lapTimeSec);
  if (!selected) return null;
  const telemetry = await selected.reader.readLapInterval(selected.lap);
  return telemetry ? { ...selected, telemetry } : null;
}

/** The first and last `GPS Time` row of the lap (0-based, insertion order) and the master rate. */
async function lapRows(reader: DuckDbReader, lap: DuckDbLapSummary): Promise<{ first: number; last: number; hz: number } | null> {
  const [bounds] = await reader.queryAll<{ first: bigint | null; last: bigint | null }>(`SELECT min(i) AS first, max(i) AS last
    FROM (SELECT row_number() OVER () - 1 AS i, value FROM "GPS Time") WHERE value >= ? AND value <= ?`, [lap.startTs, lap.endTs]);
  const hz = (await reader.getChannelsList()).find(channel => channel.channelName === 'GPS Time')?.frequency || 100;
  return bounds?.first == null || bounds.last == null ? null : { first: Number(bounds.first), last: Number(bounds.last), hz };
}

/** A channel's mean over the lap per column, aligned by its rate against `GPS Time`; null when the file lacks it. */
export async function lapChannelMean(reader: DuckDbReader, lap: DuckDbLapSummary, table: string, columns: readonly string[]): Promise<number[] | null> {
  if (!(await reader.hasTable(table))) return null;
  const rows = await lapRows(reader, lap);
  if (!rows) return null;
  const hz = (await reader.getChannelsList()).find(channel => channel.channelName === table)?.frequency || rows.hz;
  const offset = Math.floor((rows.first * hz) / rows.hz), count = Math.max(1, Math.ceil(((rows.last - rows.first + 1) * hz) / rows.hz));
  const [mean] = await reader.queryAll<Record<string, number | null>>(`SELECT ${columns.map((column, i) => `avg("${column}") c${i}`).join(', ')}
    FROM (SELECT ${columns.map(column => `"${column}"`).join(', ')} FROM "${table}" LIMIT ${count} OFFSET ${offset})`);
  const values = columns.map((_, i) => mean?.[`c${i}`]);
  return values.every(value => typeof value === 'number' && Number.isFinite(value)) ? values as number[] : null;
}

/** A four-wheel channel's mean over the lap (FL, FR, RL, RR). */
export const lapWheelMean = async (reader: DuckDbReader, lap: DuckDbLapSummary, table: string): Promise<WheelValues | null> =>
  (await lapChannelMean(reader, lap, table, ['value1', 'value2', 'value3', 'value4'])) as WheelValues | null;
