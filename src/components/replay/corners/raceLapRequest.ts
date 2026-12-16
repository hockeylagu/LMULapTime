import { fetchSessionTelemetry } from '../../../api/replayApi.js';
import { trajectoryResolutionQuery } from '../telemetry/telemetryResolution.js';

interface Request {
  controller: AbortController;
  data: ReturnType<typeof fetchSessionTelemetry>;
  readers: number;
}

const active = new Map<string, Request>();

/** Keep a lap only while cockpit or Technique is using it. Each reader owns its cancellation. */
export function readRaceLap(sessionId: string, driverOrdinal: number, lapOrdinal: number, signal: AbortSignal) {
  const key = JSON.stringify([sessionId, driverOrdinal, lapOrdinal]);
  let pending = active.get(key);
  if (!pending) {
    const controller = new AbortController();
    const data = fetchSessionTelemetry(sessionId, {
      driverOrdinal, lapOrdinal, source: 'vcr', resolutionQuery: trajectoryResolutionQuery('standard'),
    }, { signal: controller.signal });
    pending = { controller, data, readers: 0 };
    active.set(key, pending);
    void data.catch(() => {
      if (active.get(key) === pending) active.delete(key);
    });
  }
  const request = pending;
  request.readers++;
  signal.addEventListener('abort', () => {
    if (--request.readers > 0) return;
    if (active.get(key) === request) active.delete(key);
    request.controller.abort();
  }, { once: true });
  return request.data;
}
