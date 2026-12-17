/**
 * Bounded in-memory LRU cache of serialized lap telemetry JSON payloads.
 * Callers include every invalidation revision in the key so stale entries are never served.
 */
export class LapTelemetryCache {
  private readonly entries = new Map<string, Buffer>();
  private totalBytes = 0;

  public constructor(
    private readonly maxEntries = 8,
    private readonly maxBytes = 64 * 1024 * 1024,
  ) {}

  public get(key: string): Buffer | undefined {
    const existing = this.entries.get(key);
    if (!existing) return undefined;
    // Refresh recency in Map iteration order.
    this.entries.delete(key);
    this.entries.set(key, existing);
    return existing;
  }

  public set(key: string, payload: Buffer): void {
    if (payload.byteLength > this.maxBytes) return;
    const previous = this.entries.get(key);
    if (previous) {
      this.totalBytes -= previous.byteLength;
      this.entries.delete(key);
    }
    this.entries.set(key, payload);
    this.totalBytes += payload.byteLength;
    while (this.entries.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest) this.totalBytes -= oldest.byteLength;
    }
  }

  public clear(): void {
    this.entries.clear();
    this.totalBytes = 0;
  }
}
