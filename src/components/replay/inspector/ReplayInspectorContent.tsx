import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useReplayInspectorData } from './useReplayInspectorData.js';
import { ReplayPlaybackCursorContext } from './replayPlaybackCursor.js';
import { useCornerConsistency } from '../analysis/useCornerConsistency.js';
import { consistencySegments } from '../analysis/consistencySegments.js';
import { useStoredSetting } from '../../../utils/storedSetting.js';
import { MapColorMode } from '../map/replayMapUtils.js';
import { getTrajectoryDistances, findIndexAtDistance } from '../../../utils/lapAlignment.js';
import { useLapSegments } from './useLapSegments.js';
import { computeLapConsistencyStats } from '../../../utils/lapConsistency.js';
import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { ReplayInspectorModalBody } from './ReplayInspectorModalBody.js';
import { RaceModeContext } from '../race/raceModeContext.js';
import { useConsistencyLapSelection } from './useConsistencyLapSelection.js';
import { useReadoutLapExtras } from './readoutLapLoader.js';
import { ReplayViewportLoading } from '../ReplayViewportLoading.js';

export interface ReplayInspectorContentProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string | null;
  initialDriverOrdinal?: number;
  initialLapOrdinal?: number;
  initialLapNumber?: number;
  initialDriverName?: string | null;
  onLocatorChange?: (driverOrdinal: number, lapOrdinal: number) => void;
  initialCompareMode?: boolean;
  initialBaselineSessionId?: string | null;
  initialBaselineDriverOrdinal?: number;
  initialBaselineLapOrdinal?: number | null;
  /** Back from the race replay: the lap last shown comes back without loading. */
  resumeShownLap?: boolean;
  /** From the race replay: the lap clock the cursor opens at. */
  initialLapSec?: number | null;
  /** A corner to open on the Corners tab once the lap (and its comparison lap) are loaded. */
  initialCornerNumber?: number | null;
  isExpanded?: boolean;
  onToggleExpanded?: (expanded: boolean) => void;
  view?: '2d' | '3d';
  onViewChange?: (view: '2d' | '3d') => void;
}

