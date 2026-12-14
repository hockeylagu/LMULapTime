// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchJson } from '../../src/api/apiClient.js';
import {
  anonymizeDateString,
  anonymizeDriverName,
  anonymizePath,
  anonymizePayload,
  anonymizeTimestamp,
  deanonymizeUrl,
  isDemoMode,
  setDemoPlayerName,
} from '../../src/api/anonymizeData.js';

describe('anonymizeData', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('limits anonymization to explicit demo URLs even after a previous demo visit', () => {
    window.localStorage.setItem('lmu_demo_mode', 'true');
    window.history.replaceState(null, '', '/settings');
    expect(isDemoMode()).toBe(false);
    window.history.replaceState(null, '', '/live?demo=1');
    expect(isDemoMode()).toBe(true);
    window.history.replaceState(null, '', '/settings');
    expect(isDemoMode()).toBe(false);
  });

  it.each(['/?demo=1', '/?anonymize=true', '/live?other=1&demo=1'])('recognizes explicit demo URL %s', url => {
    window.history.replaceState(null, '', url);
    expect(isDemoMode()).toBe(true);
  });

  it.each(['/?demo=false', '/?demo=0', '/?demo=1oops', '/?demo=true-no'])('does not enable demo for %s', url => {
    window.history.replaceState(null, '', url);
    expect(isDemoMode()).toBe(false);
  });

  it('returns the detected profile name on normal requests after leaving the demo', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(async () =>
      new Response(JSON.stringify({ playerName: 'Jordan Taylor' }), { status: 200 }),
    ));
    window.history.replaceState(null, '', '/live?demo=1');
    await expect(fetchJson('/api/status')).resolves.toEqual({ playerName: 'Ricky Bobby' });
    window.history.replaceState(null, '', '/settings');
    await expect(fetchJson('/api/status')).resolves.toEqual({ playerName: 'Jordan Taylor' });
  });

  it('anonymizes player driver name to Ricky Bobby', () => {
    setDemoPlayerName('Jordan Taylor');
    expect(anonymizeDriverName('Jordan Taylor')).toBe('Ricky Bobby');
  });

  it('anonymizes opponent names deterministically', () => {
    const anon1 = anonymizeDriverName('Fast Rival');
    const anon2 = anonymizeDriverName('Fast Rival');
    expect(anon1).toBe(anon2);
    expect(anon1).not.toBe('Fast Rival');
  });

  it('masks user filesystem paths to standard Steam installation paths', () => {
    const raw = 'C:\\Users\\PlayerOne\\AppData\\Local\\LMU\\UserData\\Replays';
    const masked = anonymizePath(raw);
    expect(masked).toContain('Steam\\steamapps\\common\\Le Mans Ultimate');
    expect(masked).not.toContain('PlayerOne');
  });

  it('deeply anonymizes payload objects and arrays', () => {
    const payload = {
      playerName: 'Jordan Taylor',
      resultsDir: 'C:\\Users\\PlayerOne\\UserData\\LOG\\Results',
      drivers: [
        { name: 'Jordan Taylor', carType: 'Ferrari 488 GTE' },
        { name: 'Casey Morgan', carType: 'Duqueine D09' },
      ],
    };
    const anonymized = anonymizePayload(payload);
    expect(anonymized.playerName).toBe('Ricky Bobby');
    expect(anonymized.resultsDir).not.toContain('PlayerOne');
    expect(anonymized.drivers[0].name).toBe('Ricky Bobby');
    expect(anonymized.drivers[1].name).not.toBe('Casey Morgan');
  });

  it('deanonymizes outgoing URLs for the server', () => {
    setDemoPlayerName('Jordan Taylor');
    window.history.replaceState(null, '', '/?demo=1');
    const url = '/api/replays/x.Vcr/trajectory?driverName=Ricky%20Bobby&lap=8';
    expect(deanonymizeUrl(url)).toContain('Jordan%20Taylor');
  });

  it('assigns unique fictional names without collisions across a full grid', () => {
    const names = new Set<string>();
    for (let i = 0; i < 65; i++) {
      names.add(anonymizeDriverName(`Real Grid Driver ${i}`));
    }
    expect(names.size).toBe(65);
  });

  it('shifts timestamps and formatted date strings consistently', () => {
    const rawTime = '2026/09/30 23:01:38';
    const shiftedTime = anonymizeDateString(rawTime);
    expect(shiftedTime).not.toBe(rawTime);
    expect(shiftedTime).toMatch(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/);

    const rawDay = '2026/12/05';
    const shiftedDay = anonymizeDateString(rawDay);
    expect(shiftedDay).not.toBe(rawDay);
    expect(shiftedDay).toMatch(/^\d{4}\/\d{2}\/\d{2}$/);

    const rawSec = 1_790_809_298;
    const shiftedSec = anonymizeTimestamp(rawSec);
    expect(shiftedSec).toBeLessThan(rawSec);
    expect(anonymizeTimestamp(rawSec * 1000)).toBe(shiftedSec * 1000);
  });

  it('anonymizes incidents, server details, split numbers, and embedded dates in payloads', () => {
    setDemoPlayerName('Jordan Taylor');
    const payload = {
      timeString: '2026/09/30 23:01:38',
      timestamp: 1_790_809_298_000,
      bestLapDriver: 'Fast Rival',
      settings: { serverName: 'Private League Server #4' },
      matchingReplayFile: { name: 'keep-me.Vcr', splitNo: 1 },
      todayActivity: { sessionDay: '2026/12/05', sessionsCount: 3, lapsCount: 20, distanceKm: 100 },
      globalFacts: [{ id: 'busiest_day', label: 'Busiest track day', sublabel: '2026/11/14', value: '50', title: '2026/11/14 · 4 sessions' }],
      incidents: [{ description: 'Jordan Taylor(6) reported contact with Casey Morgan(14)', otherVehicle: 'Casey Morgan(14)' }],
    };

    const anon = anonymizePayload(payload);
    expect(anon.timeString).not.toBe(payload.timeString);
    expect(anon.timestamp).not.toBe(payload.timestamp);
    expect(anon.bestLapDriver).not.toBe('Fast Rival');
    expect(anon.settings.serverName).toBe('LMU Online Server');
    expect(anon.matchingReplayFile.name).toBe('keep-me.Vcr');
    expect(anon.matchingReplayFile.splitNo).not.toBe(1);
    expect(anon.todayActivity.sessionDay).not.toBe('2026/12/05');
    expect(anon.globalFacts[0].sublabel).not.toBe('2026/11/14');
    expect(anon.globalFacts[0].title).not.toContain('2026/11/14');
    expect(anon.incidents[0].description).toContain('Ricky Bobby(6)');
    expect(anon.incidents[0].description).not.toContain('Jordan Taylor');
    expect(anon.incidents[0].description).not.toContain('Casey Morgan');
    expect(anon.incidents[0].otherVehicle).not.toContain('Casey Morgan');
  });
});
