import React from 'react';
import { ReplayTrajectoryPoint } from '../../../../shared/types/index.js';
import { PointComparison } from '../../../utils/replayComparison.js';
import { CornerSegmentComparison, StraightSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { cornerName } from '../../../utils/cornerAnalysis/helpers.js';
import type { TelemetryChartPathsResult } from './telemetryChartTypes.js';
import { TelemetryStripToolbar } from './TelemetryStripToolbar.js';
import { TelemetryChannelRenderer } from './TelemetryChannelRenderer.js';
import { ChannelTitleContext } from './channels/ChannelTitle.js';
import { TelemetryCornerStrip } from './TelemetryCornerStrip.js';
import { TelemetryChannelId, TelemetryPreset } from './presets/telemetryPresets.js';
import { TelemetryResolution } from './telemetryResolution.js';
import { TelemetryScrubCursor } from './TelemetryScrubCursor.js';
import type { SteeringWheelRanges } from './channels/inputs/steerDegrees.js';

/** Where a marker line sits; one on the strip's last point hugs the right edge so it stays visible. */
const edgeStyle = (pct: number): React.CSSProperties => (pct >= 100 ? { right: 0 } : { left: `${pct}%` });

export interface TelemetryStripViewProps {
  points: ReplayTrajectoryPoint[];
  currentPoint?: ReplayTrajectoryPoint;
  safeIndex: number;
  viewStart: number;
  viewEnd: number;
  isCursorInView: boolean;
  cursorPct: number;
  currentComparison?: PointComparison | null;
  pointComparisons: PointComparison[];
  paths: TelemetryChartPathsResult;
  sectors?: { s1Frame: number; s2Frame: number };
  cornerSegments?: CornerSegmentComparison[];
  isCornersLoading?: boolean;
  initialStraight?: StraightSegmentComparison | null;
  selectedCornerNumber?: number | null;
  onSelectCorner?: (cornerNumber: number | null) => void;
  onJumpToDistance?: (distM: number) => void;
  cumDists?: number[];
  currentDistM?: number;
  selectedCornerMarkers?: { cornerNumber: number; label?: string; entryFrame: number; minFrame: number; exitFrame: number } | null;
  interactionMode: 'scrub' | 'zoom';
  setInteractionMode: (mode: 'scrub' | 'zoom') => void;
  isZoomed: boolean;
  onResetZoom: () => void;
  onStepIndex?: (delta: number) => void;
  hasBaseline: boolean;
  telemetryResolution?: TelemetryResolution;
  onChangeResolution?: (res: TelemetryResolution) => void;
  vcrRawPointsCount?: number;
  vcrRawSampleRateHz?: number;
  duckdbRawPointsCount?: number;
  duckdbRawSampleRateHz?: number;
  isFullResolution?: boolean;
  currentTimeSec?: number;
  totalFrames?: number;
  headerContent?: React.ReactNode;
  /** Marker A line and its readout, drawn over the charts. */
  markerOverlay?: React.ReactNode;
  /** Set / move / clear marker A, shown in the toolbar. */
  markerButton?: React.ReactNode;
  dragSelection?: { startPct: number; currentPct: number; startX: number; currentX: number } | null;
  markerPcts: {
    s1Pct: number | null;
    s2Pct: number | null;
    cornerEntryPct: number | null;
    cornerMinPct: number | null;
    cornerExitPct: number | null;
  };
  activeChannels?: TelemetryChannelId[];
  presets?: TelemetryPreset[];
  activePresetId?: string;
  onSelectPreset?: (presetId: string) => void;
  onOpenManageModal?: () => void;
  source?: 'vcr' | 'duckdb';
  duckdbFilename?: string;
  hasDuckDb?: boolean;
  duckdbUnavailableReason?: string;
  onSelectSource?: (source: 'duckdb' | 'vcr') => void;
  steeringWheelRanges?: SteeringWheelRanges;
}

const DEFAULT_CHANNELS: TelemetryChannelId[] = ['speed', 'delta', 'throttle', 'brake', 'steer', 'gear'];

export const TelemetryStripView: React.FC<TelemetryStripViewProps> = ({
  points, currentPoint, safeIndex, viewStart, viewEnd, isCursorInView, cursorPct,
  currentComparison, pointComparisons, paths, sectors, cornerSegments, isCornersLoading, initialStraight,
  selectedCornerNumber, onSelectCorner, onJumpToDistance, cumDists, currentDistM,
  selectedCornerMarkers, interactionMode, setInteractionMode, isZoomed, onResetZoom,
  onStepIndex, hasBaseline, telemetryResolution, onChangeResolution, isFullResolution, currentTimeSec, totalFrames, headerContent, markerOverlay, markerButton, dragSelection, markerPcts,
  vcrRawPointsCount, vcrRawSampleRateHz, duckdbRawPointsCount, duckdbRawSampleRateHz,
  activeChannels = DEFAULT_CHANNELS,
  presets, activePresetId, onSelectPreset, onOpenManageModal, source, duckdbFilename,
  hasDuckDb, duckdbUnavailableReason, onSelectSource, steeringWheelRanges,
}) => {
  const { s1Pct, s2Pct, cornerEntryPct, cornerMinPct, cornerExitPct } = markerPcts;
  const markerName = selectedCornerMarkers ? cornerName(selectedCornerMarkers) : '';

  return (
    <>
      <TelemetryStripToolbar
        interactionMode={interactionMode}
        onChangeInteractionMode={setInteractionMode}
        isZoomed={isZoomed}
        viewStart={viewStart}
        viewEnd={viewEnd}
        spanTimeSec={points[viewStart]?.timeSec !== undefined && points[viewEnd]?.timeSec !== undefined ? (points[viewEnd].timeSec || 0) - (points[viewStart].timeSec || 0) : undefined}
        onResetZoom={onResetZoom}
        onStepIndex={onStepIndex}
        telemetryResolution={telemetryResolution}
        onChangeResolution={onChangeResolution}
        pointsCount={points.length}
        vcrRawPointsCount={vcrRawPointsCount}
        vcrRawSampleRateHz={vcrRawSampleRateHz}
        duckdbRawPointsCount={duckdbRawPointsCount}
        duckdbRawSampleRateHz={duckdbRawSampleRateHz}
        isFullResolution={isFullResolution}
        currentTimeSec={currentTimeSec}
        currentDistM={currentDistM}
        currentFrame={safeIndex + 1}
        totalFrames={totalFrames}
        headerContent={headerContent}
        markerButton={markerButton}
        presets={presets}
        activePresetId={activePresetId}
        onSelectPreset={onSelectPreset}
        onOpenManageModal={onOpenManageModal}
        source={source}
        duckdbFilename={duckdbFilename}
        hasDuckDb={hasDuckDb}
        duckdbUnavailableReason={duckdbUnavailableReason}
        onSelectSource={onSelectSource}
      />

      <div className="relative flex-1 min-h-0 h-full">
        <div className="relative h-full overflow-y-auto overflow-x-hidden bg-lmu-strip flex flex-col [&>*:not(.telemetry-corner-strip)]:flex-1 [&>*:not(.telemetry-corner-strip)]:min-h-[84px]">
        {activeChannels.map(channelId => (
          // Each chart's title stands it as the 3D trace beside it (`ChannelTitle`).
          <ChannelTitleContext.Provider key={channelId} value={channelId}><TelemetryChannelRenderer
            channelId={channelId}
            currentPoint={currentPoint}
            currentComparison={currentComparison}
            pointComparisons={pointComparisons}
            paths={paths}
            isCursorInView={isCursorInView}
            cursorPct={cursorPct}
            source={source}
            points={points}
            cornerSegments={cornerSegments}
            cumDists={cumDists}
            viewStart={viewStart}
            viewEnd={viewEnd}
            steeringWheelRanges={steeringWheelRanges}
          /></ChannelTitleContext.Provider>
        ))}

        {cornerEntryPct !== null && (
          <div style={{ left: `${cornerEntryPct}%` }} className="absolute top-3.5 bottom-0 w-[1px] bg-lmu-corner-entry/60 pointer-events-none z-10 border-l border-dashed border-lmu-corner-entry/60">
            <span className="absolute bottom-1 left-1 px-1 py-px rounded bg-lmu-corner-entry-strong/20 text-lmu-corner-entry-soft text-[10px] font-mono font-bold whitespace-nowrap">
              {`${markerName} IN`}
            </span>
          </div>
        )}
        {cornerMinPct !== null && (
          <div style={{ left: `${cornerMinPct}%` }} className="absolute top-3.5 bottom-0 w-[1px] bg-lmu-loss/70 pointer-events-none z-10 border-l border-dashed border-lmu-loss/70">
            <span className="absolute bottom-1 left-1 px-1 py-px rounded bg-lmu-loss-strong/20 text-lmu-loss-soft text-[10px] font-mono font-bold whitespace-nowrap">
              {`${markerName} APEX`}
            </span>
          </div>
        )}
        {cornerExitPct !== null && (
          <div style={edgeStyle(cornerExitPct)} className="absolute top-3.5 bottom-0 w-[1px] bg-lmu-gain/60 pointer-events-none z-10 border-l border-dashed border-lmu-gain/60">
            <span className={`absolute ${cornerExitPct >= 100 ? 'bottom-6 right-1' : 'bottom-1 left-1'} px-1 py-px rounded bg-lmu-gain-strong/20 text-lmu-gain-soft text-[10px] font-mono font-bold whitespace-nowrap`}>
              {`${markerName} OUT`}
            </span>
          </div>
        )}

        {dragSelection && (
          <div
            style={{ left: `${Math.min(dragSelection.startPct, dragSelection.currentPct)}%`, width: `${Math.abs(dragSelection.currentPct - dragSelection.startPct)}%` }}
            className="absolute top-3.5 bottom-0 bg-lmu-info-strong/25 border-x-2 border-lmu-info pointer-events-none z-40"
          />
        )}
        </div>

        <div className="absolute inset-0 pointer-events-none z-20">
          {s1Pct !== null && (
            <div style={{ left: `${s1Pct}%` }} className="absolute inset-y-0 w-[1px] bg-lmu-sector-1/50">
              <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-lmu-sector-1/20 text-lmu-sector-1 text-[10px] font-mono font-bold">S1</span>
            </div>
          )}
          {s2Pct !== null && (
            <div style={{ left: `${s2Pct}%` }} className="absolute inset-y-0 w-[1px] bg-lmu-sector-2/50">
              <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-lmu-sector-2/20 text-lmu-sector-2-text text-[10px] font-mono font-bold">S2</span>
            </div>
          )}
          {cornerEntryPct !== null && (
            <div style={{ left: `${cornerEntryPct}%` }} className="absolute inset-y-0 w-[1px] bg-lmu-corner-entry/60" />
          )}
          {cornerMinPct !== null && (
            <div style={{ left: `${cornerMinPct}%` }} className="absolute inset-y-0 w-[1px] bg-lmu-loss/70" />
          )}
          {cornerExitPct !== null && (
            <div style={edgeStyle(cornerExitPct)} className="absolute inset-y-0 w-[1px] bg-lmu-gain/60" />
          )}
        </div>

        {markerOverlay}
        {isCursorInView && (
          <TelemetryScrubCursor cursorPct={cursorPct} />
        )}
      </div>

      {(isCornersLoading || (cornerSegments && cornerSegments.length > 0) || Boolean(initialStraight)) && (
        <TelemetryCornerStrip
          corners={cornerSegments || []}
          isLoading={isCornersLoading}
          initialStraight={initialStraight}
          selectedCornerNumber={selectedCornerNumber}
          onSelectCorner={onSelectCorner}
          onJumpToDistance={onJumpToDistance}
          isCompareMode={hasBaseline}
          currentDistM={currentDistM}
          sectors={sectors}
          cumDists={cumDists}
          pointComparisons={pointComparisons}
        />
      )}
    </>
  );
};
