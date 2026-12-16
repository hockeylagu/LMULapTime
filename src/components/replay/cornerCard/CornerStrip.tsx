import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { StripCell } from './cornerInsight.js';
import { MIN_USUAL_PASSES } from './cornerInsight.js';
import { marksText } from './cornerCardText.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';

export interface CornerStripProps {
  cells: StripCell[];
  /** Optional sequence/turn label for the chart header (e.g. "SQ1"). */
  title?: string;
  /** Condition-matched session usual time (s); null when fewer than 3 eligible passes exist. */
  usualSec?: number | null;
  /** Population standard deviation (s) from >= 2 eligible (or filtered) passes. */
  spreadSec?: number | null;
  /** Count of eligible passes in this condition (used for "N of 3 eligible" messaging). */
  eligibleCount?: number;
  /** Condition label for the series. */
  condition?: 'wet' | 'dry';
  /** Optional user-excluded laps (Consistency): drawn hollow/dim without moving the usual line. */
  excludedLaps?: ReadonlySet<number>;
  /** Optional set of selectable laps; laps outside this set are disabled with a reason. */
  selectableLaps?: ReadonlySet<number>;
  /** Compact mode for the 288 px map/3D overlay card. */
  compact?: boolean;
  marksInContext?: boolean;
  onPick?: (cell: StripCell) => void;
}

function cellSummary(cell: StripCell, excluded: boolean, unavailable: boolean): string {
  const delta = cell.deltaSec === null ? '' : `, ${formatSigned(cell.deltaSec, 3)} s vs usual`;
  const marks = marksText(cell.marks, cell.counts && !excluded);
  const exclNote = excluded && cell.counts ? 'excluded by filter' : '';
  const jumpNote = unavailable ? 'lap telemetry unavailable' : '';
  const extra = [marks, exclNote, jumpNote].filter(Boolean).join(' · ');
  return `Lap ${cell.lapNumber}: ${cell.timeSec.toFixed(3)} s${delta}${extra ? ` (${extra})` : ''}`;
}

/**
 * Shared pass-history deviation chart for one corner across laps (Insight, Consistency, 2D/3D
 * overlays, and race replay). Matches corner-panel.html: neutral stems and dots around a dashed
 * Usual line (Slower above, Faster below on a symmetric linear seconds scale), blue active lap,
 * pit dividers, hollow dim excluded marks, and hover/focus reasons.
 */
