import React from 'react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { formatPacePercentage, getPaceCategoryFromPercentage, MIN_BENCHMARK_PACE_SESSIONS } from '../../../shared/domain/paceCategory.js';
import type { CarClassPace } from '../../../shared/types/cars/carsOverview.js';
import { CarClassBadge } from '../common/CarClassBadge.js';
import { PaceBadge } from '../common/PaceBadge.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { ClassStroke } from './CarsPaceTooltip.js';
import { levelMove, paceDayTime, type PaceChartRow, type PacePeriod } from './carsPaceSeries.js';

const PERIOD_SPAN: Record<Exclude<PacePeriod, 'all'>, string> = { year: ' in a year', quarter: ' in 3 months', month: ' in a month', week: ' in a week' };

const format = (time: number, options: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(undefined, options).format(time);

/** The months a level moved over: "in Aug", ", May to Nov", with the years once they differ. */
function monthSpan(since: number, until: number): string {
  const sameYear = new Date(since).getFullYear() === new Date(until).getFullYear();
  const month = (time: number) => format(time, { month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  return month(since) === month(until) ? ` in ${month(since)}` : `, ${month(since)} to ${month(until)}`;
}

/** What a class's level did over the chart's rows; for a class with no rated lap in the period, when it last had one. */
function changeText(series: CarClassPace, rows: readonly PaceChartRow[], period: PacePeriod): string {
  const lastDay = series.days.at(-1)?.day;
  if (period !== 'all' && lastDay && !rows.some(row => row.bests[series.carClass])) {
    return `Last rated lap ${format(paceDayTime(lastDay), { day: 'numeric', month: 'short' })}`;
  }
  const moved = levelMove(rows, series.carClass);
  if (!moved) return `${series.circuits.length} ${series.circuits.length === 1 ? 'circuit' : 'circuits'} counted`;
  const size = `${Math.abs(moved.change).toFixed(1)}%`;
  const span = period === 'all' ? monthSpan(moved.since, moved.until) : PERIOD_SPAN[period];
  if (moved.change <= -0.1) return `${size} closer${span}`;
  if (moved.change >= 0.1) return `${size} further${span}`;
  return `No change${span}`;
}

/** `noteTitle`: the note's full text on hover, when the note is a short form of it. */
interface FactProps { label: string; value: string; note?: string; noteTitle?: string; className?: string; onOpen?: () => void; }

const Fact: React.FC<FactProps> = ({ label, value, note, noteTitle, className = '', onOpen }) => (
  <div className={`min-w-0 ${className}`}>
    <dt className="h-[19px] flex items-center text-[10px] font-bold uppercase tracking-wider text-lmu-muted">{label}</dt>
    <dd className="mt-1.5">
      <span className="block text-xl leading-7 font-mono font-extrabold text-lmu-text-soft tabular-nums">{value}</span>
      {note && onOpen && (
        <button type="button" onClick={onOpen} title={noteTitle ? `Open the session at ${noteTitle}` : 'Open the session'}
          className={`block max-w-full truncate text-left text-[11px] leading-4 mt-1 rounded-sm cursor-pointer text-lmu-text-soft underline underline-offset-2 decoration-lmu-rule hover:text-white ${FOCUS_RING}`}>
          {note}
        </button>
      )}
      {note && !onOpen && <span className="block text-[11px] leading-4 text-lmu-muted mt-1 truncate" title={noteTitle ?? note}>{note}</span>}
    </dd>
  </div>
);

interface ClassFactsProps { series: CarClassPace; rows: readonly PaceChartRow[]; bySession: boolean; onSelectSession: (sessionId: string) => void; }

/** What stands behind one class's level: how many circuits count, and the rated days (or sessions) of the period with the best of them. */
const ClassFacts: React.FC<ClassFactsProps> = ({ series, rows, bySession, onSelectSession }) => {
  const laps = rows.flatMap(row => row.bests[series.carClass]?.best ?? []);
  const best = laps.length ? laps.reduce((quickest, lap) => (lap.percentage < quickest.percentage ? lap : quickest)) : null;
  return (
    <>
      <Fact label="Circuits counted" value={String(series.circuits.length)} note={`${MIN_BENCHMARK_PACE_SESSIONS} sessions or more each`} />
      <Fact label={bySession ? 'Sessions' : 'Driving days'} value={String(laps.length)} note="With a rated dry lap" />
      <Fact label={bySession ? 'Best session' : 'Best day'} value={best ? formatPacePercentage(best.percentage) : '—'} note={best ? getCircuitSpecification(null, null, null, null, best.layoutKey).shortName : undefined}
        noteTitle={best?.track} className="col-span-3"
        onOpen={best ? () => onSelectSession(best.sessionId) : undefined} />
    </>
  );
};

export interface CarsPaceLevelsProps {
  pace: readonly CarClassPace[];
  /** The chart's rows: the level's change and the days counted are those of the chosen period. */
  rows: readonly PaceChartRow[];
  period: PacePeriod;
  /** The rows are rated sessions, not driving days. */
  bySession?: boolean;
  onSelectSession: (sessionId: string) => void;
}

/** Today's level of each class under the chart, beside a sample of its line: the chart's key and its last figure. */
export const CarsPaceLevels: React.FC<CarsPaceLevelsProps> = ({ pace, rows, period, bySession = false, onSelectSession }) => (
  <dl className="grid grid-cols-6 gap-x-4 gap-y-4 border-t border-lmu-border/60 pt-3.5 mt-2">
    {pace.map(series => (
      <div key={series.carClass} className="min-w-0" data-testid={`pace-level-${series.carClass}`}>
        <dt className="h-[19px] flex items-center gap-2">
          <CarClassBadge carClass={series.carClass} isElms={series.carClass === 'LMP2_ELMS'} hasOrangeCorner={series.carClass === 'LMP2_ELMS'} size="xs" />
          <ClassStroke carClass={series.carClass} />
        </dt>
        <dd className="mt-1.5">
          {series.level === null ? (
            <>
              <span className="block text-xl leading-7 font-mono font-extrabold text-lmu-faint">—</span>
              <span className="block h-[11px] mt-0.5" aria-hidden="true" />
              <span className="block text-[11px] leading-4 text-lmu-muted mt-1">Needs {MIN_BENCHMARK_PACE_SESSIONS} sessions on one circuit</span>
            </>
          ) : (
            <>
              <span className="block text-xl leading-7 font-mono font-extrabold text-white tabular-nums">{formatPacePercentage(series.level)}</span>
              <span className="flex mt-0.5">
                <PaceBadge category={getPaceCategoryFromPercentage(series.level)} percentage={series.level} size="xs" />
              </span>
              <span className="block text-[11px] leading-4 text-lmu-muted mt-1">{changeText(series, rows, period)}</span>
            </>
          )}
        </dd>
      </div>
    ))}
    {pace.length === 1 && <ClassFacts series={pace[0]} rows={rows} bySession={bySession} onSelectSession={onSelectSession} />}
  </dl>
);
