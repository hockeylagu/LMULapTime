import { describe, expect, it } from 'vitest';
import { fuseLiveTelemetry } from '../../shared/domain/live/liveTelemetryFusion.js';
import { applyTelemetryPostProcessingToTrajectory } from '../../src/utils/telemetryPostProcessing.js';
import { liveEvidenceFixture, liveTrajectoryFixture } from '../helpers/liveEvidence.js';

describe('a lap fused with its live capture', () => {
  it('keeps the measured values through the client processing', () => {
    const fused = fuseLiveTelemetry(liveTrajectoryFixture(), liveEvidenceFixture());
    expect(applyTelemetryPostProcessingToTrajectory(fused).points[0].yawRateDeg).toBe(0.25 * 180 / Math.PI);
  });
});