export const CornerStrip: React.FC<CornerStripProps> = ({
  cells,
  title,
  usualSec,
  spreadSec,
  eligibleCount,
  condition,
  excludedLaps,
  selectableLaps,
  compact = false, marksInContext = false,
  onPick,
}) => {
  const [inspectedLap, setInspectedLap] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const currentCell = useMemo(() => cells.find(c => c.current) ?? null, [cells]);
  const inspectedCell = useMemo(
    () => (inspectedLap !== null ? cells.find(c => c.lapNumber === inspectedLap) ?? null : null),
    [cells, inspectedLap],
  );

  const resolvedUsual = useMemo(() => {
    if (usualSec !== undefined) return usualSec;
    const sample = cells.find(c => c.deltaSec !== null);
    return sample && sample.deltaSec !== null ? sample.timeSec - sample.deltaSec : null;
  }, [usualSec, cells]);

  const resolvedEligibleCount = useMemo(
    () => eligibleCount ?? cells.filter(c => c.counts).length,
    [eligibleCount, cells],
  );

  const hasUsual = resolvedUsual !== null;

  // Keep the scale independent of selection and manual exclusions. A long pit pass
  // should not flatten every other lap. Triangles mark values outside the close view.
  const [fullRange, setFullRange] = useState(false);
  const range = useMemo(() => {
    const values = cells.flatMap(c => c.deltaSec != null && Number.isFinite(c.deltaSec)
      ? [Math.abs(c.deltaSec)] : []).sort((a, b) => a - b);
    const extent = Math.max(values.at(-1) ?? 0, 0.01);
    const typical = values[Math.floor((values.length - 1) * 0.8)] ?? 0;
    const close = Math.max(0.01, Math.ceil(typical * 1.25 * 100) / 100);
    return { extent, close: values.length >= 5 && extent > close * 2 ? close : extent };
  }, [cells]);
  const { extent, close } = range;
  const cropped = !fullRange && close < extent;
  const maxAbsDelta = cropped ? close : extent;

  const currentNumber = currentCell?.lapNumber;
  useEffect(() => {
    const host = scrollRef.current;
    if (!host || currentNumber == null) return;
    const reveal = () => {
      const active = host.querySelector<HTMLElement>(`[data-lap="${currentNumber}"]`);
      if (!active || !host.clientWidth) return;
      const left = active.getBoundingClientRect().left - host.getBoundingClientRect().left;
      if (left < 0 || left + active.offsetWidth > host.clientWidth) host.scrollLeft += left - (host.clientWidth - active.offsetWidth) / 2;
    };
    reveal();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(host);
    return () => observer.disconnect();
  }, [currentNumber]);

  if (cells.length === 0) return null;

  const plotH = compact ? 86 : 134;
  const padY = compact ? 8 : 10;
  const midY = Math.round(plotH / 2);
  const usableHalf = midY - padY;
  const minWidth = cells.length * (compact ? 16 : 18);
  const colW = 100 / cells.length;

  const activeCell = inspectedCell ?? currentCell;
  const activeExcluded = activeCell ? !activeCell.counts || Boolean(excludedLaps?.has(activeCell.lapNumber)) : false;
  const activeMarks = activeCell ? marksText(activeCell.marks, !activeExcluded, false) : '';
  const condLabel = condition && !marksInContext ? (condition === 'wet' ? 'Wet' : 'Dry') : null;
  const headerLeft = [title, condLabel].filter(Boolean).join(' · ');

  return (
    <div className={`border-t border-lmu-border ${compact ? 'px-2.5 py-2' : 'px-4 py-4'} select-none`} data-testid="corner-strip">
      {/* Header: sequence & condition on left, Usual time (or eligible count) on right */}
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1 text-xs">
        <span className="font-semibold uppercase tracking-wider text-lmu-muted truncate">{headerLeft || 'Pass history'}</span>
        {hasUsual ? (
          <span className="font-mono tabular-nums text-lmu-text-soft shrink-0">Usual {resolvedUsual.toFixed(3)} s</span>
        ) : (
          <span className="text-lmu-muted shrink-0">{resolvedEligibleCount} of {MIN_USUAL_PASSES} eligible for usual</span>
        )}
      </div>

      {hasUsual && close < extent && (
        <button type="button" aria-pressed={fullRange} aria-label="Full pass history range"
          title="Show or hide the full range. Triangles mark passes beyond the displayed scale."
          onClick={() => setFullRange(value => !value)}
          className={`mb-1 flex w-full items-center justify-between gap-1 rounded text-xs text-lmu-muted hover:text-lmu-text ${FOCUS_RING}`}>
          <span>{cropped ? `▲ Beyond ±${close.toFixed(2)} s` : 'All passes in range'}</span>
          <span className="text-sky-400">{cropped ? 'Full range' : 'Zoom in'}</span>
        </button>
      )}
      {!hasUsual ? (
        <div ref={scrollRef} className="flex items-center gap-1 overflow-x-auto pb-1 custom-scrollbar">
          {cells.map(cell => {
            const isExcluded = !cell.counts || Boolean(excludedLaps?.has(cell.lapNumber));
            const unavailable = Boolean(selectableLaps && !cell.current && !selectableLaps.has(cell.lapNumber));
            const label = cellSummary(cell, isExcluded, unavailable);
            const chipClass = `shrink-0 rounded border px-1.5 py-0.5 font-mono text-[11px] tabular-nums transition-colors ${
              cell.current
                ? 'border-sky-400 bg-sky-400/15 text-sky-400 font-semibold'
                : isExcluded
                  ? 'border-lmu-border/50 text-lmu-muted/60 border-dashed'
                  : 'border-lmu-border text-lmu-text-soft hover:border-lmu-text-soft'
            } ${FOCUS_RING}`;
            return (
              <React.Fragment key={cell.lapNumber}>
                {onPick ? (
                  <button
                    type="button" data-lap={cell.lapNumber} aria-label={label} title={label} disabled={unavailable}
                    onClick={() => onPick(cell)}
                    onMouseEnter={() => setInspectedLap(cell.lapNumber)} onMouseLeave={() => setInspectedLap(null)}
                    onFocus={() => setInspectedLap(cell.lapNumber)} onBlur={() => setInspectedLap(null)}
                    className={`${chipClass} ${unavailable ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    L{cell.lapNumber} · {cell.timeSec.toFixed(3)}s
                  </button>
                ) : (
                  <span data-lap={cell.lapNumber} title={label} className={chipClass}>L{cell.lapNumber} · {cell.timeSec.toFixed(3)}s</span>
                )}
                {cell.pitAfter && <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-lmu-text-soft" />}
              </React.Fragment>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-[44px_minmax(0,1fr)] items-stretch gap-1">
          {/* Direction labels matching corner-panel.html */}
          <div className="relative text-[11px] text-lmu-text-soft text-right pr-1" style={{ height: plotH }} aria-hidden="true">
            <span className="absolute right-1 top-1 leading-none">Slower</span>
            <span className="absolute right-1 leading-none -translate-y-1/2" style={{ top: midY }}>Usual</span>
            <span className="absolute right-1 bottom-1 leading-none">Faster</span>
          </div>

          <div ref={scrollRef} className="min-w-0 overflow-x-auto custom-scrollbar">
            <div className="relative" style={{ minWidth }}>
              <svg width="100%" height={plotH} className="block overflow-visible" role="img"
                aria-label={`Pass history deviations around usual ${resolvedUsual.toFixed(3)} s (${cells.length} laps)`}>
                <line x1={0} x2="100%" y1={midY} y2={midY} stroke="currentColor" className="text-lmu-muted/60" strokeWidth={1} strokeDasharray="3 3" />
                {cells.map((cell, idx) => {
                  const cx = `${(idx + 0.5) * colW}%`;
                  const isExcluded = !cell.counts || Boolean(excludedLaps?.has(cell.lapNumber));
                  const delta = cell.deltaSec;
                  const outside = delta != null && Math.abs(delta) > maxAbsDelta;
                  const cy = midY - Math.max(-1, Math.min(1, (delta ?? 0) / maxAbsDelta)) * usableHalf;
                  const isCurrent = cell.current;
                  const color = isCurrent ? '#77d3ff' : isExcluded ? 'rgba(148,163,184,0.62)' : '#9aa8bd';
                  return (
                    <g key={cell.lapNumber}>
                      {isCurrent && <rect x={`${idx * colW}%`} y={0} width={`${colW}%`} height={plotH} rx={3} fill="rgba(87,190,255,0.09)" />}
                      {delta !== null && (
                        <>
                          <line x1={cx} x2={cx} y1={midY} y2={cy} stroke={color} strokeOpacity={isCurrent ? 1 : 0.75} strokeWidth={isCurrent ? 2 : 1.5} />
                          {outside ? (
                            <svg x={cx} y={cy} width="1" height="1" overflow="visible">
                              <path d="M0 -5 L4 3 H-4 Z" transform={delta < 0 ? 'rotate(180)' : undefined}
                                stroke={isCurrent ? '#e0f2fe' : color} fill={isExcluded ? 'none' : color} />
                            </svg>
                          ) : <circle cx={cx} cy={cy} r={isCurrent ? 4 : 3} fill={isExcluded ? 'none' : color} stroke={isCurrent ? '#e0f2fe' : color} strokeWidth={isCurrent ? 1.5 : 1} />}
                        </>
                      )}
                      {cell.pitAfter && (
                        <line x1={`${(idx + 1) * colW}%`} x2={`${(idx + 1) * colW}%`} y1={2} y2={plotH - 2} stroke="#8793a4" strokeWidth={1} />
                      )}
                    </g>
                  );
                })}
              </svg>

              <div className="flex items-center" style={{ minWidth }}>
                {cells.map((cell, idx) => {
                  const isExcluded = !cell.counts || Boolean(excludedLaps?.has(cell.lapNumber));
                  const unavailable = Boolean(selectableLaps && !cell.current && !selectableLaps.has(cell.lapNumber));
                  const label = cellSummary(cell, isExcluded, unavailable);
                  const showTick = !compact || cell.current || idx % 2 === 0 || idx === cells.length - 1;
                  const cls = `flex items-center justify-center h-4 font-mono text-xs tabular-nums rounded transition-colors ${
                    cell.current ? 'text-sky-400 font-bold bg-sky-400/10' : isExcluded ? 'text-lmu-muted/50' : 'text-lmu-muted hover:text-lmu-text'
                  } ${FOCUS_RING}`;
                  return (
                    <div key={cell.lapNumber} data-lap={cell.lapNumber} style={{ width: `${colW}%` }} className="relative shrink-0 flex justify-center">
                      {onPick ? (
                        <button
                          type="button" aria-label={label} title={label} disabled={unavailable}
                          onClick={() => onPick(cell)}
                          onMouseEnter={() => setInspectedLap(cell.lapNumber)} onMouseLeave={() => setInspectedLap(null)}
                          onFocus={() => setInspectedLap(cell.lapNumber)} onBlur={() => setInspectedLap(null)}
                          style={{ height: plotH + 16, paddingTop: plotH, marginTop: -plotH }}
                          className={`${cls} w-full ${unavailable ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          {showTick ? cell.lapNumber : ''}
                        </button>
                      ) : (
                        <span title={label} className={cls}>{showTick ? cell.lapNumber : ''}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer readout: active/inspected lap on left (omitted in compact mode when already shown in card header), spread on right */}
      {((!compact && activeCell) || (compact && inspectedCell) || spreadSec != null) && (
        <div className="mt-1.5 pt-1.5 border-t border-lmu-border/60 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums">
          {(!compact && activeCell) || (compact && inspectedCell) ? (
            <span className={(inspectedCell ?? activeCell)!.current ? 'text-sky-400' : 'text-lmu-text-soft'}>
              Lap {(inspectedCell ?? activeCell)!.lapNumber} · {(inspectedCell ?? activeCell)!.timeSec.toFixed(3)} s
              {(inspectedCell ?? activeCell)!.deltaSec !== null ? ` (${formatSigned((inspectedCell ?? activeCell)!.deltaSec!, 3)} s)` : ''}
            </span>
          ) : <span />}
          {spreadSec !== null && spreadSec !== undefined && (
            <span className="text-lmu-text-soft" title="Population standard deviation across active eligible passes">
              Spread ±{spreadSec.toFixed(3)} s
            </span>
          )}
        </div>
      )}
      {activeMarks && (!(marksInContext || compact) || (inspectedCell && !inspectedCell.current)) && (
        <div className="mt-1 text-xs text-lmu-warn truncate">{activeMarks}</div>
      )}
    </div>
  );
};
