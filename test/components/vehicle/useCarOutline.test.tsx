import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { readCarOutline, setCachedVehicleOutlines } from '../../../src/api/vehicles/vehicleOutlinesApi.js';
import { useCarOutline } from '../../../src/components/vehicle/useCarOutline.js';

const OUTLINE = '<svg viewBox="-2600 -1400 5200 1420" fill="none" stroke="currentColor"><path d="M-2400 0L2400 0"/></svg>';
const BMW = { carClass: 'GT3', model: 'BMW M4 LMGT3' };

function mockOutlines(response: () => Promise<unknown>) {
  const fetchMock = vi.fn((_path: string) => response());
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('useCarOutline', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('finds a car\'s outline by its class and model', () => {
    setCachedVehicleOutlines({ 'gt3-bmw-m4-lmgt3': readCarOutline(OUTLINE)! });
    expect(renderHook(() => useCarOutline(BMW)).result.current?.paths).toHaveLength(1);
    expect(renderHook(() => useCarOutline({ carClass: 'Hyper', model: 'BMW M4 LMGT3' })).result.current).toBeNull();
  });

  it('loads the outlines once and draws nothing when the request fails', async () => {
    setCachedVehicleOutlines(null);
    const fetchMock = mockOutlines(() => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: 'down' }) }));
    const { result } = renderHook(() => useCarOutline(BMW));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/data-plugin/vehicles/outlines');
    expect(result.current).toBeNull();
  });

  it('draws a fetched outline', async () => {
    setCachedVehicleOutlines(null);
    mockOutlines(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ packageRevision: 'r', outlines: { 'gt3-bmw-m4-lmgt3': OUTLINE } }) }));
    const { result } = renderHook(() => useCarOutline(BMW));
    await waitFor(() => expect(result.current?.paths[0].d).toBe('M-2400 0L2400 0'));
  });
});
