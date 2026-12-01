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
import {
  buildPaceRows, buildSessionPaceRows, daysBefore, PACE_PERIOD_DAYS, paceScale, paceSessionTicks, paceTimeTicks, windowPaceRows,
  type PaceAxis, type PaceChartRow, type PacePeriod,
} from './carsPaceSeries.js';

export interface CarsPaceChartProps {
  pace: readonly CarClassPace[];
  selectedCarClass: string;
  onSelectSession: (sessionId: string) => void;
  /** The plot's minimum height in pixels: 280 on the car list, 200 where a neighbour card sets the row's height. */
  plotMinHeight?: keyof typeof PLOT_MIN_HEIGHT;
}

/** Whole class names, so Tailwind finds them. */
const PLOT_MIN_HEIGHT = { 200: 'min-h-[200px]', 280: 'min-h-[280px]' } as const;

const AXIS_TICK = { fill: LMU_COLORS.muted, fontSize: 11 };

interface SegmentOption<T extends string> { value: T; label: string; title: string; }

const AXES: readonly SegmentOption<PaceAxis>[] = [
  { value: 'date', label: 'Date', title: 'By date: each driving day at its place in time' },
  { value: 'session', label: 'Sessions', title: 'By session: every rated session, evenly spaced' },
];

const PERIODS: readonly SegmentOption<PacePeriod>[] = [
  { value: 'all', label: 'All', title: 'All time' },
  { value: 'year', label: 'Year', title: 'Last 365 days' },
  { value: 'quarter', label: '3 mo', title: 'Last 90 days' },
  { value: 'month', label: 'Month', title: 'Last 30 days' },
  { value: 'week', label: 'Week', title: 'Last 7 days' },
];

interface SegmentProps<T extends string> { label: string; options: readonly SegmentOption<T>[]; value: T; onChange: (value: T) => void; }

/** One of the chart's switches, in the quiet segment of the cards' laps / km switch. */
function Segment<T extends string>({ label, options, value, onChange }: SegmentProps<T>): React.ReactElement {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider">
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={value === option.value} title={option.title} aria-label={option.title}
          onClick={() => onChange(option.value)}
          className={`px-1.5 py-0.5 rounded transition-colors ${value === option.value ? 'bg-lmu-raised text-lmu-text' : 'text-lmu-muted hover:text-lmu-text-soft'} ${FOCUS_RING}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

const tickLabel = (time: number, byDay: boolean): string => {
  const date = new Date(time);
  if (byDay) return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(date);
  return new Intl.DateTimeFormat(undefined, date.getMonth() === 0 ? { month: 'short', year: '2-digit' } : { month: 'short' }).format(date);
};

/**
 * The driver's benchmark pace through time, one stepped line per class: the level only moves on a driving day, or by
 * session on each rated session, evenly spaced. With one class selected its day (or session) bests join as dots, each
 * opening its session.
 */
export const CarsPaceChart: React.FC<CarsPaceChartProps> = ({ pace, selectedCarClass, onSelectSession, plotMinHeight = 280 }) => {
  const [period, setPeriod] = useState<PacePeriod>('all');
  const [axisMode, setAxisMode] = useState<PaceAxis>('date');
  const [today] = useState(() => Date.now());
  const bySession = axisMode === 'session';
  const detailClass = selectedCarClass !== 'All' && pace.length === 1 ? pace[0].carClass : undefined;
  const allRows = useMemo(() => (bySession ? buildSessionPaceRows(pace) : buildPaceRows(pace)), [pace, bySession]);
  // A period runs from its first day to today, whatever was driven in it; all time runs over the driving days. By
  // session the axis runs over the sessions of the period.
  const start = period === 'all' ? null : daysBefore(today, PACE_PERIOD_DAYS[period]);
  const rows = useMemo(() => (start === null ? allRows : windowPaceRows(allRows, start, axisMode)), [allRows, start, axisMode]);
  const scale = useMemo(() => paceScale(rows, detailClass), [rows, detailClass]);
  const span = useMemo<[number, number]>(() => (bySession ? [0, Math.max(rows.length - 1, 0)]
    : start === null ? [rows[0]?.time ?? 0, rows.at(-1)?.time ?? 0] : [start, daysBefore(today, 0)]), [rows, start, today, bySession]);
  const xTicks = useMemo(() => (bySession ? paceSessionTicks(rows) : paceTimeTicks(span[0], span[1])), [rows, span, bySession]);
  const classes = pace.map(series => series.carClass);
  const openSession = (row: PaceChartRow | undefined) => {
    const best = detailClass ? row?.bests[detailClass]?.best : undefined;
    if (best) onSelectSession(best.sessionId);
  };

  return (
    <SectionCard compact icon={TrendingDown} title="Benchmark pace over time" className="h-full flex flex-col"
      actions={pace.length > 0 ? (
        <div className="flex items-center gap-2">
          <Segment label="Horizontal axis" options={AXES} value={axisMode} onChange={setAxisMode} />
          <span aria-hidden="true" className="h-3 w-px bg-lmu-border" />
          <Segment label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        </div>
      ) : undefined}>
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
            <div className={`w-full flex-1 ${PLOT_MIN_HEIGHT[plotMinHeight]} ${detailClass ? 'cursor-pointer' : ''}`} data-testid="cars-pace-chart">
              <ResponsiveContainer width="100%" height="100%" minHeight={Math.min(240, plotMinHeight)}>
                <LineChart
                  data={rows}
                  margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                  onClick={state => {
                    const index = Number(state?.activeTooltipIndex ?? NaN);
                    if (Number.isInteger(index)) openSession(rows[index]);
                  }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={LMU_COLORS.border} />
                  <XAxis dataKey="x" type="number" scale={bySession ? 'linear' : 'time'} domain={span} ticks={xTicks.ticks}
                    tickFormatter={(x: number) => tickLabel(bySession ? rows[x]?.time ?? 0 : x, xTicks.byDay)}
                    axisLine={false} tickLine={false} stroke={LMU_COLORS.muted} tick={AXIS_TICK} />
                  <YAxis domain={scale.domain} ticks={scale.ticks} width={48} axisLine={false} tickLine={false} stroke={LMU_COLORS.muted}
                    tick={AXIS_TICK} tickFormatter={(value: number) => `${value}%`} />
                  <Tooltip isAnimationActive={false} cursor={{ stroke: LMU_COLORS.muted, strokeDasharray: '3 3' }}
                    content={<CarsPaceTooltip classes={classes} detailClass={detailClass} bySession={bySession} />} />
                  {detailClass && (
                    <Line dataKey={(row: PaceChartRow) => {
                      const value = row.bests[detailClass]?.best.percentage;
                      return value !== undefined && value <= scale.domain[1] ? value : null;
                    }} name={bySession ? 'Session best' : 'Day best'} stroke="none" isAnimationActive={false} legendType="none"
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
              <span className="whitespace-nowrap">{detailClass ? `Dots are the best lap of each ${bySession ? 'session' : 'driving day'}` : ''}</span>
              <span className="ml-auto whitespace-nowrap">
                {scale.offScale > 0 ? `${scale.offScale} slower ${bySession ? 'session' : 'day'}${scale.offScale === 1 ? ' is' : 's are'} above the scale` : ''}
              </span>
            </div>
          </>
        )}
        {pace.length > 0 && <CarsPaceLevels pace={pace} rows={rows} period={period} bySession={bySession} onSelectSession={onSelectSession} />}
      </div>
    </SectionCard>
  );
};
