import { describe, expect, it } from 'vitest';
import { LapTelemetryCache } from '../../../server/replay/lapTelemetryCache.js';

describe('LapTelemetryCache', () => {
  it('caches payloads, refreshes recency on get, and evicts by entry count and byte budget', () => {
    const cache = new LapTelemetryCache(2, 10);
    const a = Buffer.from('aaaa');
    const b = Buffer.from('bbbb');
    const c = Buffer.from('cccc');

    cache.set('a', a);
    cache.set('b', b);
    expect(cache.get('a')).toBe(a); // 'a' is now most recent, 'b' is oldest
    cache.set('c', c); // exceeds maxEntries=2 -> evicts 'b'
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(a);
    expect(cache.get('c')).toBe(c);

    // Byte budget eviction: 'd' (7 bytes) + 'c' (4 bytes) > 10 -> evicts 'a' then 'c'
    const d = Buffer.from('ddddddd');
    cache.set('d', d);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBeUndefined();
    expect(cache.get('d')).toBe(d);

    // Oversized payload is skipped without clearing existing entries
    cache.set('huge', Buffer.alloc(11));
    expect(cache.get('huge')).toBeUndefined();
    expect(cache.get('d')).toBe(d);
  });
});
