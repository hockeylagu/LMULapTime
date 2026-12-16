import { useEffect, useState, useSyncExternalStore } from 'react';
import type { CornerSegmentKind } from '../../../../shared/types/corners/cornerPasses.js';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { onSequenceMapsChanged } from '../../../api/cornerApi.js';
import { fetchSessionCornerPasses, fetchSessionSequencePasses } from '../../../api/replayApi.js';
import { indexCornerInsight, type CornerInsightIndex } from './cornerInsight.js';

/** The card's data for a session: its index, or why there is none, while it loads neither. */
export interface CornerInsightState {
  index: CornerInsightIndex | null;
  reason: string | null;
  loading: boolean;
  /** Retry a failed or unavailable load. */
  retry: () => void;
}

interface Loaded {
  cacheKey: string;
  generation: number;
  index: CornerInsightIndex | null;
  reason: string | null;
}

// Shared generation counter advanced on every map refresh so mounted consumers reload together.
let generation = 0;
const generationListeners = new Set<() => void>();
const subscribeGeneration = (listener: () => void) => {
  generationListeners.add(listener);
  return () => { generationListeners.delete(listener); };
};
const getGeneration = () => generation;

/** Subscribes a component to sequence-map regenerations so dependent hooks reload together. */
export function useSequenceMapGeneration(): number {
  return useSyncExternalStore(subscribeGeneration, getGeneration, getGeneration);
}

// Keep recent sessions' answers so lap, race and consistency views share one request per (session, kind).
const KEPT = 4;
let kept: Loaded[] = [];
const pending = new Map<string, Promise<Loaded>>();

const keyOf = (sessionId: string, kind: CornerSegmentKind) => `${sessionId}|${kind}`;
const keptFor = (sessionId: string | null | undefined, kind: CornerSegmentKind, gen: number): Loaded | null => {
  if (!sessionId) return null;
  const cacheKey = keyOf(sessionId, kind);
  return kept.find(entry => entry.cacheKey === cacheKey && entry.generation === gen) ?? null;
};

/** Read a cached all-car response if already loaded for this session, segment kind and generation. */
export function getCachedCornerInsightIndex(
  sessionId: string | null | undefined,
  kind: CornerSegmentKind = 'sequences',
): CornerInsightIndex | null {
  return keptFor(sessionId, kind, generation)?.index ?? null;
}

export function loadCornerInsightIndex(sessionId: string, kind: CornerSegmentKind = 'sequences'): Promise<Loaded> {
  const cacheKey = keyOf(sessionId, kind);
  const reqGen = generation;
  const existing = keptFor(sessionId, kind, reqGen);
  if (existing) return Promise.resolve(existing);
  const inFlight = pending.get(cacheKey);
  if (inFlight) return inFlight;
  const fetcher = kind === 'sequences' ? fetchSessionSequencePasses : fetchSessionCornerPasses;
  const request = fetcher(sessionId).then(
    (response): Loaded => {
      if (!response.available) return { cacheKey, generation: reqGen, index: null, reason: response.reason };
      const entry: Loaded = { cacheKey, generation: reqGen, index: indexCornerInsight(response), reason: null };
      if (reqGen === generation) {
        kept = [entry, ...kept.filter(other => other.cacheKey !== cacheKey)].slice(0, KEPT);
      }
      return entry;
    },
    (error: unknown): Loaded => ({
      cacheKey,
      generation: reqGen,
      index: null,
      reason: apiErrorMessage(error, 'Corner times are unavailable.'),
    }),
  ).finally(() => {
    if (pending.get(cacheKey) === request) pending.delete(cacheKey);
  });
  pending.set(cacheKey, request);
  return request;
}

/** Every car's passes through its class's turn sequences (or official turns), indexed and shared across views. */
export function useCornerInsightIndex(
  sessionId: string | null | undefined,
  kind: CornerSegmentKind = 'sequences',
): CornerInsightState {
  const gen = useSequenceMapGeneration();
  const [loaded, setLoaded] = useState<Loaded | null>(() => keptFor(sessionId, kind, gen));
  useEffect(() => {
    if (!sessionId || keptFor(sessionId, kind, gen)) return;
    let live = true;
    void loadCornerInsightIndex(sessionId, kind).then(entry => {
      if (live && entry.generation === generation) setLoaded(entry);
    });
    return () => { live = false; };
  }, [sessionId, kind, gen]);

  const cacheKey = sessionId ? keyOf(sessionId, kind) : null;
  const cached = keptFor(sessionId, kind, gen);
  const current = cached ?? (cacheKey && loaded?.cacheKey === cacheKey && loaded.generation === gen ? loaded : null);
  const retry = () => {
    if (!sessionId) return;
    const k = keyOf(sessionId, kind);
    kept = kept.filter(entry => entry.cacheKey !== k);
    setLoaded(null);
    void loadCornerInsightIndex(sessionId, kind).then(entry => {
      if (entry.generation === generation) setLoaded(entry);
    });
  };
  return {
    index: current?.index ?? null,
    reason: current?.reason ?? null,
    loading: Boolean(sessionId) && !current,
    retry,
  };
}

/** Forgets the kept answers and notifies mounted consumers: a scan or map regeneration may have rebuilt passes. */
export function forgetCornerInsightIndex(): void {
  generation += 1;
  kept = [];
  pending.clear();
  for (const listener of generationListeners) listener();
}

onSequenceMapsChanged(forgetCornerInsightIndex);
