import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { LIVE_HEARTBEAT_MS, LIVE_STREAM_EVENTS } from '../../shared/types/live.js';
import type { LivePedalBatch, LiveRadioCallEvent, LiveRadioPageOutcome, LiveSettings, LiveSnapshot, LiveTiming } from '../../shared/types/live.js';
import { fetchJson, postJson } from './apiClient.js';

/** No message (heartbeats included) for this long means the connection is dead even if the browser has not noticed. */
export const LIVE_SILENCE_MS = LIVE_HEARTBEAT_MS * 2.5;
/** After a lost stream, how long before the page opens it again (and again, until the server answers). */
export const LIVE_RETRY_MS = 2000;

export type LiveConnection = 'connecting' | 'live' | 'disconnected';

export interface LiveStreamOptions {
  /**
   * Called for every pedal batch (20-30 a second). Deliberately not React state: the caller keeps the samples in a
   * buffer it draws from. Read through a ref, so a new function each render is fine.
   */
  onPedals?: (batch: LivePedalBatch) => void;
  /** Called for each radio call the server sends; read through a ref like `onPedals`. */
  onCall?: (call: LiveRadioCallEvent) => void;
}

export interface LiveStreamState {
  /** The latest snapshot; null until the first one arrives. */
  snapshot: LiveSnapshot | null;
  connection: LiveConnection;
  /** The current-lap progress (about 5 Hz). A store, not state: only the parts that read it render again. */
  timing: LiveTimingStore;
}

/** Holds the latest `timing` event for `useLiveTiming`, so 5 Hz updates do not render the whole page. */
export class LiveTimingStore {
  private value: LiveTiming | null = null;
  private readonly listeners = new Set<() => void>();

  public get = (): LiveTiming | null => this.value;

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  public set(next: LiveTiming | null): void {
    if (next === this.value) return;
    this.value = next;
    this.listeners.forEach((listener) => listener());
  }
}

/** The latest timing, or null while off track or before the first event. Renders the caller on every update. */
export function useLiveTiming(store: LiveTimingStore): LiveTiming | null {
  return useSyncExternalStore(store.subscribe, store.get);
}

function parse(event: Event): unknown {
  try { return JSON.parse((event as MessageEvent<string>).data); } catch { return null; }
}

/**
 * Owns the one EventSource of the live page. The browser reconnects by itself; the server sends a snapshot on every
 * connect, which replaces the state. Closes on unmount.
 */
export function useLiveStream(options: LiveStreamOptions = {}): LiveStreamState {
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const [connection, setConnection] = useState<LiveConnection>('connecting');
  const [timing] = useState(() => new LiveTimingStore());
  const pedals = useEffectEvent((batch: LivePedalBatch) => options.onPedals?.(batch));
  const radioCall = useEffectEvent((call: LiveRadioCallEvent) => options.onCall?.(call));

  useEffect(() => {
    let source: EventSource | null = null;
    let silence: ReturnType<typeof setTimeout> | undefined;
    let lastHeardAt = Date.now();
    let retry: ReturnType<typeof setTimeout> | undefined;
    // A lost stream (server restart, proxy error, silence) is closed and opened again until the server answers:
    // EventSource gives up by itself on an error status, and the page must recover mid-session without a reload.
    const lost = () => {
      clearTimeout(silence);
      silence = undefined;
      timing.set(null);
      setConnection('disconnected');
      source?.close();
      clearTimeout(retry);
      retry = setTimeout(connect, LIVE_RETRY_MS);
    };
    const checkSilence = () => {
      const remaining = LIVE_SILENCE_MS - (Date.now() - lastHeardAt);
      if (remaining <= 0) lost();
      else silence = setTimeout(checkSilence, remaining);
    };
    const heard = () => {
      lastHeardAt = Date.now();
      silence ??= setTimeout(checkSilence, LIVE_SILENCE_MS);
    };
    function connect(): void {
      source?.close();
      const next = new EventSource('/api/live/stream');
      source = next;
      heard();
      next.addEventListener(LIVE_STREAM_EVENTS.snapshot, (event) => {
        const received = parse(event) as LiveSnapshot | null;
        if (!received) return;
        heard();
        // Timing is only sent on track; whatever was left from before must not show on another screen.
        if (received.lifecycle !== 'driving') timing.set(null);
        setSnapshot(received);
        setConnection('live');
      });
      next.addEventListener(LIVE_STREAM_EVENTS.timing, (event) => {
        const value = parse(event) as LiveTiming | null;
        if (!value) return;
        heard();
        timing.set(value);
      });
      next.addEventListener(LIVE_STREAM_EVENTS.pedals, (event) => {
        const batch = parse(event) as LivePedalBatch | null;
        if (!batch) return;
        heard();
        pedals(batch);
      });
      next.addEventListener(LIVE_STREAM_EVENTS.call, (event) => {
        const call = parse(event) as LiveRadioCallEvent | null;
        if (!call) return;
        heard();
        radioCall(call);
      });
      next.addEventListener(LIVE_STREAM_EVENTS.heartbeat, heard);
      next.addEventListener('error', lost);
    }
    connect();
    return () => {
      clearTimeout(silence);
      clearTimeout(retry);
      source?.close();
    };
  }, [timing]);

  return { snapshot, connection, timing };
}

export function fetchLiveSettings(signal?: AbortSignal): Promise<LiveSettings> {
  return fetchJson<LiveSettings>('/api/live/settings', { signal });
}

/** Tells the server what became of a radio call; best effort, the log keeps `sent` when it fails. */
export function reportLiveCall(id: number, outcome: LiveRadioPageOutcome): void {
  postJson(`/api/live/calls/${id}/outcome`, { outcome }).catch(() => { /* The call stays logged as sent. */ });
}

/** Tells the server this page's radio can speak, so the calls no page could say come again; best effort. */
export function reportRadioReady(): void {
  postJson('/api/live/calls/ready', {}).catch(() => { /* The calls come with the next page that connects. */ });
}

export function saveLiveSettings(settings: Partial<LiveSettings>, signal?: AbortSignal): Promise<LiveSettings> {
  return postJson<LiveSettings>('/api/live/settings', settings, { signal });
}
