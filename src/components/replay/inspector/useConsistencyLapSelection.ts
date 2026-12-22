import { useCornerInsightIndex } from '../cornerCard/useCornerInsightIndex.js';
import { lapCounts } from '../cornerCard/cornerInsight.js';
import { consistencySegments } from '../analysis/consistencySegments.js';
import { useStoredSetting } from '../../../utils/storedSetting.js';
import { useCallback, useMemo, useState } from 'react';
import { COUNTS_IN_CORNERS } from '../../../../shared/domain/lapRepresentativeness.js';
import type { ReplayMetadata, ReplayTrajectoryData } from '../../../../shared/types/index.js';
import type { LapConsistencyOption } from '../analysis/LapSelectorDropdown.js';

export interface ConsistencyLapSelection {
  availableConsistencyLaps: LapConsistencyOption[];
  excludedConsistencyLaps: Set<number>;
  toggleConsistencyLap: (lapNumber: number) => void;
  /** Condition scope of the active lap ('wet' or 'dry'). */
  condition: 'wet' | 'dry' | 'unknown';
}

const EMPTY_SET = new Set<number>();

/**
 * Which of the replay's laps the consistency stats use, scoped to session, driver and condition
 * (wet/dry). Eligible corner laps (including marked traffic via COUNTS_IN_CORNERS) start included;
 * manual exclusions persist across tabs for that scope and never alter session usual or coaching.
 */
export function useConsistencyLapSelection(
  trajectory: ReplayTrajectoryData | null,
  metadata: ReplayMetadata | null,
  activeSessionId: string | null,
  selectedDriverSlot: number | null,
  condition: 'wet' | 'dry' | 'unknown' = 'unknown',
  eligible?: ReadonlySet<number>,
): ConsistencyLapSelection {
  const rawLaps = useMemo(
    () => (trajectory?.laps || metadata?.laps || []).filter(l => l.lapTimeSec > 0 && (!eligible || eligible.has(l.lapNumber))),
    [metadata?.laps, trajectory?.laps, eligible],
  );

  const scopeKey = activeSessionId ? `${activeSessionId}|${selectedDriverSlot ?? 'x'}|${condition}` : null;
  const [byScope, setByScope] = useState<Record<string, Set<number>>>({});

  const availableConsistencyLaps = useMemo(() => {
    return rawLaps
      .map(l => ({
        lapNumber: l.lapNumber,
        lapTimeSec: l.lapTimeSec,
        isValid: l.isValid !== false && !l.isOutLap && !l.isPitStop && l.lapNumber > 1,
        nonRepresentativeReason: l.nonRepresentativeReason,
      }))
      .sort((a, b) => a.lapNumber - b.lapNumber);
  }, [rawLaps]);

  const defaultExcluded = useMemo(() => {
    const set = new Set<number>();
    for (const l of availableConsistencyLaps) {
      if (!l.isValid) {
        set.add(l.lapNumber);
      } else if (l.nonRepresentativeReason && !COUNTS_IN_CORNERS[l.nonRepresentativeReason]) {
        set.add(l.lapNumber);
      }
    }
    return set;
  }, [availableConsistencyLaps]);

  const excludedConsistencyLaps = scopeKey && byScope[scopeKey] ? byScope[scopeKey] : defaultExcluded;

  const toggleConsistencyLap = useCallback((lapNumber: number) => {
    if (!scopeKey) return;
    setByScope(prev => {
      const base = prev[scopeKey] ?? defaultExcluded;
      const next = new Set(base);
      if (next.has(lapNumber)) next.delete(lapNumber);
      else next.add(lapNumber);
      return { ...prev, [scopeKey]: next };
    });
  }, [scopeKey, defaultExcluded]);

  return {
    availableConsistencyLaps,
    excludedConsistencyLaps: scopeKey ? excludedConsistencyLaps : EMPTY_SET,
    toggleConsistencyLap,
    condition,
  };
}

/** The consistency panel's laps: those whose corners count, or with `noCorners` (no track data package) all of the replay's own, clean ones kept by the selection. */
export function usePanelLaps(consistencyActive: boolean, trajectory: ReplayTrajectoryData | null,
  metadata: ReplayMetadata | null, activeSessionId: string | null, selectedDriverSlot: number | null,
  layoutKind?: 'sequences' | 'turns', noCorners = false) {
  const preference = useStoredSetting(consistencySegments);
  const panelSegments = layoutKind === 'turns' ? layoutKind : preference;
  const { index: passIndex } = useCornerInsightIndex(consistencyActive && !noCorners ? activeSessionId : null, panelSegments);
  const slot = selectedDriverSlot ?? trajectory?.driverSlot ?? null;
  const wet = passIndex?.data.laps.find(l => l.slot === slot && l.lapNumber === trajectory?.currentLap)?.wet;
  const eligible = useMemo(() => new Set(noCorners ? trajectory?.laps?.map(l => l.lapNumber) : passIndex?.data.laps
    .filter(l => l.slot === slot && l.wet === wet && lapCounts(l)).map(l => l.lapNumber)), [noCorners, trajectory?.laps, passIndex, slot, wet]);
  const selection =
    useConsistencyLapSelection(trajectory, metadata, activeSessionId, slot,
      wet == null ? 'unknown' : wet ? 'wet' : 'dry', eligible);
  return { ...selection, eligible, panelSegments, ready: consistencyActive && !!passIndex };
}
