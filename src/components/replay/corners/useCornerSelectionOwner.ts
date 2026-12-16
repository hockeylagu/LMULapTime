import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';
import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import type { CornerSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { findIndexAtDistance } from '../../../utils/lapAlignment.js';
import { useReplayKeys } from '../../../utils/replayShortcuts.js';
import type { CornerLinkRequest } from '../../../utils/telemetryCompareLink.js';
import { GhostSyncContext } from '../inspector/ghostSyncContext.js';
import { cornerFocusRange } from '../view3d/laps/useCornerFocus.js';
import {
  identityOfCorner,
  rebindCornerSelection,
  resolveCornerLink,
  type CornerSelectionState,
} from './cornerSelection.js';

export interface CornerSelectionOwnerOptions {
  initialCornerNumber?: number | null;
  initialCornerLink?: CornerLinkRequest;
  initialCompareMode?: boolean;
  trajectory: ReplayTrajectoryData | null;
  baselineTrajectory: ReplayTrajectoryData | null | undefined;
  isBaselineLoading: boolean;
  baselineError?: string | null;
  cornerSegments: CornerSegmentComparison[];
  layoutCorners: LayoutCorners | null;
  isLayoutLoading: boolean;
  carClass: string;
  primaryDists: number[];
  activeView: '2d' | '3d';
  isExpanded?: boolean;
  setActiveTab: (tab: 'map' | 'corners') => void;
  setCurrentIndex: (index: number) => void;
}

export interface CornerSelectionOwner {
  selection: CornerSelectionState | null;
  selectedCornerNumber: number | null;
  selectedCorner: CornerSegmentComparison | null;
  pinnedTurnLabel: string | null;
  cornerLinkNotice: string | null;
  clearCornerLinkNotice: () => void;
  handleSelectCorner: (cornerNumber: number | null) => void;
  clearSelectionWithoutSeek: () => void;
}

/**
 * Single selection owner for a lap replay workspace: resolves URL deep links once placement &
 * comparison settle, rebinds selection by stable layout/class/turnIds identity across lap or
 * baseline changes, issues at most one seek on explicit selection, and coordinates Escape.
 */
export function useCornerSelectionOwner({
  initialCornerNumber,
  initialCornerLink,
  initialCompareMode,
  trajectory,
  baselineTrajectory,
  isBaselineLoading,
  baselineError,
  cornerSegments,
  layoutCorners,
  isLayoutLoading,
  carClass,
  primaryDists,
  activeView,
  isExpanded,
  setActiveTab,
  setCurrentIndex,
}: CornerSelectionOwnerOptions): CornerSelectionOwner {
  const ghostSync = useContext(GhostSyncContext);
  const initialLink: CornerLinkRequest = initialCornerLink
    ?? (initialCornerNumber !== undefined && initialCornerNumber !== null
      ? { kind: 'valid', corner: initialCornerNumber }
      : { kind: 'none' });

  const pendingLinkRef = useRef<CornerLinkRequest>(initialLink);
  const [rawSelection, setRawSelection] = useState<CornerSelectionState | null>(null);
  const [cornerLinkNotice, setCornerLinkNotice] = useState<string | null>(
    initialLink.kind === 'invalid' ? initialLink.reason : null,
  );

  // Open Corners overview immediately when an invalid link was supplied.
  useEffect(() => {
    if (pendingLinkRef.current.kind === 'invalid') {
      const reason = pendingLinkRef.current.reason;
      pendingLinkRef.current = { kind: 'none' };
      setCornerLinkNotice(reason);
      setActiveTab('corners');
    }
  }, [setActiveTab]);

  // Rebind held selection by identity on lap/driver/baseline/map changes without seeking.
  const selection = useMemo(
    () => rebindCornerSelection(rawSelection, cornerSegments, layoutCorners, trajectory?.layoutKey, carClass),
    [rawSelection, cornerSegments, layoutCorners, trajectory?.layoutKey, carClass],
  );

  const seekToSegment = useCallback((segment: CornerSegmentComparison) => {
    if (primaryDists.length === 0) return;
    const targetDist = activeView === '3d'
      ? cornerFocusRange(segment).startDistM
      : (Number.isFinite(segment.minDistM) ? segment.minDistM : segment.entryDistM);
    setCurrentIndex(findIndexAtDistance(primaryDists, targetDist));
  }, [activeView, primaryDists, setCurrentIndex]);

  // Resolve pending URL link once primary placement and comparison loading settle.
  useEffect(() => {
    const pending = pendingLinkRef.current;
    if (pending.kind !== 'valid') return;
    if (!trajectory || isLayoutLoading) return;
    // Wait for baseline to settle when compare mode was requested, but release on error or completion.
    const baselineSettled = !initialCompareMode || Boolean(baselineTrajectory) || Boolean(baselineError) || !isBaselineLoading;
    if (!baselineSettled) return;

    pendingLinkRef.current = { kind: 'none' };
    const result = resolveCornerLink(pending, cornerSegments, layoutCorners, trajectory.layoutKey ?? '', carClass);
    setActiveTab('corners');
    if (result.ok) {
      setCornerLinkNotice(null);
      setRawSelection(result.selection);
      seekToSegment(result.segment);
    } else {
      setRawSelection(null);
      setCornerLinkNotice(result.reason);
    }
  }, [
    trajectory,
    isLayoutLoading,
    initialCompareMode,
    baselineTrajectory,
    baselineError,
    isBaselineLoading,
    cornerSegments,
    layoutCorners,
    carClass,
    setActiveTab,
    seekToSegment,
  ]);

  const selectedCornerNumber = selection?.cornerNumber ?? null;
  const selectedCorner = useMemo(
    () => (selectedCornerNumber !== null ? cornerSegments.find(s => s.cornerNumber === selectedCornerNumber) ?? null : null),
    [cornerSegments, selectedCornerNumber],
  );

  const clearSelectionWithoutSeek = useCallback(() => {
    pendingLinkRef.current = { kind: 'none' };
    setRawSelection(null);
  }, []);

  const handleSelectCorner = useCallback((cornerNumber: number | null) => {
    // Manual selection cancels any pending URL link and clears any stale link notice.
    pendingLinkRef.current = { kind: 'none' };
    setCornerLinkNotice(null);
    if (cornerNumber === null || cornerNumber === selectedCornerNumber) {
      // Clicking the already-selected sequence clears without seeking.
      setRawSelection(null);
      return;
    }
    const segment = cornerSegments.find(s => s.cornerNumber === cornerNumber);
    if (!segment || !trajectory?.layoutKey || !layoutCorners) {
      setRawSelection(null);
      return;
    }
    setRawSelection({
      identity: identityOfCorner(segment, trajectory.layoutKey, carClass, layoutCorners.kind),
      cornerNumber: segment.cornerNumber,
      pinnedTurnLabel: null,
    });
    seekToSegment(segment);
  }, [selectedCornerNumber, cornerSegments, trajectory, layoutCorners, carClass, seekToSegment]);

  // Escape precedence: dialogs -> drag/pan -> fullscreen -> marker A -> manual corner selection.
  // Yields if fullscreen is open or marker A is set so registration order never triggers two actions.
  useReplayKeys({
    Escape: () => {
      if (isExpanded) return false;
      if (ghostSync?.markerDistM !== null && ghostSync?.markerDistM !== undefined) return false;
      if (!selection) return false;
      setRawSelection(null);
      return undefined;
    },
  }, 'replay', Boolean(selection));

  return {
    selection,
    selectedCornerNumber,
    selectedCorner,
    pinnedTurnLabel: selection?.pinnedTurnLabel ?? null,
    cornerLinkNotice,
    clearCornerLinkNotice: () => setCornerLinkNotice(null),
    handleSelectCorner,
    clearSelectionWithoutSeek,
  };
}
