import { useCornerReturn } from '../corners/useCornerReturn.js';
import { useTrackDataGap } from '../../../api/trackDataPackage.js';
import React, { useCallback, useContext, useRef, useState } from 'react';
import { resolveDriverCarClass } from '../../../../shared/domain/vehicleMapping.js';
import { ReplayDriverEntry, ReplayTrajectoryData, ReplayTrajectoryPoint } from '../../../../shared/types/index.js';
import { CornerSegmentComparison, LapSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { CornerConsistencyStat } from '../../../utils/cornerConsistency.js';
import { LapConsistencyStats } from '../../../utils/lapConsistency.js';
import { ReplayInspectorSidebarTabs } from './ReplayInspectorSidebarTabs.js';
import { PanelResizeHandle, usePanelWidth } from './PanelResizeHandle.js';
import { ReplayFullscreenControlsContext } from './replayFullscreenControls.js';
import { MapColorMode } from '../map/replayMapUtils.js';
import { ReplayMapContainer } from '../map/ReplayMapContainer.js';
import { ConsistencyPanel } from '../analysis/ConsistencyPanel.js';
import type { LapConsistencyOption } from '../analysis/LapSelectorDropdown.js';
import { CornerInsightOverview } from '../corners/CornerInsightOverview.js';
import { CornerInsightSelected } from '../corners/CornerInsightSelected.js';
import { CornerTechniquePanel } from '../corners/CornerTechniquePanel.js';
import { CornerPanelHeader, type CornerSubView } from '../corners/CornerPanelHeader.js';
import { baselineIdentity } from '../corners/cornerPresentation.js';
import { useStoredSetting } from '../../../utils/storedSetting.js';
import { consistencySegments } from '../analysis/consistencySegments.js';
import { useCornerInsightIndex } from '../cornerCard/useCornerInsightIndex.js';
import { lapClockToReplay, type StripCell } from '../cornerCard/cornerInsight.js';

export interface ReplayInspectorSidebarProps {
  activeTab: 'map' | 'corners';
  setActiveTab: (tab: 'map' | 'corners') => void;
  cornerCount: number;
  colorBy: MapColorMode;
  setColorBy: (mode: MapColorMode) => void;
  isCompareMode: boolean;
  baselineTrajectory?: ReplayTrajectoryData | null;
  cornerSubView: CornerSubView;
  setCornerSubView: (view: CornerSubView) => void;
  trajectory: ReplayTrajectoryData | null;
  currentIndex: number;
  setCurrentIndex: (index: number) => void;
  currentPoint?: ReplayTrajectoryPoint;
  cornerSegments: CornerSegmentComparison[];
  selectedCornerNumber: number | null;
  pinnedTurnLabel?: string | null;
  cornerLinkNotice?: string | null;
  comparisonIncompatibleReason?: string | null;
  baselineError?: string | null;
  onRetryBaseline?: () => void;
  handleSelectCorner: (cornerNumber: number | null) => void;
  baselineLapNumber: number | null;
  lapSegments: LapSegmentComparison[];
  totalDeltaSec?: number;
  drivers: ReplayDriverEntry[];
  selectedDriverSlot: number | null;
  isSelfAnalysis: boolean;
  consistencyStats: LapConsistencyStats;
  cornerConsistencyStats: CornerConsistencyStat[];
  isCornerConsistencyLoading: boolean;
  cornerConsistencyUnavailableReason: string | null;
  handleSelectBaselineLap: (lapNumber: number) => void;
  formatLapTime: (sec?: number | null) => string;
  availableConsistencyLaps: LapConsistencyOption[];
  excludedConsistencyLaps: Set<number>;
  toggleConsistencyLap: (lapNumber: number) => void;
  trackVenue?: string;
  trackCourse?: string;
  layoutKey?: string;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  isExpanded?: boolean;
  onToggleExpanded?: (expanded: boolean) => void;
  view?: '2d' | '3d';
  onChangeView?: (view: '2d' | '3d') => void;
}

export const ReplayInspectorSidebar: React.FC<ReplayInspectorSidebarProps> = ({
  activeTab,
  setActiveTab,
  cornerCount,
  colorBy,
  setColorBy,
  isCompareMode,
  baselineTrajectory,
  cornerSubView,
  setCornerSubView,
  trajectory,
  currentIndex,
  setCurrentIndex,
  isPlaying,
  onTogglePlay,
  isExpanded,
  onToggleExpanded,
  view,
  onChangeView,
  currentPoint,
  cornerSegments,
  selectedCornerNumber,
  pinnedTurnLabel,
  cornerLinkNotice,
  comparisonIncompatibleReason,
  baselineError,
  onRetryBaseline,
  handleSelectCorner,
  lapSegments, totalDeltaSec,
  drivers,
  selectedDriverSlot,
  isSelfAnalysis,
  consistencyStats,
  cornerConsistencyStats,
  isCornerConsistencyLoading,
  cornerConsistencyUnavailableReason,
  handleSelectBaselineLap,
  formatLapTime,
  availableConsistencyLaps,
  excludedConsistencyLaps,
  toggleConsistencyLap,
  trackVenue,
  trackCourse,
  layoutKey,
}) => {
  const selectedCorner = React.useMemo(
    () => cornerSegments?.find(c => c.cornerNumber === selectedCornerNumber) || null,
    [cornerSegments, selectedCornerNumber]
  );

  const isDoublePanel = activeTab !== 'map';
  const noCorners = useTrackDataGap('Corners') !== null;
  const kind = useStoredSetting(consistencySegments);
  const [turn, setTurn] = React.useState<{ parent: number; id: number } | null>(null);
  if (turn && (selectedCornerNumber !== turn.parent || kind !== 'turns')) setTurn(null);
  const insightState = useCornerInsightIndex(isDoublePanel ? trajectory?.sessionId : null,
    cornerSubView === 'consistency' && kind === 'turns' ? 'turns' : cornerSegments[0]?.segmentKind);
  const slot = selectedDriverSlot ?? trajectory?.driverSlot ?? null;
  const primaryChoice = useContext(ReplayFullscreenControlsContext)?.primary;
  const selectableLaps = React.useMemo(
    () => new Set(primaryChoice?.laps.filter(lap => insightState.index && slot !== null &&
      lapClockToReplay(insightState.index, slot, lap.lapNumber, 0) !== null).map(lap => lap.lapNumber)),
    [primaryChoice, insightState.index, slot],
  );
  const handlePickHistoryPass = useCallback((cell: StripCell) => {
    if (!primaryChoice || cell.lapNumber === trajectory?.currentLap) return;
    if (!primaryChoice.laps.some(lap => lap.lapNumber === cell.lapNumber)) return;
    const lapStartSec = insightState.index && slot !== null ? lapClockToReplay(insightState.index, slot, cell.lapNumber, 0) : null;
    if (lapStartSec !== null) primaryChoice.onSelect(cell.lapNumber, { replaySec: cell.entrySec, lapStartSec });
  }, [primaryChoice, trajectory?.currentLap, insightState.index, slot]);

  const handleSelectMapCorner = useCallback((cornerNumber: number | null) => {
    handleSelectCorner(cornerNumber);
    if (cornerNumber !== null) setActiveTab('corners');
  }, [handleSelectCorner, setActiveTab]);

  const { pane, rememberRow } = useCornerReturn(selectedCornerNumber, cornerSubView);
  const panel = useRef<HTMLDivElement>(null), [dragging, setDragging] = useState(false);
  const [panelWidth, setPanelWidth] = usePanelWidth(isDoublePanel ? 'double' : 'single');

  const mapContainer = (
    <ReplayMapContainer
      trajectory={trajectory}
      currentIndex={currentIndex}
      onSelectIndex={setCurrentIndex}
      isPlaying={isPlaying}
      onTogglePlay={onTogglePlay}
      colorBy={colorBy}
      onChangeColorBy={setColorBy}
      isCompareMode={isCompareMode}
      baselineTrajectory={baselineTrajectory}
      primaryCarClass={resolveDriverCarClass(drivers.find(driver => driver.slot === selectedDriverSlot))}
      baselineCarClass={baselineTrajectory?.sessionId === trajectory?.sessionId
        ? resolveDriverCarClass(drivers.find(driver => driver.slot === baselineTrajectory?.driverSlot)) : undefined}
      currentPoint={currentPoint}
      corners={cornerSegments}
      selectedCornerNumber={selectedCornerNumber}
      onSelectCornerNumber={handleSelectMapCorner}
      trackVenue={trackVenue}
      trackCourse={trackCourse}
      layoutKey={layoutKey}
      onOpenCornersTab={() => setActiveTab('corners')}
      cornersPaneOpen={isDoublePanel}
      isExpanded={isExpanded} onToggleExpanded={onToggleExpanded}
      view={view}
      onChangeView={onChangeView}
    />
  );

  return (
    <div ref={panel} style={{'--panel-w': `${panelWidth ?? 0}px`} as React.CSSProperties}
      className={`relative shrink-0 bg-lmu-bg flex flex-col min-h-0 overflow-hidden w-full md:w-[var(--panel-w)] ${dragging ? '' : 'transition-all duration-200'} ${
        isDoublePanel
          ? 'md:min-w-[700px] lg:min-w-[800px] xl:min-w-[880px] 2xl:min-w-[980px]'
          : 'md:min-w-[380px] lg:min-w-[420px] xl:min-w-[460px] 2xl:min-w-[500px]'
      }`}
    >
      {/* The breakpoint widths are the minimum: the divider only widens the panel over the charts. */}
      <PanelResizeHandle panel={panel} onResize={setPanelWidth} onDragging={setDragging} />
      <ReplayInspectorSidebarTabs
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        cornerCount={noCorners ? null : cornerCount}
        onClosePanel={() => {
          setActiveTab('map');
        }}
      />

      {/* One tree for every tab: the map keeps its place, so opening Corners never reloads its 3D view. */}
      <div className={`flex-1 flex flex-col min-h-0 overflow-hidden ${isDoublePanel ? 'md:flex-row' : ''}`}>
        {/* LEFT SUB-PANEL: GPS Map / 3D View (takes all resize delta) */}
        <div className={`flex-1 min-w-0 flex flex-col min-h-0 p-0 gap-0 overflow-hidden ${isDoublePanel ? 'border-b md:border-b-0 md:border-r border-lmu-border' : ''}`}>
          {mapContainer}
        </div>

        {/* RIGHT SUB-PANEL: Corners (fixed width on desktop so resizing only alters the map/3D view) */}
        {isDoublePanel && (
          <div ref={pane} data-corner-panel="" onClickCapture={rememberRow} className="flex-1 md:flex-none md:shrink-0 md:w-[350px] lg:w-[400px] xl:w-[440px] 2xl:w-[490px] min-w-0 flex flex-col min-h-0 overflow-hidden">
            {activeTab === 'corners' && !noCorners && (
              <CornerPanelHeader
                cornerSubView={cornerSubView}
                setCornerSubView={setCornerSubView}
                selectedCorner={selectedCorner}
                cornerLinkNotice={cornerLinkNotice}
                comparisonIncompatibleReason={comparisonIncompatibleReason}
                baselineError={baselineError}
                onRetryBaseline={onRetryBaseline}
              />
            )}
            {cornerSubView === 'insight' ? (
              selectedCorner && trajectory ? (
                <CornerInsightSelected
                  trajectory={trajectory}
                  baselineTrajectory={baselineTrajectory}
                  isSelfAnalysis={isSelfAnalysis}
                  corner={selectedCorner}
                  pinnedTurnLabel={pinnedTurnLabel}
                  insightIndex={insightState.index}
                  insightLoading={insightState.loading}
                  insightReason={insightState.reason}
                  onRetryInsight={insightState.retry}
                  selectedDriverSlot={selectedDriverSlot}
                  selectableLaps={selectableLaps}
                  onPickHistoryPass={handlePickHistoryPass}
                  onClose={() => handleSelectCorner(null)}
                />
              ) : (
                <CornerInsightOverview
                  trajectory={trajectory}
                  baselineTrajectory={baselineTrajectory}
                  isSelfAnalysis={isSelfAnalysis}
                  lapSegments={lapSegments} totalDeltaSec={totalDeltaSec}
                  cornerSegments={cornerSegments}
                  insightIndex={insightState.index}
                  selectedDriverSlot={selectedDriverSlot}
                  onSelectCorner={handleSelectCorner}
                />
              )
            ) : cornerSubView === 'technique' ? (
              <CornerTechniquePanel
                cornerSegments={cornerSegments}
                selectedCorner={selectedCorner}
                isCompareMode={!isSelfAnalysis}
                primaryLabel={trajectory?.currentLap ? `L${trajectory.currentLap}` : 'Lap'}
                baselineLabel={baselineIdentity(baselineTrajectory,
                  baselineTrajectory?.sessionId === trajectory?.sessionId ? insightState.index : null)}
                onSelectCorner={handleSelectCorner}
                onClose={() => handleSelectCorner(null)}
              />
            ) : (
              <ConsistencyPanel
                sectorsOnly={noCorners}
                sequencesOnly={cornerSegments[0]?.segmentKind === 'turns'} officialOnly={cornerSegments[0]?.segmentKind === 'turns'}
                selectedTurnId={turn?.id}
                onSelectTurn={(id, parent) => {
                  setTurn({ id, parent });
                  if (selectedCornerNumber !== parent) handleSelectCorner(parent);
                }}
                stats={consistencyStats}
                cornerStats={cornerConsistencyStats}
                isLoadingCornerStats={isCornerConsistencyLoading || insightState.loading}
                cornerStatsUnavailableReason={insightState.reason ?? cornerConsistencyUnavailableReason}
                onSelectCorner={handleSelectCorner}
                onSelectBaselineLap={handleSelectBaselineLap}
                formatLapTime={formatLapTime}
                trackPoints={trajectory?.points}
                trackBounds={trajectory?.bounds}
                trackLengthM={trajectory?.trackLengthM}
                availableLaps={availableConsistencyLaps}
                excludedLaps={excludedConsistencyLaps}
                onToggleLapExclusion={toggleConsistencyLap}
                currentLapNumber={trajectory?.currentLap}
                selectedCornerNumber={selectedCornerNumber}
                insightIndex={insightState.index}
                selectedDriverSlot={slot}
                selectableLaps={selectableLaps}
                onPickHistoryPass={handlePickHistoryPass}
                onCloseCorner={() => handleSelectCorner(null)}
                className="flex-1 min-h-0"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
