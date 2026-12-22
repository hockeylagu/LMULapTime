import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import { usePanelLaps } from '../../../../src/components/replay/inspector/useConsistencyLapSelection.js';

vi.mock('../../../../src/components/replay/cornerCard/useCornerInsightIndex.js', () => ({ useCornerInsightIndex: () => ({ index: null }) }));

const lap = (lapNumber: number, isValid = true) => ({ lapNumber, lapTimeSec: 96, s1Sec: 34, s2Sec: 26, s3Sec: 36, isValid });
const trajectory = { driverSlot: 2, currentLap: 3, laps: [lap(1, false), lap(2), lap(3), lap(4, false)] } as unknown as ReplayTrajectoryData;

describe('usePanelLaps', () => {
  it("takes the replay's own laps when there are no corner times, with the unclean ones left out", () => {
    const { result } = renderHook(() => usePanelLaps(true, trajectory, null, 's1', 2, undefined, true));
    expect([...result.current.eligible]).toEqual([1, 2, 3, 4]);
    expect([...result.current.excludedConsistencyLaps]).toEqual([1, 4]);
  });

  it('waits for the corner times where the layout has them', () => {
    const { result } = renderHook(() => usePanelLaps(true, trajectory, null, 's1', 2));
    expect(result.current.eligible.size).toBe(0);
  });
});
