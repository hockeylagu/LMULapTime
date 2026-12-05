import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSessionReplay, lastSessionReplay, raceOverview, sessionTelemetryPath } from '../../src/api/replayApi.js';
import type { SessionReplay } from '../../shared/types/index.js';

describe('session telemetry API paths', () => {
  it('identifies a session and driver/lap ordinals without exposing recording identity', () => {
    expect(sessionTelemetryPath('session / 7', {
      driverOrdinal: 2,
      lapOrdinal: 5,
      resolutionQuery: 'pointSpacingM=2',
      source: 'vcr',
    })).toBe('/api/sessions/session%20%2F%207/drivers/2/laps/5/telemetry?pointSpacingM=2&source=vcr');
  });
});

const respond = (body: unknown, ok = true) => vi.fn(async () => new Response(JSON.stringify(body), {status: ok ? 200 : 500, headers: {'Content-Type': 'application/json'}}));

const signal = () => new AbortController().signal;

/** A fetch that answers only when its returned `answer` is called, and rejects as fetch does once its signal aborts. */
const held = () => {
  let answer: (() => void) | undefined;
  const fetching = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
    answer = () => resolve(new Response(JSON.stringify({replayName: 'A.Vcr'}), {headers: {'Content-Type': 'application/json'}}));
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
  return {fetching, answer: () => answer?.()};
};

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

describe('session replay', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('asks once per session, keeps the last one, and asks again after a failure', async () => {
    const failing = respond({error: 'No replay'}, false);
    vi.stubGlobal('fetch', failing);
    await expect(fetchSessionReplay('overview-a', signal())).rejects.toThrow();
    expect(lastSessionReplay('overview-a')).toBeNull();
    const fetching = respond({replayName: 'A.Vcr'});
    vi.stubGlobal('fetch', fetching);
    const first = fetchSessionReplay('overview-a', signal()), second = fetchSessionReplay('overview-a', signal());
    await expect(first).resolves.toEqual({replayName: 'A.Vcr'});
    await expect(second).resolves.toEqual({replayName: 'A.Vcr'});
    expect(lastSessionReplay('overview-a')).toEqual({replayName: 'A.Vcr'});
    expect(fetching).toHaveBeenCalledOnce();
    expect(lastSessionReplay('overview-b')).toBeNull();
  });

  it('stops the request once every caller stopped waiting, and keeps it for a caller taking over', async () => {
    const stopped = held();
    vi.stubGlobal('fetch', stopped.fetching);
    const leaving = new AbortController(), wait = fetchSessionReplay('overview-c', leaving.signal);
    leaving.abort();
    await expect(wait).rejects.toThrow();
    await nextTask();
    const request = stopped.fetching.mock.calls[0][1]!;
    expect(request.signal?.aborted).toBe(true);

    const handed = held();
    vi.stubGlobal('fetch', handed.fetching);
    const ahead = new AbortController();
    void fetchSessionReplay('overview-d', ahead.signal).catch(() => {});
    // The lap view's ask stops as the race view asks, in the same render: the request goes on.
    ahead.abort();
    const race = fetchSessionReplay('overview-d', signal());
    await nextTask();
    handed.answer();
    await expect(race).resolves.toEqual({replayName: 'A.Vcr'});
    expect(handed.fetching).toHaveBeenCalledOnce();
  });
});

describe('the race overview of a session replay', () => {
  it('takes the competitors and the weather from the replay beside its race timeline, once per replay', () => {
    const replay = {
      filename: 'R1.Vcr', sessionType: 'Race', trackVenue: 'Le Mans', trackCourse: 'Full', sceneDesc: 'LEMANS', sessionStartMinute: 900,
      cloudCover: [[0, 0.5]], cloudField: null, timeSliceCount: 0, totalEvents: 0, durationSec: 10, filePath: '', fileSizeBytes: 0, mtimeMs: 0,
      drivers: [{ slot: 1, name: 'Car', carClass: 'GT3', retired: 'DNF' }, { slot: 2, name: 'Pace', carClass: 'Safety Car' }, { name: 'No slot' }],
      race: { startSec: 0, endSec: 10, windowSec: 60, layoutKey: 'sarthe_full', laps: [], runningOrder: [], events: [] },
    } as unknown as SessionReplay;
    const overview = raceOverview(replay);
    expect(overview).toMatchObject({ replayName: 'R1.Vcr', sessionType: 'Race', windowSec: 60, layoutKey: 'sarthe_full',
      daylight: { sessionStartMinute: 900, cloudCover: [[0, 0.5]], cloudField: null, cloudVariants: null } });
    expect(overview.cars.map(car => [car.name, car.retired])).toEqual([['Car', 'DNF']]);
    expect(raceOverview(replay)).toBe(overview);
  });
});