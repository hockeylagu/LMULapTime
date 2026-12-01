import type { TrackSummary } from '../../shared/types/index.js';

/** A `/api/tracks` row: one layout with one session unless overridden. */
export function makeTrackSummary(overrides: Partial<TrackSummary> = {}): TrackSummary {
  const trackVenue = overrides.trackVenue ?? 'Track';
  return {
    trackVenue, identityVenue: trackVenue, trackCourse: '', sessionsCount: 1, totalLaps: 1,
    bestLapTime: 100, bestLapDriver: 'Driver', bestLapCar: 'Car', bestLapClass: 'GT3',
    bestS1: 30, bestS2: 35, bestS3: 35, theoreticalBest: 100, carsUsed: ['Car'], lastSessionTimestamp: 0, ...overrides,
  };
}
