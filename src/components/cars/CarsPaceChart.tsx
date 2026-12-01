import React, { useMemo, useState } from 'react';
import { TrendingDown } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CarClassPace } from '../../../shared/types/cars/carsOverview.js';
import { LMU_COLORS } from '../../utils/themeColors.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { raceClassTone } from '../replay/race/raceClassTone.js';
import { CarsPaceLevels } from './CarsPaceLevels.js';
import { CarsPaceTooltip, paceLineDash } from './CarsPaceTooltip.js';
import { buildPaceRows, daysBefore, PACE_PERIOD_DAYS, paceScale, paceTimeTicks, windowPaceRows, type PaceChartRow, type PacePeriod } from './carsPaceSeries.js';

export interface CarsPaceChartProps {
  pace: readonly CarClassPace[];
  selectedCarClass: string;
  onSelectSession: (sessionId: string) => void;
}

const AXIS_TICK = { fill: LMU_COLORS.muted, fontSize: 11 };

const PERIODS: readonly { value: PacePeriod; label: string; title: string }[] = [
  { value: 'all', label: 'All', title: 'All time' },
  { value: 'year', label: 'Year', title: 'Last 365 days' },
  { value: 'quarter', label: '3 mo', title: 'Last 90 days' },
  { value: 'month', label: 'Month', title: 'Last 30 days' },
  { value: 'week', label: 'Week', title: 'Last 7 days' },
];

/** The chart's period, in the quiet segment of the cards' laps / km switch. */
const PeriodToggle: React.FC<{ period: PacePeriod; onChange: (period: PacePeriod) => void }> = ({ period, onChange }) => (
  <div role="group" aria-label="Period" className="flex items-center gap-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider">
    {PERIODS.map(option => (
      <button key={option.value} type="button" aria-pressed={period === option.value} title={option.title} aria-label={option.title}
        onClick={() => onChange(option.value)}
        className={`px-1.5 py-0.5 rounded transition-colors ${period === option.value ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text-soft'} ${FOCUS_RING}`}>
        {option.label}
      </button>
    ))}
  </div>
);

const tickLabel = (time: number, byDay: boolean): string => {
  const date = new Date(time);
  if (byDay) return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(date);
  return new Intl.DateTimeFormat(undefined, date.getMonth() === 0 ? { month: 'short', year: '2-digit' } : { month: 'short' }).format(date);
};

/**
 * The driver's benchmark pace through time, one stepped line per class: the level only moves on a driving day.
 * With one class selected its day bests join as dots, each opening its session.
 */
