import { fetchJson } from './apiClient.js';
import type { SessionRadioCall, SessionStrategy } from '../../shared/types/index.js';
import type { LiveRaceStrategies } from '../../shared/types/liveStrategy.js';
import type { SessionSetups } from '../../shared/types/cars/carSetup.js';

export interface SessionStrategyResult {
  strategy: SessionStrategy;
  /** The plan the live dashboard showed before the start; null when the race was not recorded live. */
  plan: LiveRaceStrategies | null;
}

/** What the session measured for the strategy, from the player's native telemetry, and its plan; null without telemetry. */
export async function fetchSessionStrategy(sessionId: string, signal?: AbortSignal): Promise<SessionStrategyResult | null> {
  const response = await fetchJson<{ strategy: SessionStrategy | null; plan?: LiveRaceStrategies | null }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/strategy`, { signal });
  return response.strategy ? { strategy: response.strategy, plan: response.plan ?? null } : null;
}

/** The setup the player's car left the garage with, from the session's native telemetry, and how every other run differed. */
export function fetchSessionSetups(sessionId: string, signal?: AbortSignal): Promise<SessionSetups> {
  return fetchJson<SessionSetups>(`/api/sessions/${encodeURIComponent(sessionId)}/setups`, { signal });
}

/** The radio calls of the session's live recordings, in game-time order; empty when none was recorded live. */
export async function fetchSessionRadio(sessionId: string, signal?: AbortSignal): Promise<SessionRadioCall[]> {
  const response = await fetchJson<{ calls: SessionRadioCall[] }>(`/api/sessions/${encodeURIComponent(sessionId)}/radio`, { signal });
  return response.calls;
}
