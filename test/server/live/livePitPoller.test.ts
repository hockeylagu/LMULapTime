import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LivePitPoller, REPLAY_UNSAFE_CHECK_MS, PIT_POLL_TICK_MS, SLOW_PAUSE_MS } from '../../../server/live/livePitPoller.js';
import type { RestAnswer } from '../../../server/live/lmuPitRest.js';

const STATE = '/navigation/state';
const navState = (replay: boolean) => ({ state: { navigationState: 'NAV_EVENT', settingMode: replay ? 'SETTING_REPLAY_PLAYBACK' : 'SETTING_GRANDPRIX' } });

function setup(replay: boolean | null = false, answer: (path: string) => RestAnswer | null = () => null) {
  const paths: string[] = [];
  const get = vi.fn((path: string): Promise<RestAnswer> => {
    paths.push(path);
    const custom = answer(path);
    if (custom) return Promise.resolve(custom);
    if (path === STATE) {
      return Promise.resolve(replay === null ? { ok: false, reason: 'status' } : { ok: true, body: navState(replay) });
    }
    return Promise.resolve({ ok: true, body: {} });
  });
  const onUpdate = vi.fn();
  const onReplay = vi.fn();
  const onNavigation = vi.fn();
  const onPrivateSessions = vi.fn();
  const poller = new LivePitPoller({ get, onUpdate, onReplay, onNavigation, onPrivateSessions });
  return { poller, paths, get, onUpdate, onReplay, onNavigation, onPrivateSessions };
}

