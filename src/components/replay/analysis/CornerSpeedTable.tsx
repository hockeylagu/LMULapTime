import React from 'react';
import { Flag, ArrowUpRight } from 'lucide-react';
import { CornerSegmentComparison, LapSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { cornerName } from '../../../utils/cornerAnalysis/helpers.js';
import {
  speedDeltaClass,
  timeDeltaClass,
  formatSpeedDelta,
  formatTimeDelta,
  formatBrakingDelta,
  brakingDeltaClass,
  throttleDeltaClass,
  formatDistPoint,
} from './CornerTableFormatters.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { READOUT_LABEL } from '../../common/labelStyles.js';

export interface CornerSpeedTableProps {
  segments: LapSegmentComparison[];
  primaryLabel?: string;
  baselineLabel?: string;
  // No baseline lap to compare against - shows absolute entry/min/exit speed and brake/
  // throttle point/segment length instead of deltas (which would always read zero).
  selfAnalysis?: boolean;
  onSelectDistance?: (distM: number) => void;
  selectedCornerNumber?: number | null;
  onSelectCorner?: (cornerNumber: number) => void;
  selectedCornerChart?: React.ReactNode;
  className?: string;
}

export const CornerSpeedTable: React.FC<CornerSpeedTableProps> = ({
  segments,
  primaryLabel = 'My Lap',
  baselineLabel = 'Baseline',
  selfAnalysis = false,
  onSelectDistance,
  selectedCornerNumber,
  onSelectCorner,
  selectedCornerChart,
  className = '',
}) => {
  const [tableMode, setTableMode] = React.useState<'speed' | 'technique'>('speed');

  if (!segments || segments.length === 0) {
    return (
      <div className={`flex items-center justify-center h-32 text-lmu-muted text-xs text-center px-4 ${className}`}>
        No corners for this lap: it needs detailed track data, and the track's corner list.
      </div>
    );
  }

  const totalTimeDelta = segments.reduce((sum, s) => sum + s.timeDeltaSec, 0);

  // Only the genuinely egregious losses deserve the quick-jump shortlist; tiny deltas are
  // just noise and make the list look like a catch-all for every corner in the lap.
  const worstCorners: CornerSegmentComparison[] = selfAnalysis
    ? []
    : segments
        .filter((s): s is CornerSegmentComparison => s.type === 'corner' && s.timeDeltaSec >= 0.08)
        .sort((a, b) => b.timeDeltaSec - a.timeDeltaSec)
        .slice(0, 3);

  return (
    <div className={`flex flex-col min-h-0 ${className}`}>
      <div className="flex items-center justify-between px-3 py-1.5 shrink-0 text-[11px] font-mono text-lmu-muted border-b border-lmu-border/60 gap-2">
        <span className="truncate">{selfAnalysis ? primaryLabel : `${primaryLabel} vs ${baselineLabel}`}</span>
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => setTableMode('speed')}
              aria-pressed={tableMode === 'speed'}
              className={`px-2 h-6 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                tableMode === 'speed' ? 'bg-lmu-raised text-lmu-text font-semibold' : 'text-lmu-muted hover:text-lmu-text'
              } ${FOCUS_RING}`}
            >
              Speed
            </button>
            <button
              onClick={() => setTableMode('technique')}
              aria-pressed={tableMode === 'technique'}
              className={`px-2 h-6 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                tableMode === 'technique' ? 'bg-lmu-raised text-lmu-text font-semibold' : 'text-lmu-muted hover:text-lmu-text'
              } ${FOCUS_RING}`}
            >
              Technique
            </button>
          </div>
          {!selfAnalysis && (
            <span className={`font-bold ${timeDeltaClass(totalTimeDelta)}`}>
              Whole lap: {formatTimeDelta(totalTimeDelta)}
            </span>
          )}
        </div>
      </div>

      {worstCorners.length > 0 && (
        <div className="flex items-center gap-1.5 px-3 py-2 shrink-0 border-b border-lmu-border/60 overflow-x-auto">
          <span className={`${READOUT_LABEL} shrink-0`}>Costs the most</span>
          {worstCorners.map(c => (
            <button
              key={c.cornerNumber}
              onClick={() => {
                onSelectDistance?.(c.minDistM);
                onSelectCorner?.(c.cornerNumber);
              }}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold shrink-0 transition-colors cursor-pointer ${
                c.cornerNumber === selectedCornerNumber
                  ? 'bg-lmu-accent/20 border-lmu-accent text-lmu-text'
                  : 'bg-lmu-loss-strong/10 border-lmu-loss-strong/30 text-lmu-loss-soft hover:bg-lmu-loss-strong/20'
              } ${FOCUS_RING}`}
            >
              <Flag className="w-2.5 h-2.5" />
              {cornerName(c)} +{c.timeDeltaSec.toFixed(3)}s
            </button>
          ))}
        </div>
      )}

      <div className={selectedCornerChart ? 'shrink-0' : 'min-h-0 overflow-y-auto flex-1'}>
        <table className="w-full text-[11px] font-mono border-collapse">
          <thead className="sticky top-0 bg-lmu-card border-b border-lmu-border z-10">
            <tr className="text-lmu-muted uppercase tracking-wider text-[11px]">
              <th className="px-2 py-1.5 text-left">Segment</th>
              {tableMode === 'speed' ? (
                <>
                  <th className="px-2 py-1.5 text-right">Entry</th>
                  <th className="px-2 py-1.5 text-right">Min</th>
                  <th className="px-2 py-1.5 text-right">Exit/Top</th>
                  <th className="px-2 py-1.5 text-right">{selfAnalysis ? 'Brake' : 'Brake Δ'}</th>
                  <th className="px-2 py-1.5 text-right">{selfAnalysis ? 'Throttle' : 'Thr Δ'}</th>
                  <th className="px-2 py-1.5 text-right">{selfAnalysis ? 'Time' : 'Δ Time'}</th>
                </>
              ) : (
                <>
                  <th className="px-2 py-1.5 text-right">Arc / Dir</th>
                  <th className="px-2 py-1.5 text-right">Turn-In</th>
                  <th className="px-2 py-1.5 text-right">Head @ 15%</th>
                  <th className="px-2 py-1.5 text-right">Trail Brk</th>
                  <th className="px-2 py-1.5 text-right">Rot Δ</th>
                  <th className="px-2 py-1.5 text-right">{selfAnalysis ? 'Time' : 'Δ Time'}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {segments.map(s => (
              <tr
                key={s.segmentIndex}
                className={`border-t border-lmu-border/40 hover:bg-lmu-card/50 transition-colors cursor-pointer ${
                  s.type === 'corner' && s.cornerNumber === selectedCornerNumber ? 'bg-lmu-raised/60' : ''
                }`}
                onClick={() => {
                  onSelectDistance?.(s.type === 'corner' ? s.minDistM : Math.round((s.entryDistM + s.exitDistM) / 2));
                  if (s.type === 'corner') onSelectCorner?.(s.cornerNumber);
                }}
              >
                {s.type === 'corner' ? (
                  <>
                    <td className="px-2 py-1.5 font-bold text-lmu-text">
                      <span className="inline-flex items-center gap-1.5 flex-wrap">
                        <Flag className={`w-2.5 h-2.5 ${s.cornerNumber === selectedCornerNumber ? 'text-lmu-accent-text' : 'text-lmu-muted'}`} />
                        <span title={s.title}>{cornerName(s)}</span>
                      </span>
                    </td>
                    {tableMode === 'speed' ? (
                      <>
                        <td className="px-2 py-1.5 text-right">
                          <span className="text-lmu-text">{s.primaryEntrySpeedKmh}</span>
                          {!selfAnalysis && <span className={`ml-1 ${speedDeltaClass(s.entrySpeedDeltaKmh)}`}>{formatSpeedDelta(s.entrySpeedDeltaKmh)}</span>}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <span className="text-lmu-text">{s.primaryMinSpeedKmh}</span>
                          {!selfAnalysis && <span className={`ml-1 ${speedDeltaClass(s.minSpeedDeltaKmh)}`}>{formatSpeedDelta(s.minSpeedDeltaKmh)}</span>}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <span className="text-lmu-text">{s.primaryExitSpeedKmh}</span>
                          {!selfAnalysis && <span className={`ml-1 ${speedDeltaClass(s.exitSpeedDeltaKmh)}`}>{formatSpeedDelta(s.exitSpeedDeltaKmh)}</span>}
                        </td>
                        {selfAnalysis ? (
                          <>
                            <td className="px-2 py-1.5 text-right text-lmu-text">
                              {formatDistPoint(s.primaryBrakingDistM !== null ? s.minDistM - s.primaryBrakingDistM : null)}
                            </td>
                            <td className="px-2 py-1.5 text-right text-lmu-text">
                              {formatDistPoint(s.primaryThrottleOnDistM !== null ? s.primaryThrottleOnDistM - s.minDistM : null)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className={`px-2 py-1.5 text-right ${brakingDeltaClass(s.brakingPointDeltaM)}`}>
                              {formatBrakingDelta(s.brakingPointDeltaM)}
                            </td>
                            <td className={`px-2 py-1.5 text-right ${throttleDeltaClass(s.throttleOnDeltaM)}`}>
                              {formatBrakingDelta(s.throttleOnDeltaM)}
                            </td>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <td className="px-2 py-1.5 text-right text-lmu-text">
                          {s.cornerAngleDeg ? `${s.turnDirection === 'left' ? '↰' : '↱'} ${s.cornerAngleDeg}°` : '--'}
                        </td>
                        <td className="px-2 py-1.5 text-right text-lmu-text">
                          {s.primaryTurnInDistM !== null && s.primaryTurnInDistM !== undefined
                            ? `${Math.max(0, s.minDistM - s.primaryTurnInDistM)}m`
                            : '--'}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {s.primaryRotationAtThrottlePct !== null && s.primaryRotationAtThrottlePct !== undefined ? (
                            <span className="text-lmu-text">
                              {s.primaryRotationAtThrottlePct}%
                            </span>
                          ) : '--'}
                        </td>
                        <td className="px-2 py-1.5 text-right text-lmu-text">
                          {s.trailBrakeDistM ? `${s.trailBrakeDistM}m` : '--'}
                        </td>
                        <td className={`px-2 py-1.5 text-right ${timeDeltaClass(s.phaseTiming?.rotation.timeDeltaSec ?? 0)}`}>
                          {s.phaseTiming ? formatTimeDelta(s.phaseTiming.rotation.timeDeltaSec) : '--'}
                        </td>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <td className="px-2 py-1.5 font-semibold text-lmu-muted">
                      <span className="inline-flex items-center gap-1">
                        <ArrowUpRight className="w-2.5 h-2.5" />
                        Straight ({s.lengthM}m)
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right text-lmu-muted">--</td>
                    <td className="px-2 py-1.5 text-right text-lmu-muted">--</td>
                    <td className="px-2 py-1.5 text-right">
                      <span className="text-lmu-text">{s.primaryTopSpeedKmh}</span>
                      {!selfAnalysis && <span className={`ml-1 ${speedDeltaClass(s.topSpeedDeltaKmh)}`}>{formatSpeedDelta(s.topSpeedDeltaKmh)}</span>}
                      {/* Top speed can occur mid-straight (lift before braking) - show the actual
                          exit-boundary speed too when it differs, e.g. the lap's finish-line straight. */}
                      {Math.abs(s.primaryTopSpeedKmh - s.primaryExitSpeedKmh) >= 1 && (
                        <div className="text-[10px] leading-tight text-lmu-muted">
                          exit {s.primaryExitSpeedKmh}
                          {!selfAnalysis && <span className={`ml-0.5 ${speedDeltaClass(s.exitSpeedDeltaKmh)}`}>{formatSpeedDelta(s.exitSpeedDeltaKmh)}</span>}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right text-lmu-muted">--</td>
                    <td className="px-2 py-1.5 text-right text-lmu-muted">--</td>
                  </>
                )}
                {selfAnalysis ? (
                  <td className="px-2 py-1.5 text-right font-bold text-lmu-text">{s.primaryTimeSec.toFixed(3)}s</td>
                ) : (
                  <td className={`px-2 py-1.5 text-right font-bold ${timeDeltaClass(s.timeDeltaSec)}`}>
                    {formatTimeDelta(s.timeDeltaSec)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {selectedCornerChart && (
        <div className="flex-1 min-h-0 overflow-y-auto border-t border-lmu-border/60">
          {selectedCornerChart}
        </div>
      )}
    </div>
  );
};