export const ReplayInspectorContent: React.FC<ReplayInspectorContentProps> = ({
  isOpen,
  onClose,
  sessionId,
  initialDriverOrdinal,
  initialLapOrdinal,
  onLocatorChange,
  initialCompareMode,
  initialBaselineSessionId,
  initialBaselineDriverOrdinal,
  initialBaselineLapOrdinal,
  initialCornerNumber,
  resumeShownLap,
  initialLapSec,
  isExpanded,
  onToggleExpanded,
  view: controlledView,
  onViewChange,
}) => {
  const {
    cursorLapSec,
    metadata,
    trajectory,
    selectedDriverSlot,
    isLoading,
    isTrajLoading,
    error,
    handleRetryLoad, comparePagination, compareLapsError, handleRetryCompareLaps, handleRetryBaseline,
    isCompareMode,
    handleToggleCompare,
    baselineSessionId,
    baselineLapNumber,
    baselineDriverOrdinal,
    baselineLapOrdinal,
    baselineDriverName,
    isComparePickerOpen,
    handleCloseComparePicker,
    availableCompareLaps,
    compareLapFilter, compareControls, compareCarTypes, setCompareControls,
    isCompareLapsLoading,
    setCompareLapFilter,
    handleSelectCompareLap,
    baselineTrajectory,
    isBaselineLoading,
    baselineError,
    currentIndex,
    setCurrentIndex,
    isPlaying,
    setIsPlaying,
    playbackCursor,
    chartZoomRange,
    setChartZoomRange,
    telemetryResolution,
    handleChangeResolution,
    handleSelectDriver,
    handleSelectLap,
    currentPoint,
    currentLapSummary,
    lapDeltas,
    handleSwapBaseline,
    handleRemoveCompare,
    activeSessionId,
    handleSelectBaselineLap, fullscreenControls,
    selectedSource,
    handleSelectSource,
    hasDuckDbTelemetry,
    duckdbUnavailableReason,
  } = useReplayInspectorData({
    isOpen,
    sessionId,
    initialDriverOrdinal,
    initialLapOrdinal,
    onLocatorChange,
    initialCompareMode,
    initialBaselineSessionId,
    initialBaselineDriverOrdinal,
    initialBaselineLapOrdinal,
    resumeShownLap,
    initialLapSec,
  });

  const [uncontrolledView, setUncontrolledView] = useState<'2d' | '3d'>('2d');
  const activeView = controlledView ?? uncontrolledView;
  const handleViewChange = (nextView: '2d' | '3d') => {
    if (controlledView === undefined) setUncontrolledView(nextView);
    onViewChange?.(nextView);
  };
  useReadoutLapExtras(activeView === '3d', activeSessionId, trajectory, metadata, selectedSource);
  const [activeTab, setActiveTab] = useState<'map' | 'corners'>('map');
  const [cornerSubView, setCornerSubView] = useState<'compare' | 'consistency'>('compare');
  const [colorBy, setColorBy] = useState<MapColorMode>('pedal');
  const { availableConsistencyLaps, excludedConsistencyLaps, toggleConsistencyLap } =
    useConsistencyLapSelection(trajectory, metadata, activeSessionId, selectedDriverSlot);
  // A corner asked for in the URL (the session debrief links to one) opens once the laps it
  // belongs to are loaded; corner numbers come from the lap and its comparison.
  const pendingCornerRef = useRef<number | null>(initialCornerNumber ?? null);

  // Delta colours need a baseline: without one the map falls back to speed.
  if ((colorBy === 'delta' || colorBy === 'gainLoss') && (!isCompareMode || !baselineTrajectory)) {
    setColorBy('speed');
  }

  const lapSegments = useLapSegments(trajectory, isCompareMode ? baselineTrajectory : null);

  const cornerSegments = useMemo(() => lapSegments.filter(s => s.type === 'corner'), [lapSegments]);
  const cornerCount = cornerSegments.length;
  const isSelfAnalysis = !isCompareMode || !baselineTrajectory;

  const consistencyStats = useMemo(
    () => computeLapConsistencyStats((trajectory?.laps || []).filter(l => !excludedConsistencyLaps.has(l.lapNumber))),
    [trajectory, excludedConsistencyLaps]
  );

  const primaryDists = useMemo(() => (trajectory?.points ? getTrajectoryDistances(trajectory.points, trajectory.trackLengthM) : []), [trajectory]);

  // The panel's corners (sequences or turns), placed on the displayed lap: each apex and the lap's corner holding it.
  const cornerPlacement = useMemo(() => ({ dists: primaryDists, corners: cornerSegments }), [primaryDists, cornerSegments]);
  const panelSegments = useStoredSetting(consistencySegments);
  const {
    cornerStats: cornerConsistencyStats, isLoading: isCornerConsistencyLoading, unavailableReason: cornerConsistencyUnavailableReason,
  } = useCornerConsistency(
    activeTab === 'corners' && cornerSubView === 'consistency',
    activeSessionId, metadata, selectedDriverSlot, trajectory, excludedConsistencyLaps, cornerPlacement, panelSegments
  );

  const bestSectors = useMemo(() => {
    let s1: number | null = null;
    let s2: number | null = null;
    let s3: number | null = null;
    (trajectory?.laps || []).forEach(l => {
      if (l.isValid === false) return;
      if (l.s1Sec && (s1 === null || l.s1Sec < s1)) s1 = l.s1Sec;
      if (l.s2Sec && (s2 === null || l.s2Sec < s2)) s2 = l.s2Sec;
      if (l.s3Sec && (s3 === null || l.s3Sec < s3)) s3 = l.s3Sec;
    });
    return { s1, s2, s3 };
  }, [trajectory]);

  // The corner picked belongs to the laps it was picked on: other laps show none selected.
  const [pickedCorner, setPickedCorner] = useState<{ trajectory: typeof trajectory; baselineTrajectory: typeof baselineTrajectory; number: number | null } | null>(null);
  const selectedCornerNumber = pickedCorner?.trajectory === trajectory && pickedCorner.baselineTrajectory === baselineTrajectory
    ? pickedCorner.number : null;

  useEffect(() => {
    const pending = pendingCornerRef.current;
    if (pending === null || (initialCompareMode && !baselineTrajectory)) return;
    const segment = cornerSegments.find(s => s.cornerNumber === pending);
    if (!segment || primaryDists.length === 0) return;
    pendingCornerRef.current = null;
    setActiveTab('corners');
    setPickedCorner({ trajectory, baselineTrajectory, number: pending });
    // The car waits at the corner's apex, as a click on the corner in the table puts it.
    setCurrentIndex(findIndexAtDistance(primaryDists, segment.minDistM));
  }, [cornerSegments, primaryDists, trajectory, baselineTrajectory, initialCompareMode, setCurrentIndex]);

  const selectedCorner = useMemo(
    () => cornerSegments.find(s => s.cornerNumber === selectedCornerNumber) || null,
    [cornerSegments, selectedCornerNumber]
  );

  const selectedCornerMarkers = useMemo(() => {
    if (!selectedCorner || primaryDists.length === 0) return null;
    return {
      cornerNumber: selectedCorner.cornerNumber,
      label: selectedCorner.label,
      entryFrame: findIndexAtDistance(primaryDists, selectedCorner.entryDistM),
      minFrame: findIndexAtDistance(primaryDists, selectedCorner.minDistM),
      exitFrame: findIndexAtDistance(primaryDists, selectedCorner.exitDistM),
    };
  }, [selectedCorner, primaryDists]);

  const handleSelectCorner = useCallback((cornerNumber: number | null) => {
    // Picking the selected corner again clears it.
    const number = cornerNumber !== null && selectedCornerNumber === cornerNumber ? null : cornerNumber;
    setPickedCorner({ trajectory, baselineTrajectory, number });
  }, [trajectory, baselineTrajectory, selectedCornerNumber]);

  // The header's Session button opens the race replay at the cursor's moment of the lap.
  const openRace = useContext(RaceModeContext);
  const openRaceAtCursor = useMemo(() => openRace && ((slot: number | null, lapNumber: number | null) => openRace(slot, lapNumber, cursorLapSec())),
    [openRace, cursorLapSec]);
  if (!isOpen) return null;

  return (
    <ReplayPlaybackCursorContext.Provider value={playbackCursor}><RaceModeContext.Provider value={openRaceAtCursor}>
    {!trajectory && !error && (isLoading || isTrajLoading) && (
      <ReplayViewportLoading title={activeView === '3d' ? 'Loading 3D replay' : 'Loading telemetry replay'} subtitle="Preparing lap telemetry…" dataTestId="lap-replay-loading" backdrop />
    )}
    <ReplayInspectorModalBody
      onClose={onClose}
      sessionId={activeSessionId} metadata={metadata}
      trajectory={trajectory} currentIndex={currentIndex}
      baselineTrajectory={baselineTrajectory} selectedDriverSlot={selectedDriverSlot}
      isLoading={isLoading} isTrajLoading={isTrajLoading}
      error={error} handleRetryLoad={handleRetryLoad}
      comparePagination={comparePagination}
      compareLapsError={compareLapsError}
      handleRetryCompareLaps={handleRetryCompareLaps}
      handleRetryBaseline={handleRetryBaseline}
      isCompareMode={isCompareMode}
      handleToggleCompare={handleToggleCompare}
      baselineSessionId={baselineSessionId} baselineLapNumber={baselineLapNumber}
      baselineDriverOrdinal={baselineDriverOrdinal} baselineLapOrdinal={baselineLapOrdinal}
      baselineDriverName={baselineDriverName} isComparePickerOpen={isComparePickerOpen}
      handleCloseComparePicker={handleCloseComparePicker} availableCompareLaps={availableCompareLaps}
      compareLapFilter={compareLapFilter} compareControls={compareControls}
      compareCarTypes={compareCarTypes} setCompareControls={setCompareControls}
      isCompareLapsLoading={isCompareLapsLoading} setCompareLapFilter={setCompareLapFilter}
      handleSelectCompareLap={handleSelectCompareLap} isBaselineLoading={isBaselineLoading}
      baselineError={baselineError}
      setCurrentIndex={setCurrentIndex} isPlaying={isPlaying} setIsPlaying={setIsPlaying}
     
      chartZoomRange={chartZoomRange} setChartZoomRange={setChartZoomRange}
      telemetryResolution={telemetryResolution} handleChangeResolution={handleChangeResolution}
      handleSelectDriver={handleSelectDriver} handleSelectLap={handleSelectLap}
      currentPoint={currentPoint}
      currentLapSummary={currentLapSummary}
      lapDeltas={lapDeltas}
      handleSwapBaseline={handleSwapBaseline}
      handleRemoveCompare={handleRemoveCompare}
      handleSelectBaselineLap={handleSelectBaselineLap} fullscreenControls={fullscreenControls}
      formatLapTime={formatTime}
      bestSectors={bestSectors}
      lapSegments={lapSegments}
      cornerSegments={cornerSegments}
      cornerCount={cornerCount}
      isSelfAnalysis={isSelfAnalysis}
      consistencyStats={consistencyStats}
      cornerConsistencyStats={cornerConsistencyStats}
      isCornerConsistencyLoading={isCornerConsistencyLoading}
      cornerConsistencyUnavailableReason={cornerConsistencyUnavailableReason}
      availableConsistencyLaps={availableConsistencyLaps}
      excludedConsistencyLaps={excludedConsistencyLaps}
      toggleConsistencyLap={toggleConsistencyLap}
      selectedCornerNumber={selectedCornerNumber}
      handleSelectCorner={handleSelectCorner}
      selectedCornerMarkers={selectedCornerMarkers}
      primaryDists={primaryDists}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      cornerSubView={cornerSubView}
      setCornerSubView={setCornerSubView}
      colorBy={colorBy}
      setColorBy={setColorBy}
      drivers={metadata?.drivers || []}
      hasDuckDbTelemetry={hasDuckDbTelemetry}
      duckdbUnavailableReason={duckdbUnavailableReason}
      selectedSource={selectedSource}
      onSelectSource={handleSelectSource}
      isExpanded={isExpanded} onToggleExpanded={onToggleExpanded}
      view={activeView}
      onChangeView={handleViewChange}
    />
    </RaceModeContext.Provider></ReplayPlaybackCursorContext.Provider>
  );
};
