import { turnRange } from './cornerPresentation.js';
import React from 'react';
import type { CornerSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import { DASH } from '../cornerCard/cornerCardText.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';

export interface CornerTechniquePanelProps {
  cornerSegments: CornerSegmentComparison[];
  selectedCorner: CornerSegmentComparison | null;
  isCompareMode: boolean;
  primaryLabel?: string;
  baselineLabel?: string;
  onSelectCorner: (cornerNumber: number) => void;
  onClose?: () => void;
}

interface TechRow {
  label: string;
  primary: string;
  baseline: string;
  diff: string;
}

const fmtM = (val: number | null | undefined, decimals = 0): string =>
  val === null || val === undefined || !Number.isFinite(val) ? DASH : `${val.toFixed(decimals)} m`;

const fmtSignedDist = (delta: number | null | undefined, earlyWord = 'earlier', lateWord = 'later'): string => {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return DASH;
  const rounded = Math.round(delta);
  if (rounded === 0) return '±0 m';
  return `${Math.abs(rounded)} m ${rounded < 0 ? earlyWord : lateWord}`;
};

/**
 * Technique tab matching corner-panel.html:
 * - No selection: short sequence picker with a prompt to select one.
 * - Selected sequence: Entry, Rotation, and Exit measured inputs table (with loaded baseline
 *   if present, or absolute values on a single lap), plus collapsed timing and geometry.
 */
export const CornerTechniquePanel: React.FC<CornerTechniquePanelProps> = ({
  cornerSegments,
  selectedCorner,
  isCompareMode,
  primaryLabel = 'Lap',
  baselineLabel = 'Baseline',
  onSelectCorner,
  onClose,
}) => {
  if (cornerSegments.length === 0) {
    return <div className="p-4 text-xs text-lmu-muted">No corner placement is available for this lap yet.</div>;
  }

  if (!selectedCorner) {
    return (
      <div className="@container flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-lmu-border/60">
        <div className="px-4 py-3 text-xs font-semibold text-lmu-text">
          Select a sequence to inspect its technique.
        </div>
        <div role="list" aria-label="Sequence picker" className="divide-y divide-lmu-border/40">
          {cornerSegments.map(corner => {
            const turns = turnRange(corner.turnLabels);
            return (
              <button
                key={corner.cornerNumber} data-row={corner.cornerNumber}
                type="button"
                onClick={() => onSelectCorner(corner.cornerNumber)}
                className={`w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-[13px] hover:bg-lmu-card/70 transition-colors cursor-pointer ${FOCUS_RING}`}
              >
                <span className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono font-semibold text-lmu-text">{corner.label ?? `SQ${corner.cornerNumber}`}</span>
                  {turns && turns !== corner.label && <span className="text-lmu-muted [overflow-wrap:anywhere]">{turns}</span>}
                </span>
                <span className="text-lmu-muted" aria-hidden="true">›</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const c = selectedCorner;
  const seqLabel = c.label ?? `SQ${c.cornerNumber}`;
  const turnsLabel = turnRange(c.turnLabels);
  const brakeBeforeMin = c.primaryBrakingDistM !== null ? c.minDistM - c.primaryBrakingDistM : null;
  const baseBrakeBeforeMin = c.baselineBrakingDistM !== null && c.baselineMinDistM !== undefined
    ? c.baselineMinDistM - c.baselineBrakingDistM
    : null;
  const turnInBeforeMin = c.primaryTurnInDistM !== null && c.primaryTurnInDistM !== undefined ? c.minDistM - c.primaryTurnInDistM : null;
  const baseTurnInBeforeMin = c.baselineTurnInDistM !== null && c.baselineTurnInDistM !== undefined && c.baselineMinDistM !== undefined
    ? c.baselineMinDistM - c.baselineTurnInDistM
    : null;
  const throttleAfterMin = c.primaryThrottleOnDistM !== null ? c.primaryThrottleOnDistM - c.minDistM : null;
  const baseThrottleAfterMin = c.baselineThrottleOnDistM !== null && c.baselineMinDistM !== undefined
    ? c.baselineThrottleOnDistM - c.baselineMinDistM
    : null;

  const groups: Array<{ name: string; rows: TechRow[] }> = [
    {
      name: 'Entry · before minimum speed',
      rows: [
        {
          label: 'Braking',
          primary: fmtM(brakeBeforeMin),
          baseline: fmtM(baseBrakeBeforeMin),
          diff: fmtSignedDist(c.brakingPointDeltaM),
        },
        {
          label: 'Turn-in',
          primary: fmtM(turnInBeforeMin),
          baseline: fmtM(baseTurnInBeforeMin),
          diff: fmtSignedDist(c.turnInDeltaM),
        },
        {
          label: 'Trail braking',
          primary: fmtM(c.trailBrakeDistM),
          baseline: fmtM(c.baselineTrailBrakeDistM),
          diff: c.trailBrakeDistM == null || c.baselineTrailBrakeDistM == null ? DASH
            : formatSigned(c.trailBrakeDistM - c.baselineTrailBrakeDistM, 0, ' m'),
        },
      ],
    },
    {
      name: 'Rotation',
      rows: [
        {
          label: 'Min speed (km/h)',
          primary: c.hasMeasuredMinimum === false ? DASH : `${Math.round(c.primaryMinSpeedKmh)}`,
          baseline: c.baselineMinDistM == null ? DASH : `${Math.round(c.baselineMinSpeedKmh)}`,
          diff: c.hasMeasuredMinimum === false || c.baselineMinDistM == null ? DASH : formatSigned(c.minSpeedDeltaKmh, 0),
        },
        {
          label: 'Peak yaw (°/s)',
          primary: c.primaryPeakYawRateDeg !== undefined ? c.primaryPeakYawRateDeg.toFixed(1) : DASH,
          baseline: c.baselinePeakYawRateDeg !== undefined ? c.baselinePeakYawRateDeg.toFixed(1) : DASH,
          diff: c.peakYawRateDeltaDeg !== undefined ? formatSigned(c.peakYawRateDeltaDeg, 1) : DASH,
        },
        {
          label: 'Inside margin',
          primary: fmtM(c.primaryTrackUsage?.apexSpaceLeftM, 1),
          baseline: fmtM(c.baselineTrackUsage?.apexSpaceLeftM, 1),
          diff: c.apexSpaceDeltaM !== null && c.apexSpaceDeltaM !== undefined ? `${formatSigned(c.apexSpaceDeltaM, 1)} m` : DASH,
        },
      ],
    },
    {
      name: 'Exit · after minimum speed',
      rows: [
        {
          label: 'Full throttle',
          primary: fmtM(throttleAfterMin),
          baseline: fmtM(baseThrottleAfterMin),
          diff: fmtSignedDist(c.throttleOnDeltaM),
        },
        {
          label: 'Exit speed (km/h)',
          primary: `${Math.round(c.primaryExitSpeedKmh)}`,
          baseline: `${Math.round(c.baselineExitSpeedKmh)}`,
          diff: formatSigned(c.exitSpeedDeltaKmh, 0),
        },
        {
          label: 'Outside margin',
          primary: fmtM(c.primaryTrackUsage?.exitSpaceLeftM, 1),
          baseline: fmtM(c.baselineTrackUsage?.exitSpaceLeftM, 1),
          diff: c.exitSpaceDeltaM !== null && c.exitSpaceDeltaM !== undefined ? `${formatSigned(c.exitSpaceDeltaM, 1)} m` : DASH,
        },
      ],
    },
  ];

  const columns = isCompareMode
    ? 'grid-cols-[minmax(0,1fr)_3rem_3rem_6.5rem] @[400px]:grid-cols-[1.45fr_0.75fr_0.75fr_1.2fr]'
    : 'grid-cols-[1.6fr_1fr]';
  const grid = `grid items-center gap-1 px-3 @[400px]:gap-2 @[400px]:px-4 ${columns}`;
  const netDelta = c.rawTimeDeltaSec ?? c.timeDeltaSec;

  return (
    <div className="@container flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-lmu-border/60">
      {onClose && <button type="button" aria-label="Back to all sequences" onClick={onClose} className="w-full text-left px-4 py-2.5 text-[13px] text-sky-400 hover:underline">‹ All {c.segmentKind === 'turns' ? 'turns' : 'sequences'}</button>}
      <div className="px-4 py-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-semibold text-lmu-text">{seqLabel}</span>
            {turnsLabel && turnsLabel !== seqLabel && <span className="text-xs text-lmu-muted [overflow-wrap:anywhere]">{turnsLabel}</span>}
          </div>
          <p className="mt-0.5 text-xs text-lmu-muted">{isCompareMode ? `${primaryLabel} vs ${baselineLabel}` : `${primaryLabel} · absolute inputs`}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isCompareMode && (
            <span className={`font-mono text-xs font-semibold tabular-nums ${netDelta > 0 ? 'text-lmu-loss' : netDelta < 0 ? 'text-lmu-gain' : 'text-lmu-muted'}`}>
              {formatSigned(netDelta, 3)} s
            </span>
          )}
        </div>
      </div>

      {/* Column header */}
      <div className={`${grid} py-2 text-[11px] font-semibold uppercase tracking-wide text-lmu-muted`}>
        <span>Measurement</span>
        <span className="text-right">{isCompareMode ? primaryLabel : 'Value'}</span>
        {isCompareMode && <span className="text-right" title={baselineLabel}>
          {baselineLabel.match(/L\d+$/)?.[0] ?? 'Ref'}
        </span>}
        {isCompareMode && <span className="text-right">Difference</span>}
      </div>

      {groups.map(group => (
        <div key={group.name}>
          <div className="bg-lmu-card/80 px-3 @[400px]:px-4 py-1.5 text-[13px] leading-4 font-semibold text-lmu-text-soft">{group.name}</div>
          <div className="divide-y divide-lmu-border/40">
            {group.rows.map(row => (
              <div
                key={row.label}
                className={`${grid} py-2 text-xs @[400px]:text-[13px] leading-5`}
              >
                <span className="text-lmu-text-soft">{row.label}</span>
                <span className="font-mono tabular-nums text-right text-lmu-text">{row.primary}</span>
                {isCompareMode && <span className="font-mono tabular-nums text-right text-lmu-text-soft">{row.baseline}</span>}
                {isCompareMode && <span className="font-mono tabular-nums text-right text-lmu-text">{row.diff}</span>}
              </div>
            ))}
          </div>
        </div>
      ))}

      <details className="text-xs">
        <summary className="px-4 py-3 cursor-pointer font-semibold text-lmu-text-soft hover:bg-lmu-card/60">
          Timing and geometry
        </summary>
        {isCompareMode && <p className="px-4 pb-3 text-lmu-text-soft">
          Point distances use each lap’s minimum speed as the reference. Earlier and later compare the same points along the track.
        </p>}
        <div className="px-4 pb-3 space-y-1.5 text-lmu-muted font-mono tabular-nums">
          <div className="flex justify-between">
            <span className="font-sans">Direction &amp; arc</span>
            <span className="text-lmu-text capitalize">{c.turnDirection ?? DASH}{c.cornerAngleDeg ? ` · ${c.cornerAngleDeg}°` : ''}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans">Sequence length</span>
            <span className="text-lmu-text">{c.lengthM} m</span>
          </div>
          {c.trailBrakeDurationSec !== undefined && (
            <div className="flex justify-between">
              <span className="font-sans">Trail braking</span>
              <span className="text-lmu-text">{c.trailBrakeDurationSec.toFixed(2)} s</span>
            </div>
          )}
        </div>
      </details>
    </div>
  );
};
