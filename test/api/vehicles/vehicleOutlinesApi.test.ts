import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/api/apiClient.js', () => ({ fetchJson: vi.fn() }));

import { fetchJson } from '../../../src/api/apiClient.js';
import {
  OUTLINE_RETRY_COOLDOWN_MS, fetchVehicleOutlines, getCachedVehicleOutlines, readCarOutline, setCachedVehicleOutlines, setVehicleOutlineSource,
} from '../../../src/api/vehicles/vehicleOutlinesApi.js';

const mocked = vi.mocked(fetchJson);
const OUTLINE = '<svg viewBox="-2600 -1400 5200 1420" fill="none" stroke="currentColor" stroke-linejoin="round">'
  + '<path d="M-2400 0L2400 0L2400 -1000Z" stroke-width="1.6" vector-effect="non-scaling-stroke"/><path d="M0 0L0 -500"/></svg>';

describe('readCarOutline', () => {
  it('reads the paths and stroke settings of an outline', () => {
    expect(readCarOutline(OUTLINE)).toEqual({
      viewBox: '-2600 -1400 5200 1420', strokeWidth: undefined, strokeLinecap: undefined, strokeLinejoin: 'round',
      paths: [{ d: 'M-2400 0L2400 0L2400 -1000Z', strokeWidth: '1.6', nonScaling: true }, { d: 'M0 0L0 -500', strokeWidth: undefined, nonScaling: false }],
    });
  });

  it.each([
    ['markup beside the paths', OUTLINE.replace('</svg>', '<script>alert(1)</script></svg>')],
    ['an event attribute', OUTLINE.replace('<path d=', '<path onload="x" d=')],
    ['a curve', OUTLINE.replace('L2400 0', 'C1 1 2 2 3 3')],
    ['another viewBox', OUTLINE.replace('5200 1420', '100 100')],
    ['a fill', OUTLINE.replace('fill="none"', 'fill="red"')],
    ['not text', 42],
  ])('refuses %s', (_name, svg) => {
    expect(readCarOutline(svg)).toBeNull();
  });
});

describe('vehicleOutlinesApi', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    mocked.mockReset();
    setCachedVehicleOutlines(null);
  });
  afterEach(() => vi.useRealTimers());

  it('fetches once, keeps the valid outlines and drops the rest', async () => {
    mocked.mockResolvedValue({ packageRevision: 'r', outlines: { 'gt3-a': OUTLINE, 'gt3-b': '<svg><script/></svg>' } });
    const [a, b] = await Promise.all([fetchVehicleOutlines(), fetchVehicleOutlines()]);
    expect(Object.keys(a ?? {})).toEqual(['gt3-a']);
    expect(b).toBe(a);
    await fetchVehicleOutlines();
    expect(mocked).toHaveBeenCalledTimes(1);
    expect(mocked).toHaveBeenCalledWith('/api/data-plugin/vehicles/outlines');
    expect(getCachedVehicleOutlines()).toBe(a);
  });

  it('remembers a failure, then retries after the cool-down', async () => {
    mocked.mockRejectedValueOnce(new Error('down'));
    expect(await fetchVehicleOutlines()).toBeNull();
    expect(await fetchVehicleOutlines()).toBeNull();
    expect(mocked).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(OUTLINE_RETRY_COOLDOWN_MS + 1);
    mocked.mockResolvedValueOnce({ packageRevision: 'r', outlines: {} });
    expect(await fetchVehicleOutlines()).toEqual({});
    expect(mocked).toHaveBeenCalledTimes(2);
  });

  it('drops the outlines when the server or package changes', async () => {
    setVehicleOutlineSource('a:1');
    setCachedVehicleOutlines({});
    setVehicleOutlineSource('a:1');
    expect(getCachedVehicleOutlines()).toEqual({});
    setVehicleOutlineSource('a:2');
    expect(getCachedVehicleOutlines()).toBeNull();
  });
});
