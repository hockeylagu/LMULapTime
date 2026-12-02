import React, { useCallback, useRef, useState } from 'react';
import { ArrowLeft, CloudRain, CloudSun, Info } from 'lucide-react';
import { ReplayDriverEntry, ReplayMetadata, ReplayTrajectoryData } from '../../../../shared/types/index.js';
import { CIRCUIT_SPECIFICATIONS } from '../../../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';
import { formatRain } from '../../../../shared/domain/lapConditions.js';
import { resolveDriverCarClass } from '../../../../shared/domain/vehicleMapping.js';
import { CarIdentity } from '../../vehicle/CarIdentity.js';
import { DROPDOWN_CONTENT_INSET, DROPDOWN_PANEL } from '../../common/dropdown/dropdownStyles.js';
import { useOutsidePress } from '../../common/dropdown/useAnchoredPanel.js';

export interface ReplayInspectorTitleProps {
  onClose: () => void;
  metadata: ReplayMetadata | null;
  trajectory: ReplayTrajectoryData | null;
  selectedDriver?: ReplayDriverEntry | null;
  /** Buttons right after Info. */
  actions?: React.ReactNode;
}

type CarSource = { vehicleId?: string; carType?: string; carClass?: string };

const formatBytes = (b: number): string => b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`;
const formatDuration = (s: number): string => `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, '0')}s`;

/** Track context stays visible; replay metadata is available in a keyboard-accessible disclosure. */
export const ReplayInspectorTitle: React.FC<ReplayInspectorTitleProps> = ({ onClose, metadata, trajectory, selectedDriver, actions }) => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const closeInfo = useCallback(() => { if (detailsRef.current) detailsRef.current.open = false; }, []);
  useOutsidePress(infoOpen, [detailsRef], closeInfo);
  const track = metadata?.displayTrack || metadata?.trackCourse || metadata?.trackName || 'Telemetry';
  // A defined layout by its short name; anything else (a mod, a test layout) as the replay names it.
  const spec = getCircuitSpecification(metadata?.trackVenue, metadata?.trackCourse, metadata?.sceneDesc, null, trajectory?.layoutKey);
  const heading = Object.prototype.hasOwnProperty.call(CIRCUIT_SPECIFICATIONS, spec.layoutKey) ? spec.shortName : track;
  const eventTitle = metadata?.eventInfo?.eventTitle;
  const weather = trajectory?.weatherCondition || metadata?.weatherCondition;
  const rain = trajectory?.maxRainIntensity ?? metadata?.maxRainIntensity;
  const air = trajectory?.ambientTemp ?? metadata?.ambientTemp;
  const surface = trajectory?.trackTemp ?? metadata?.trackTemp;
  const conditions = [
    weather,
    typeof rain === 'number' && Number.isFinite(rain) && rain > 0 ? `${formatRain(rain)} rain` : null,
    typeof air === 'number' && Number.isFinite(air) ? `${air.toFixed(1)}°C air` : null,
    typeof surface === 'number' && Number.isFinite(surface) ? `${surface.toFixed(1)}°C track` : null,
  ].filter(Boolean).join(' · ');
  const hasRain = weather === 'Wet' || weather === 'Dynamic Weather' || (rain ?? 0) > 0;

  // Name and class come from the same entry, so a multiclass replay never pairs one car's name with another's class.
  const slotDriver = typeof trajectory?.driverSlot === 'number'
    ? metadata?.drivers?.find(d => d.slot === trajectory.driverSlot)
    : undefined;
  const carSource = [
    selectedDriver,
    trajectory?.vehicleIdentity,
    metadata ? { carType: metadata.carType, carClass: metadata.carClass } : undefined,
    slotDriver,
    metadata?.drivers?.find(d => d.isPlayer),
    metadata?.drivers?.[0],
  ].find((source): source is CarSource => Boolean(source?.carType));
  const carType = carSource?.carType || null;
  const carClass = resolveDriverCarClass(carSource) || null;

  const hasSubline = Boolean(carType || conditions);

  return (
    <div className="flex items-center gap-4 min-w-0">
      {/* The page decides where Back goes: history back from the lap view, the lap view from the race replay. */}
      <button type="button" onClick={onClose} title="Return to previous page"
        className="flex items-center gap-1.5 py-1.5 text-lmu-muted hover:text-white text-xs shrink-0 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lmu-accent-text">
        <ArrowLeft className="w-4 h-4" /> Back
      </button>
      <div className="min-w-0">
        <h1 className="text-sm font-bold text-white truncate" title={track}>{heading}</h1>
        {hasSubline && (
          <div className="flex items-center gap-2 mt-0.5 text-xs min-w-0 leading-4">
            <CarIdentity carType={carType} carClass={carClass} nameClassName="text-white font-medium" className="shrink" linked />
            {carType && conditions && <span className="text-lmu-muted/60 shrink-0 select-none">·</span>}
            {conditions && (
              <div aria-label="Track conditions" className="flex items-center gap-1.5 text-[11px] text-lmu-text-soft shrink-0" title={conditions}>
                {hasRain ? <CloudRain aria-hidden="true" className="w-3 h-3 shrink-0 text-lmu-azure" /> : <CloudSun aria-hidden="true" className="w-3 h-3 shrink-0 text-lmu-muted" />}
                <span className="truncate">{conditions}</span>
              </div>
            )}
          </div>
        )}
      </div>
      <details ref={detailsRef} className="relative shrink-0" onToggle={event => setInfoOpen(event.currentTarget.open)} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          if (detailsRef.current) detailsRef.current.open = false;
          summaryRef.current?.focus();
        }
      }}>
        <summary ref={summaryRef} aria-expanded={infoOpen} className="list-none flex items-center gap-1.5 text-[11px] text-lmu-muted hover:text-white aria-expanded:text-white cursor-pointer rounded py-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lmu-accent-text [&::-webkit-details-marker]:hidden">
          <Info aria-hidden="true" className="w-3.5 h-3.5" /> Info
        </summary>
        <div className={`absolute top-full left-0 mt-1 w-[360px] max-h-[70vh] overflow-y-auto custom-scrollbar text-xs z-50 ${DROPDOWN_PANEL} ${DROPDOWN_CONTENT_INSET}`}>
          <h2 className="font-semibold text-white mb-3">Replay information</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-lmu-text-soft">
            {eventTitle && <><dt className="text-lmu-muted">Event</dt><dd>{eventTitle}</dd></>}
            {typeof metadata?.eventInfo?.splitNo === 'number' && <><dt className="text-lmu-muted">Split</dt><dd className="font-mono">Split {metadata.eventInfo.splitNo}</dd></>}
            {metadata && <>
              <dt className="text-lmu-muted">Duration</dt><dd className="font-mono">{formatDuration(metadata.durationSec)}</dd>
              <dt className="text-lmu-muted">File size</dt><dd className="font-mono">{formatBytes(metadata.fileSizeBytes)}</dd>
            </>}
          </dl>
        </div>
      </details>
      {actions}
    </div>
  );
};
