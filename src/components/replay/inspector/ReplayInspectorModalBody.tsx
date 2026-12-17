import React from 'react';
import type { CompareLapPagination } from './compare/CompareLapPagination.js';
import { ReplayDriverEntry, ReplayLapSummary, ReplayMetadata, ReplayTrajectoryData, ReplayTrajectoryPoint, ComparableLap } from '../../../../shared/types/index.js';
import { CornerSegmentComparison, LapSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { CornerConsistencyStat } from '../../../utils/cornerConsistency.js';
import { LapConsistencyStats } from '../../../utils/lapConsistency.js';
import type { LapConsistencyOption } from '../analysis/LapSelectorDropdown.js';
import { CompareLapFilter } from './compare/ReplayCompareLapPicker.js';
import type { CompareLapControls } from './compare/compareLapControls.js';
import { ReplayInspectorHeader } from './ReplayInspectorHeader.js';
import { ReplayInspectorTelemetryColumn } from './ReplayInspectorTelemetryColumn.js';
import { MapColorMode } from '../map/replayMapUtils.js';
import { ReplayInspectorSidebar } from './ReplayInspectorSidebar.js';
import { TelemetryResolution } from '../telemetry/telemetryResolution.js';
import { ReplayFullscreenControlsContext, type ReplayFullscreenControls } from './replayFullscreenControls.js';
import { LoadError } from '../../common/LoadError.js';

export interface ReplayInspectorModalBodyProps {
  fullscreenControls?: ReplayFullscreenControls;
  onClose: () => void;
  sessionId: string | null;
  metadata: ReplayMetadata | null;
  trajectory: ReplayTrajectoryData | null;
  currentIndex: number;
  baselineTrajectory: ReplayTrajectoryData | null | undefined;
  selectedDriverSlot: number | null;
  isLoading: boolean;
  isTrajLoading: boolean;
  error: string | null;
  handleRetryLoad?: () => void;
  comparePagination?: CompareLapPagination;
  compareLapsError?: string | null;
  handleRetryCompareLaps?: () => void;
  handleRetryBaseline?: () => void;
  isCompareMode: boolean;
  handleToggleCompare: () => void;
  baselineSessionId: string | null;
  baselineLapNumber: number | null;
  baselineDriverOrdinal?: number | null;
  baselineLapOrdinal?: number | null;
  baselineDriverName: string | null;
  isComparePickerOpen: boolean;
  handleCloseComparePicker: () => void;
  availableCompareLaps: ComparableLap[];
  compareLapFilter: CompareLapFilter;
  compareControls: CompareLapControls;
  compareCarTypes: string[];
  setCompareControls: (controls: CompareLapControls) => void;
  isCompareLapsLoading: boolean;
  setCompareLapFilter: (filter: CompareLapFilter) => void;
  handleSelectCompareLap: (lap: ComparableLap) => void;
  isBaselineLoading: boolean;
  baselineError?: string | null;
  setCurrentIndex: (index: number) => void;
  isPlaying: boolean;
  setIsPlaying: (value: boolean) => void;
  chartZoomRange: { start: number; end: number } | null;
  setChartZoomRange: (range: { start: number; end: number } | null) => void;
  telemetryResolution: TelemetryResolution;
  handleChangeResolution: (res: TelemetryResolution) => void;
  handleSelectDriver: (slot: number) => void;
  handleSelectLap: (lapNumber: number) => void;
  currentPoint: ReplayTrajectoryPoint | undefined;
  currentLapSummary: ReplayLapSummary | null | undefined;
  lapDeltas: { lapDelta: number | null; s1Delta: number | null; s2Delta: number | null; s3Delta: number | null } | null;
  handleSwapBaseline: () => void;
  handleRemoveCompare: () => void;
  handleSelectBaselineLap: (lapNumber: number) => void;
  formatLapTime: (sec?: number | null) => string;
  bestSectors: { s1: number | null; s2: number | null; s3: number | null };
  lapSegments: LapSegmentComparison[]; isCornersLoading?: boolean; totalDeltaSec?: number;
  cornerSegments: CornerSegmentComparison[];
  cornerCount: number;
  isSelfAnalysis: boolean;
  consistencyStats: LapConsistencyStats;
  cornerConsistencyStats: CornerConsistencyStat[];
  isCornerConsistencyLoading: boolean;
  cornerConsistencyUnavailableReason: string | null;
  availableConsistencyLaps: LapConsistencyOption[];
  excludedConsistencyLaps: Set<number>;
  toggleConsistencyLap: (lapNumber: number) => void;
  selectedCornerNumber: number | null;
  pinnedTurnLabel?: string | null;
  cornerLinkNotice?: string | null;
  comparisonIncompatibleReason?: string | null;
  handleSelectCorner: (cornerNumber: number | null) => void;
  selectedCornerMarkers: { cornerNumber: number; label?: string; entryFrame: number; minFrame: number; exitFrame: number } | null;
  primaryDists: number[];
  activeTab: 'map' | 'corners';
  setActiveTab: (tab: 'map' | 'corners') => void;
  cornerSubView: 'insight' | 'consistency' | 'technique';
  setCornerSubView: (view: 'insight' | 'consistency' | 'technique') => void;
  colorBy: MapColorMode;
  setColorBy: (mode: MapColorMode) => void;
  drivers: ReplayDriverEntry[];
  hasDuckDbTelemetry?: boolean;
  duckdbUnavailableReason?: string;
  selectedSource?: 'duckdb' | 'vcr';
  onSelectSource?: (source: 'duckdb' | 'vcr') => void;
  isExpanded?: boolean;
  onToggleExpanded?: (expanded: boolean) => void;
  view?: '2d' | '3d';
  onChangeView?: (view: '2d' | '3d') => void;
}

export const ReplayInspectorModalBody: React.FC<ReplayInspectorModalBodyProps> = ({
  fullscreenControls,
  onClose,
  sessionId,
  metadata,
  trajectory,
  currentIndex,
  baselineTrajectory,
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
  compareLapFilter,
  compareControls,
  compareCarTypes,
  setCompareControls,
  isCompareLapsLoading,
  setCompareLapFilter,
  handleSelectCompareLap,
  isBaselineLoading,
  baselineError,
  setCurrentIndex,
  isPlaying,
  setIsPlaying,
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
  handleSelectBaselineLap,
  formatLapTime,
  bestSectors,
  lapSegments, isCornersLoading, totalDeltaSec,
  cornerSegments,
  cornerCount,
  isSelfAnalysis,
  consistencyStats,
  cornerConsistencyStats,
  isCornerConsistencyLoading, cornerConsistencyUnavailableReason,
  availableConsistencyLaps,
  excludedConsistencyLaps,
  toggleConsistencyLap,
  selectedCornerNumber,
  pinnedTurnLabel,
  cornerLinkNotice,
  comparisonIncompatibleReason,
  handleSelectCorner,
  selectedCornerMarkers,
  activeTab,
  setActiveTab,
  cornerSubView,
  setCornerSubView,
  colorBy,
  setColorBy,
  drivers,
  hasDuckDbTelemetry,
  duckdbUnavailableReason,
  onSelectSource,
  isExpanded, onToggleExpanded, view, onChangeView,
}) => {
  return (
    <main className="h-dvh min-h-0 flex flex-col bg-lmu-dark text-lmu-text w-full overflow-hidden select-none overscroll-none animate-fade-in">
      <ReplayInspectorHeader
        onClose={onClose}
        sessionId={sessionId}
        metadata={metadata}
        trajectory={trajectory}
        onSelectLap={handleSelectLap}
        drivers={drivers}
        selectedDriverSlot={selectedDriverSlot}
        onSelectDriver={handleSelectDriver}
        isCompareMode={isCompareMode}
        onToggleCompare={handleToggleCompare}
        onSwapBaseline={handleSwapBaseline}
        onRemoveCompare={handleRemoveCompare}
        baselineSessionId={baselineSessionId}
        baselineLapNumber={baselineLapNumber}
        baselineDriverOrdinal={baselineDriverOrdinal}
        baselineLapOrdinal={baselineLapOrdinal}
        baselineDriverName={baselineDriverName}
        baselineTrajectory={baselineTrajectory ?? null}
        isComparePickerOpen={isComparePickerOpen}
        onCloseComparePicker={handleCloseComparePicker}
        availableCompareLaps={availableCompareLaps}
        compareLapFilter={compareLapFilter}
        compareControls={compareControls}
        compareCarTypes={compareCarTypes}
        onChangeCompareControls={setCompareControls}
        isCompareLapsLoading={isCompareLapsLoading}
        onChangeCompareLapFilter={setCompareLapFilter}
        onSelectCompareLap={handleSelectCompareLap}
        isBaselineLoading={isBaselineLoading}
        baselineError={baselineError}
        isTrajLoading={isTrajLoading}
        isLoading={isLoading}
        comparePagination={comparePagination}
        compareLapsError={compareLapsError}
        onRetryCompareLaps={handleRetryCompareLaps}
        onRetryBaseline={handleRetryBaseline}
        formatLapTime={formatLapTime}
      />

      {error && (
        <LoadError message={error} onRetry={handleRetryLoad} retrying={isLoading || isTrajLoading} className="mx-4 mt-2" />
      )}

      <ReplayFullscreenControlsContext.Provider value={fullscreenControls ?? null}>
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {!isExpanded && <ReplayInspectorTelemetryColumn
          metadata={metadata}
          trajectory={trajectory}
          baselineTrajectory={baselineTrajectory}
          isCompareMode={isCompareMode}
          currentIndex={currentIndex}
          setCurrentIndex={setCurrentIndex}
          isLoading={Boolean(trajectory) && (isLoading || isTrajLoading)}
          currentLapSummary={currentLapSummary}
          bestSectors={bestSectors}
          lapDeltas={lapDeltas}
          formatLapTime={formatLapTime}
          chartZoomRange={chartZoomRange}
          setChartZoomRange={setChartZoomRange}
          telemetryResolution={telemetryResolution}
          handleChangeResolution={handleChangeResolution}
          selectedCornerMarkers={selectedCornerMarkers}
          cornerSegments={cornerSegments}
          lapSegments={lapSegments} isCornersLoading={isCornersLoading}
          selectedCornerNumber={selectedCornerNumber}
          handleSelectCorner={handleSelectCorner}
          hasDuckDbTelemetry={hasDuckDbTelemetry}
          duckdbUnavailableReason={duckdbUnavailableReason}
          onSelectSource={onSelectSource}
        />}

        <ReplayInspectorSidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          cornerCount={cornerCount}
          colorBy={colorBy}
          setColorBy={setColorBy}
          isCompareMode={isCompareMode}
          baselineTrajectory={baselineTrajectory}
          cornerSubView={cornerSubView}
          setCornerSubView={setCornerSubView}
          trajectory={trajectory}
          currentIndex={currentIndex}
          setCurrentIndex={setCurrentIndex}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying(!isPlaying)}
          currentPoint={currentPoint}
          cornerSegments={cornerSegments}
          selectedCornerNumber={selectedCornerNumber} pinnedTurnLabel={pinnedTurnLabel}
          cornerLinkNotice={cornerLinkNotice} comparisonIncompatibleReason={comparisonIncompatibleReason}
          baselineError={baselineError} onRetryBaseline={handleRetryBaseline} handleSelectCorner={handleSelectCorner}
          baselineLapNumber={baselineLapNumber}
          lapSegments={lapSegments}
          drivers={drivers}
          selectedDriverSlot={selectedDriverSlot}
          isSelfAnalysis={isSelfAnalysis} totalDeltaSec={totalDeltaSec}
          consistencyStats={consistencyStats}
          cornerConsistencyStats={cornerConsistencyStats}
          isCornerConsistencyLoading={isCornerConsistencyLoading} cornerConsistencyUnavailableReason={cornerConsistencyUnavailableReason}
          handleSelectBaselineLap={handleSelectBaselineLap} formatLapTime={formatLapTime}
          availableConsistencyLaps={availableConsistencyLaps} excludedConsistencyLaps={excludedConsistencyLaps}
          toggleConsistencyLap={toggleConsistencyLap}
          trackVenue={metadata?.trackVenue} trackCourse={metadata?.trackCourse}
          layoutKey={trajectory?.layoutKey ?? metadata?.layoutKey}
          isExpanded={isExpanded} onToggleExpanded={onToggleExpanded}
          view={view} onChangeView={onChangeView}
        />
      </div>
      </ReplayFullscreenControlsContext.Provider>
    </main>
  );
};
