import { encodeTelemetryWire } from '../../shared/domain/telemetry/telemetryWireCodec.js';
import type { ReplayTrajectoryData } from '../../shared/types/index.js';

/** Builds a fetch Response carrying an LMTL binary telemetry payload for component tests. */
export function telemetryResponse(trajectory: ReplayTrajectoryData): Response {
  const bytes = encodeTelemetryWire(trajectory);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return { ok: true, status: 200, arrayBuffer: () => Promise.resolve(buffer) } as unknown as Response;
}
