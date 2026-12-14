import React from 'react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { formatPacePercentage } from '../../../shared/domain/paceCategory.js';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import { CHART_TOOLTIP_SURFACE } from '../../utils/themeColors.js';
import { getCarClassBadgeConfig } from '../common/CarClassBadge.js';
import { raceClassTone } from '../replay/race/raceClassTone.js';
import type { PaceChartRow } from './carsPaceSeries.js';

export const formatPaceDay = (time: number): string => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(time);
/** A session's start: its day and time of day, so two sessions of one day read apart. */
const formatPaceSession = (time: number): string => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(time);

/** The two LMP2 classes share one hue: the ELMS line is the dashed one, on the chart and in every key to it. */
export const paceLineDash = (carClass: string): string | undefined => (carClass === 'LMP2_ELMS' ? '6 4' : undefined);

/** A short sample of a class's chart line: its hue, dashed where the line is. */
export const ClassStroke: React.FC<{ carClass: string }> = ({ carClass }) => (
  <span aria-hidden="true" className={`inline-block w-4 h-0 border-t-2 shrink-0 ${paceLineDash(carClass) ? 'border-dashed' : ''}`}
    style={{ borderColor: raceClassTone(carClass).hex }} />
);

export interface CarsPaceTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: PaceChartRow }[];
  /** The classes drawn, in the order of their lines. */
  classes: readonly string[];
  /** The class whose day bests are drawn as dots, when one is selected. */
  detailClass?: string;
  /** The rows are rated sessions, not driving days. */
  bySession?: boolean;
}

/** A driving day or a rated session: each class's level, and for the selected class the lap that was its best. */
export const CarsPaceTooltip: React.FC<CarsPaceTooltipProps> = ({ active, payload, classes, detailClass, bySession = false }) => {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const shown = classes.filter(carClass => row.levels[carClass] != null || row.bests[carClass]);
  if (!shown.length) return null;
  const detail = detailClass ? row.bests[detailClass] : undefined;

  return (
    <div className={`${CHART_TOOLTIP_SURFACE} p-3.5 space-y-2 min-w-[220px]`}>
      {/* A period's opening row has no session: it reads as a day, as by date. */}
      <p className="font-bold text-white text-sm">{bySession && Object.keys(row.bests).length ? formatPaceSession(row.time) : formatPaceDay(row.time)}</p>
      <table className="w-full font-mono tabular-nums">
        <thead>
          <tr className="text-[10px] font-sans font-bold uppercase tracking-wider text-lmu-muted">
            <th className="text-left font-bold">Class</th>
            <th className="text-right font-bold pl-4">Level</th>
            <th className="text-right font-bold pl-4">{bySession ? 'Session best' : 'Day best'}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(carClass => (
            <tr key={carClass}>
              <th scope="row" className="text-left font-sans font-semibold text-lmu-text-soft py-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <ClassStroke carClass={carClass} />
                  {getCarClassBadgeConfig(carClass)?.title ?? carClass}
                </span>
              </th>
              <td className="text-right font-bold text-white pl-4">{row.levels[carClass] != null ? formatPacePercentage(row.levels[carClass]) : '—'}</td>
              <td className="text-right text-lmu-text-soft pl-4">{row.bests[carClass] ? formatPacePercentage(row.bests[carClass].best.percentage) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {detail && (
        <div className="border-t border-lmu-border/60 pt-2 space-y-0.5">
          <p className="text-lmu-text-soft font-medium truncate max-w-[240px]" title={detail.best.track}>
            {getCircuitSpecification(null, null, null, null, detail.best.layoutKey).shortName}
          </p>
          <p className="text-lmu-muted truncate max-w-[240px]">{detail.best.car}</p>
          <p className="font-mono text-white font-bold tabular-nums">{formatTime(detail.best.lapTime)}</p>
          <p className="text-[11px] text-lmu-muted pt-1">
            {detail.sessions > 1 ? `Best of ${detail.sessions} sessions that day. ` : ''}Click to open the session.
          </p>
        </div>
      )}
    </div>
  );
};
