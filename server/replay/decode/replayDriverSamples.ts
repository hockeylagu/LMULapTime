import Database from 'better-sqlite3';
import { serialize, deserialize } from 'node:v8';
import type { RawTrajectoryPoint } from './replayLapBuilder.js';
import { decodeReplayPose, type ReplayPoseState } from './replayPose.js';

const CHUNK_SAMPLES = 4096;
// Clock + state reference + event type + original pose payload. No decoded float/object staging.
const RECORD_BYTES = 8 + 4 + 1 + 65;

interface DriverBuffer { records: Buffer; length: number; states: ReplayPoseState[] }

function sameState(left: ReplayPoseState, right: ReplayPoseState): boolean {
  return left.brakeTemps === right.brakeTemps && left.wheelLoads === right.wheelLoads
    && left.tireSlideSpeeds === right.tireSlideSpeeds
    && left.virtualEnergy === right.virtualEnergy && left.rainIntensity === right.rainIntensity
    && left.ambientTemp === right.ambientTemp && left.tireCompoundIndices === right.tireCompoundIndices;
}

/** Routes pose packets once to bounded temporary chunks; only the selected driver becomes objects. */
export class ReplayDriverSamples {
  private readonly db = new Database(':memory:');
  private readonly buffers = new Map<number, DriverBuffer>();
  private readonly insert;
  private readonly selectIds;
  private readonly selectChunk;
  private readonly deleteById;

  public constructor() {
    // Keep staging in a genuine TEMP database: SQLite opens spill files DELETEONCLOSE
    // (Windows FILE_FLAG_DELETE_ON_CLOSE / Unix unlink), including when the process is killed.
    // A named staging database would require a separate crash-recovery cleanup policy.
    this.db.pragma('temp_store = FILE');
    // Store raw pose records separately from states so the binary buffer bypasses v8.serialize/deserialize copies.
    this.db.exec('CREATE TEMP TABLE samples (id INTEGER PRIMARY KEY, driver_slot INTEGER, records BLOB, states BLOB)');
    this.db.exec('CREATE INDEX temp.idx_samples_slot ON samples (driver_slot, id)');
    this.insert = this.db.prepare('INSERT INTO samples (driver_slot, records, states) VALUES (?, ?, ?)');
    this.selectIds = this.db.prepare('SELECT id FROM samples WHERE driver_slot = ? ORDER BY id');
    this.selectChunk = this.db.prepare('SELECT records, states FROM samples WHERE id = ?');
    this.deleteById = this.db.prepare('DELETE FROM samples WHERE id = ?');
  }

  public append(slot: number, sTime: number, eventType: number, payload: Buffer, offset: number, state: ReplayPoseState): void {
    let buffer = this.buffers.get(slot);
    if (!buffer) {
      buffer = { records: Buffer.allocUnsafe(CHUNK_SAMPLES * RECORD_BYTES), length: 0, states: [] };
      this.buffers.set(slot, buffer);
    }
    const previous = buffer.states[buffer.states.length - 1];
    if (!previous || (previous !== state && !sameState(previous, state))) buffer.states.push(state);
    const position = buffer.length * RECORD_BYTES;
    buffer.records.writeDoubleLE(sTime, position);
    buffer.records.writeUInt32LE(buffer.states.length - 1, position + 8);
    buffer.records[position + 12] = eventType;
    payload.copy(buffer.records, position + 13, offset, offset + 65);
    buffer.length++;
    if (buffer.length >= CHUNK_SAMPLES) this.save(slot, buffer);
  }

  private save(slot: number, buffer: DriverBuffer): void {
    if (!buffer.length) return;
    this.insert.run(slot, buffer.records.subarray(0, buffer.length * RECORD_BYTES), serialize(buffer.states));
    buffer.length = 0;
    buffer.states = [];
  }

  public flush(): void {
    this.db.transaction(() => { for (const [slot, buffer] of this.buffers) this.save(slot, buffer); })();
  }

  public get allocatedBytes(): number {
    return (this.db.pragma('temp.page_count', { simple: true }) as number)
      * (this.db.pragma('temp.page_size', { simple: true }) as number);
  }

  public read(slot: number | undefined): RawTrajectoryPoint[] {
    const key = slot ?? -1;
    const ids = this.selectIds.all(key) as Array<{ id: number }>;
    const result: RawTrajectoryPoint[] = [];
    for (const { id } of ids) {
      const row = this.selectChunk.get(id) as { records: Buffer; states: Buffer };
      const records = row.records;
      const states = deserialize(row.states) as ReplayPoseState[];
      for (let position = 0; position < records.length; position += RECORD_BYTES) {
        const point = decodeReplayPose(records, position + 13, records.readDoubleLE(position),
          records[position + 12], states[records.readUInt32LE(position + 8)]);
        if (point) result.push(point);
      }
      this.deleteById.run(id);
    }
    this.buffers.delete(key);
    return result;
  }

  public close(): void {
    this.buffers.clear();
    this.db.close();
  }
}