describe('LivePitPoller', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('asks nothing while off, then one request a second, the game state first', async () => {
    const t = setup();
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.get).not.toHaveBeenCalled();
    t.poller.setMode('track');
    await vi.advanceTimersByTimeAsync(10 * PIT_POLL_TICK_MS);
    expect(t.paths[0]).toBe(STATE);
    // VE, pit state and penalties come from shared memory: no standings read.
    expect(t.paths).not.toContain('/rest/watch/standings');
    expect(t.get.mock.calls.length).toBeLessThanOrEqual(11);
    expect(t.paths).toContain('/rest/garage/getVehicleCondition');
    t.poller.stop();
  });

  it('hands on each state check answered outside a replay, and none from a replay', async () => {
    const live = setup(false);
    live.poller.setMode('track');
    await vi.advanceTimersByTimeAsync(PIT_POLL_TICK_MS);
    expect(live.onNavigation).toHaveBeenCalledWith(navState(false));
    live.poller.stop();
    const replay = setup(true);
    replay.poller.setMode('track');
    await vi.advanceTimersByTimeAsync(20 * PIT_POLL_TICK_MS);
    expect(replay.onNavigation).not.toHaveBeenCalled();
    replay.poller.stop();
  });

  it('reads nothing but the state check while a replay plays, and says so', async () => {
    const t = setup(true);
    t.poller.setMode('track');
    await vi.advanceTimersByTimeAsync(40 * PIT_POLL_TICK_MS);
    expect(new Set(t.paths)).toEqual(new Set([STATE]));
    expect(t.onReplay).toHaveBeenCalledWith(true);
    t.poller.stop();
  });

  it('keeps the replay-safe reads while the state is unknown, but never getVehicleCondition', async () => {
    const t = setup(null);
    t.poller.setMode('track');
    await vi.advanceTimersByTimeAsync(60 * PIT_POLL_TICK_MS);
    expect(t.paths).toContain('/rest/garage/PitMenu/receivePitMenu');
    expect(t.paths).not.toContain('/rest/garage/getVehicleCondition');
    t.poller.stop();
  });

  it('checks for a replay right before every getVehicleCondition, and stops every read once one starts', async () => {
    let replay = false;
    const t = setup(false, path => (path === STATE ? { ok: true, body: navState(replay) } : null));
    t.poller.setMode('track');
    // The service asks for the condition after each line crossing; here every 10 s.
    for (let lap = 0; lap < 6; lap++) {
      t.poller.trigger('condition');
      await vi.advanceTimersByTimeAsync(10 * PIT_POLL_TICK_MS);
    }
    const condition = t.paths.map((path, i) => ({ path, i })).filter(({ path }) => path === '/rest/garage/getVehicleCondition');
    expect(condition.length).toBeGreaterThan(2);
    // Every one comes straight after a state check (one tick, under REPLAY_UNSAFE_CHECK_MS).
    for (const { i } of condition) expect(t.paths[i - 1]).toBe(STATE);
    expect(PIT_POLL_TICK_MS).toBeLessThan(REPLAY_UNSAFE_CHECK_MS);
    // The replay-safe garage reads go out without a check of their own.
    const menu = t.paths.map((path, i) => ({ path, i })).filter(({ path }) => path === '/rest/garage/PitMenu/receivePitMenu');
    expect(menu.some(({ i }) => t.paths[i - 1] !== STATE)).toBe(true);
    // A replay starts (from the main menu or a session's monitor): the next check sees it and nothing else is read.
    replay = true;
    await vi.advanceTimersByTimeAsync(11 * PIT_POLL_TICK_MS);
    const count = t.paths.length;
    await vi.advanceTimersByTimeAsync(30 * PIT_POLL_TICK_MS);
    expect(new Set(t.paths.slice(count))).toEqual(new Set([STATE]));
    expect(t.onReplay).toHaveBeenLastCalledWith(true);
    t.poller.stop();
  });

  it('reads private qualifying once a session, right after a state check, and again after an answer without it', async () => {
    const SETTINGS = '/rest/sessions';
    let body: unknown = {};
    const t = setup(false, path => (path === SETTINGS ? { ok: true, body } : null));
    t.poller.setMode('track', 'qualifying');
    await vi.advanceTimersByTimeAsync(20 * PIT_POLL_TICK_MS);
    expect(t.onPrivateSessions).not.toHaveBeenCalled();
    body = { SESSSET_private_qual: { currentValue: 1, stringValue: 'On' }, SESSSET_private_prac: { currentValue: 0 } };
    await vi.advanceTimersByTimeAsync(130 * PIT_POLL_TICK_MS);
    const reads = t.paths.map((path, i) => ({ path, i })).filter(({ path }) => path === SETTINGS);
    expect(reads).toHaveLength(2);
    for (const { i } of reads) expect(t.paths[i - 1]).toBe(STATE);
    expect(t.onPrivateSessions.mock.calls).toEqual([[{ qualifying: true, practice: false }]]);
    expect(t.onUpdate).not.toHaveBeenCalled();
    t.poller.setMode('track', 'race');
    await vi.advanceTimersByTimeAsync(20 * PIT_POLL_TICK_MS);
    expect(t.paths.filter(path => path === SETTINGS)).toHaveLength(3);
    t.poller.stop();
  });

  it('reads the event schedule in the garage only, each read right after its own state check, never while unknown', async () => {
    const SCHEDULE = '/rest/sessions/GetSessionsInfoForEvent';
    let answered = false;
    const t = setup(false, path => (path === SCHEDULE && answered ? { ok: true, body: { scheduledSessions: [{ name: 'RACE', lengthTime: 5 }] } } : null));
    t.poller.setMode('garage');
    await vi.advanceTimersByTimeAsync(70 * PIT_POLL_TICK_MS);
    // An answer it cannot read is asked again a minute later; a good one only once while a session stays loaded.
    const reads = t.paths.map((path, i) => ({ path, i })).filter(({ path }) => path === SCHEDULE);
    expect(reads.length).toBe(2);
    for (const { i } of reads) expect(t.paths[i - 1]).toBe(STATE);
    answered = true;
    await vi.advanceTimersByTimeAsync(60 * PIT_POLL_TICK_MS);
    t.poller.setMode('track');
    t.poller.setMode('garage');
    await vi.advanceTimersByTimeAsync(130 * PIT_POLL_TICK_MS);
    expect(t.paths.filter(path => path === SCHEDULE)).toHaveLength(3);
    // The session unloads (off): the next one reads it again.
    t.poller.setMode('off');
    t.poller.setMode('garage');
    await vi.advanceTimersByTimeAsync(20 * PIT_POLL_TICK_MS);
    expect(t.paths.filter(path => path === SCHEDULE)).toHaveLength(4);
    t.poller.stop();
    const unknown = setup(null);
    unknown.poller.setMode('garage');
    await vi.advanceTimersByTimeAsync(70 * PIT_POLL_TICK_MS);
    expect(unknown.paths).not.toContain(SCHEDULE);
    unknown.poller.stop();
  });

  it('reads the stop estimate and the MFD often only while the pit is in play', async () => {
    const ESTIMATE = '/rest/strategy/pitstop-estimate';
    const MENU = '/rest/garage/PitMenu/receivePitMenu';
    const t = setup(false);
    t.poller.setMode('track');
    await vi.advanceTimersByTimeAsync(120 * PIT_POLL_TICK_MS);
    const count = (path: string) => t.paths.filter(item => item === path).length;
    expect(count(ESTIMATE)).toBeLessThanOrEqual(3);
    expect(count(MENU)).toBeLessThanOrEqual(5);
    const before = { estimate: count(ESTIMATE), menu: count(MENU) };
    t.poller.setPitActive(true);
    await vi.advanceTimersByTimeAsync(3 * PIT_POLL_TICK_MS);
    expect(count(ESTIMATE)).toBe(before.estimate + 1);
    expect(count(MENU)).toBe(before.menu + 1);
    await vi.advanceTimersByTimeAsync(60 * PIT_POLL_TICK_MS);
    expect(count(ESTIMATE)).toBeGreaterThanOrEqual(before.estimate + 5);
    t.poller.stop();
  });

  it('reads the stop estimate again right after the MFD changes', async () => {
    const ESTIMATE = '/rest/strategy/pitstop-estimate';
    const MENU = '/rest/garage/PitMenu/receivePitMenu';
    let target = 100;
    const line = () => [{ name: 'VIRTUAL ENERGY:', currentSetting: 0, settings: [{ text: `${target}% 12 laps` }] }];
    const t = setup(false, path => (path === MENU ? { ok: true, body: line() } : null));
    t.poller.setMode('track');
    const count = (path: string) => t.paths.filter(item => item === path).length;
    // An unchanged MFD brings nothing forward: the estimate stays at once a minute.
    await vi.advanceTimersByTimeAsync(120 * PIT_POLL_TICK_MS);
    expect(count(ESTIMATE)).toBeLessThanOrEqual(3);
    // Changed right after a regular estimate read, so the next regular one is a minute away.
    const regular = count(ESTIMATE);
    while (count(ESTIMATE) === regular) await vi.advanceTimersByTimeAsync(PIT_POLL_TICK_MS);
    target = 20;
    const menus = count(MENU);
    while (count(MENU) === menus) await vi.advanceTimersByTimeAsync(PIT_POLL_TICK_MS);
    const estimates = count(ESTIMATE);
    await vi.advanceTimersByTimeAsync(3 * PIT_POLL_TICK_MS);
    expect(count(ESTIMATE)).toBe(estimates + 1);
    t.poller.stop();
  });

  it('reads the condition and the tyre screen when triggered, and the pit rules once per loaded session', async () => {
    const CONDITION = '/rest/garage/getVehicleCondition';
    const TYRES = '/rest/garage/UIScreen/TireManagement';
    const RULES = '/rest/garage/UIScreen/RepairAndRefuel';
    const t = setup(false, path => (path === RULES ? { ok: true, body: { pitStopTimes: { times: {} } } } : null));
    t.poller.setMode('track');
    await vi.advanceTimersByTimeAsync(240 * PIT_POLL_TICK_MS);
    const count = (path: string) => t.paths.filter(item => item === path).length;
    // Without a trigger: the condition once on the way out, the pit rules once.
    expect(count(CONDITION)).toBe(1);
    expect(count(RULES)).toBe(1);
    const tyres = count(TYRES);
    t.poller.trigger('condition');
    t.poller.trigger('tireManagement');
    await vi.advanceTimersByTimeAsync(4 * PIT_POLL_TICK_MS);
    expect(count(CONDITION)).toBe(2);
    expect(count(TYRES)).toBe(tyres + 1);
    t.poller.stop();
  });

  it('reads the garage set in the garage, and pauses everything for 10 s after a slow answer', async () => {
    let slow = true;
    const t = setup(false, path => (path === '/rest/garage/getPlayerGarageData' && slow ? { ok: false, reason: 'timeout' } : null));
    t.poller.setMode('garage');
    await vi.advanceTimersByTimeAsync(3 * PIT_POLL_TICK_MS);
    expect(t.paths).toContain('/rest/garage/getPlayerGarageData');
    slow = false;
    const count = t.paths.length;
    // The slow answer came at 1 s: nothing until 11 s.
    await vi.advanceTimersByTimeAsync(SLOW_PAUSE_MS - 3 * PIT_POLL_TICK_MS);
    expect(t.paths.length).toBe(count);
    await vi.advanceTimersByTimeAsync(3 * PIT_POLL_TICK_MS);
    expect(t.paths.length).toBeGreaterThan(count);
    t.poller.stop();
  });

  it('reads the garage load every 2 s and the tyres every 5 s, and keeps the answer in flight when the car leaves', async () => {
    const t = setup();
    t.poller.setMode('garage', 'race');
    await vi.advanceTimersByTimeAsync(20 * PIT_POLL_TICK_MS);
    const count = (path: string) => t.paths.filter(read => read === path).length;
    expect(count('/rest/garage/getPlayerGarageData')).toBeGreaterThanOrEqual(6);
    expect(count('/rest/garage/UIScreen/TireManagement')).toBeGreaterThanOrEqual(3);
    // At most one read a second.
    expect(t.paths.length).toBeLessThanOrEqual(21);
    t.poller.stop();

    // The garage answer arrives after the car has left: it is still the load it went out with.
    const garage = { VM_VIRTUAL_ENERGY: { stringValue: '85% (17.4 laps)' }, VM_FUEL_LEVEL: { stringValue: '0.90' } };
    let release: ((answer: RestAnswer) => void) | null = null;
    const onUpdate = vi.fn();
    const poller = new LivePitPoller({ onUpdate, onReplay: vi.fn(), get: (path: string) => path === '/rest/garage/getPlayerGarageData'
      ? new Promise<RestAnswer>(resolve => { release = resolve; })
      : Promise.resolve(path === STATE ? { ok: true, body: navState(false) } : { ok: true, body: {} }) });
    poller.setMode('garage', 'race');
    await vi.advanceTimersByTimeAsync(2 * PIT_POLL_TICK_MS);
    poller.setMode('track', 'race');
    release!({ ok: true, body: garage });
    await vi.advanceTimersByTimeAsync(0);
    expect(onUpdate).toHaveBeenCalledWith({ type: 'garage', veStart: 85, fuelStart: null, fuelRatio: 0.9 });
    // Another session's answer is not this one's.
    onUpdate.mockClear();
    poller.setMode('garage', 'race');
    await vi.advanceTimersByTimeAsync(2 * PIT_POLL_TICK_MS);
    poller.setMode('garage', 'qualifying');
    release!({ ok: true, body: garage });
    await vi.advanceTimersByTimeAsync(0);
    expect(onUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'garage' }));
    poller.stop();
  });
});
