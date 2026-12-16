import type { ComparableLap, ReferenceLaptimeEntry } from '../../shared/types/index.js';
import { fetchJson } from './apiClient.js';

/** A page of `GET /api/laps`: the laps that match the query, and what the comparison needs around them. */
export interface ComparableLapsPage {
  laps: ComparableLap[];
  /** Listed on the first page only. */
  carTypes?: string[];
  playerBestLap?: ComparableLap | null;
  overallTrackBestLap?: ComparableLap | null;
  bestS1: number | null;
  bestS2: number | null;
  bestS3: number | null;
  theoreticalBestSec: number | null;
  benchmarks: ReferenceLaptimeEntry[];
  page?: number;
  pageSize?: number;
  total?: number;
}

/** The comparable laps matching `query` (track, class, driver, session, filters, page), as `/api/laps` reads it. */
export function fetchComparableLaps(query: URLSearchParams | string, signal?: AbortSignal): Promise<ComparableLapsPage> {
  return fetchJson<ComparableLapsPage>(`/api/laps?${query.toString()}`, { signal });
}