export const CarsPaceChart: React.FC<CarsPaceChartProps> = ({ pace, selectedCarClass, onSelectSession }) => {
  const [period, setPeriod] = useState<PacePeriod>('all');
  const [today] = useState(() => Date.now());
  const detailClass = selectedCarClass !== 'All' && pace.length === 1 ? pace[0].carClass : undefined;
  const allRows = useMemo(() => buildPaceRows(pace), [pace]);
  // A period runs from its first day to today, whatever was driven in it; all time runs over the driving days.
  const start = period === 'all' ? null : daysBefore(today, PACE_PERIOD_DAYS[period]);
  const rows = useMemo(() => (start === null ? allRows : windowPaceRows(allRows, start)), [allRows, start]);
  const scale = useMemo(() => paceScale(rows, detailClass), [rows, detailClass]);
  const span = useMemo<[number, number]>(() => (start === null ? [rows[0]?.time ?? 0, rows.at(-1)?.time ?? 0] : [start, daysBefore(today, 0)]), [rows, start, today]);
  const axis = useMemo(() => paceTimeTicks(span[0], span[1]), [span]);
  const classes = pace.map(series => series.carClass);
  const openDay = (row: PaceChartRow | undefined) => {
    const best = detailClass ? row?.bests[detailClass]?.best : undefined;
    if (best) onSelectSession(best.sessionId);
  };

  return (
    <SectionCard compact icon={TrendingDown} title="Benchmark pace over time" className="h-full flex flex-col"
      actions={pace.length > 0 ? <PeriodToggle period={period} onChange={setPeriod} /> : undefined}>
      {/* The card fills the row beside the right column; the plot takes any height left over. */}
      <div className="flex-1 flex flex-col">
        {!scale ? (
          <p role="status" className="flex-1 flex items-center justify-center text-xs text-lmu-muted py-10 text-center">
            {period !== 'all' ? 'No rated lap in this period.'
              : pace.length ? 'No pace level yet: a class needs three dry sessions on one circuit that has a benchmark.'
              : 'No dry lap on a circuit with a benchmark yet.'}
          </p>
        ) : (
          <>
            <div className={`w-full flex-1 min-h-[280px] ${detailClass ? 'cursor-pointer' : ''}`} data-testid="cars-pace-chart">
              <ResponsiveContainer width="100%" height="100%" minHeight={240}>
                <LineChart
                  data={rows}
                  margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                  onClick={state => {
                    const index = Number(state?.activeTooltipIndex ?? NaN);
                    if (Number.isInteger(index)) openDay(rows[index]);
                  }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={LMU_COLORS.border} />
                  <XAxis dataKey="time" type="number" scale="time" domain={span} ticks={axis.ticks}
                    tickFormatter={(time: number) => tickLabel(time, axis.byDay)} axisLine={false} tickLine={false} stroke={LMU_COLORS.muted} tick={AXIS_TICK} />
                  <YAxis domain={scale.domain} ticks={scale.ticks} width={48} axisLine={false} tickLine={false} stroke={LMU_COLORS.muted}
                    tick={AXIS_TICK} tickFormatter={(value: number) => `${value}%`} />
                  <Tooltip isAnimationActive={false} cursor={{ stroke: LMU_COLORS.muted, strokeDasharray: '3 3' }}
                    content={<CarsPaceTooltip classes={classes} detailClass={detailClass} />} />
                  {detailClass && (
                    <Line dataKey={(row: PaceChartRow) => {
                      const value = row.bests[detailClass]?.best.percentage;
                      return value !== undefined && value <= scale.domain[1] ? value : null;
                    }} name="Day best" stroke="none" isAnimationActive={false} legendType="none"
                      dot={{ r: 2.5, fill: LMU_COLORS.muted, stroke: 'none' }}
                      activeDot={{ r: 4.5, fill: LMU_COLORS.text, stroke: 'none' }} />
                  )}
                  {classes.map(carClass => (
                    <Line key={carClass} dataKey={(row: PaceChartRow) => row.levels[carClass]} name={carClass} type="stepAfter"
                      stroke={raceClassTone(carClass).hex} strokeWidth={2} strokeDasharray={paceLineDash(carClass)}
                      dot={rows.length < 3 ? { r: 2.5, fill: raceClassTone(carClass).hex, stroke: 'none' } : false}
                      activeDot={{ r: 3.5, fill: raceClassTone(carClass).hex, stroke: LMU_COLORS.card, strokeWidth: 2 }}
                      isAnimationActive={false} legendType="none" />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
            {/* The row keeps its height when both ends are empty, so the figures below hold still from one class or period to the next. */}
            <div className="flex h-4 justify-between gap-4 text-[11px] leading-4 text-lmu-muted">
              <span className="whitespace-nowrap">{detailClass ? 'Dots are the best lap of each driving day' : ''}</span>
              <span className="ml-auto whitespace-nowrap">
                {scale.offScale > 0 ? `${scale.offScale} slower ${scale.offScale === 1 ? 'day is' : 'days are'} above the scale` : ''}
              </span>
            </div>
          </>
        )}
        {pace.length > 0 && <CarsPaceLevels pace={pace} rows={rows} period={period} onSelectSession={onSelectSession} />}
      </div>
    </SectionCard>
  );
};
