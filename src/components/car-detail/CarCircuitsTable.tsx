import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, ChevronsUpDown, MapPin } from 'lucide-react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { getPaceCategoryFromPercentage } from '../../../shared/domain/paceCategory.js';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import type { CarCircuit } from '../../../shared/types/cars/carDetail.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { PaceBadge } from '../common/PaceBadge.js';
import { LastDriven } from '../cars/CarCard.js';
import { carHref } from '../vehicle/carHref.js';
import { circuitHref } from '../cars/CarsCircuitStrengths.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { DEFAULT_CIRCUIT_SORT, FIRST_DIRECTION, sortCircuitRows, type CircuitRow, type CircuitSort, type CircuitSortKey } from './carCircuitSort.js';

const DASH = '—';
const FIGURE = 'px-3 py-2.5 text-right font-mono tabular-nums';
const LINK = `rounded-sm hover:underline underline-offset-4 ${FOCUS_RING}`;

/** `width` is the share with the class columns, `soloWidth` without them; the class columns have no `soloWidth`. */
interface Column {
  label: string; width: string; soloWidth?: string; align: 'left' | 'right'; sortKey?: CircuitSortKey; hint?: string;
  classCompare?: true;
}

const COLUMNS: readonly Column[] = [
  { label: 'Circuit', width: 'w-[20%]', soloWidth: 'w-[30%]', align: 'left', sortKey: 'circuit' },
  { label: 'Best lap', width: 'w-[10%]', soloWidth: 'w-[12%]', align: 'right' },
  { label: 'Benchmark pace', width: 'w-[16%]', soloWidth: 'w-[18%]', align: 'right', sortKey: 'pace' },
  { label: 'Class gap', width: 'w-[8%]', align: 'right', sortKey: 'classBest', classCompare: true,
    hint: 'Your best lap here in any car of the class, any condition' },
  { label: 'Your class best', width: 'w-[18%]', align: 'left', classCompare: true },
  { label: 'Laps', width: 'w-[8%]', soloWidth: 'w-[12%]', align: 'right', sortKey: 'laps' },
  { label: 'Sessions', width: 'w-[8%]', soloWidth: 'w-[12%]', align: 'right', sortKey: 'sessions' },
  { label: 'Last driven', width: 'w-[12%]', soloWidth: 'w-[16%]', align: 'right', sortKey: 'lastDriven' },
];

/** The car's best lap there, a link to its session; gold when it is the driver's class best on the layout. */
const BestLap: React.FC<{ circuit: CarCircuit }> = ({ circuit }) => {
  if (!circuit.best) return <span className="font-sans text-lmu-muted">{DASH}</span>;
  const record = circuit.classBest?.isThisCar === true;
  return (
    <Link to={`/session/${encodeURIComponent(circuit.best.sessionId)}`} title={record ? 'Your class best here: open its session' : 'Open its session'}
      className={`font-bold ${record ? 'text-lmu-personal-best' : 'text-white'} ${LINK}`}>
      {formatTime(circuit.best.lapTime)}
    </Link>
  );
};

/** The gap to the driver's class best there: empty when this car holds it, a dash when there is none. */
const ClassGap: React.FC<{ circuit: CarCircuit }> = ({ circuit }) => {
  const record = circuit.classBest;
  if (!record || circuit.gapToClassBest === null) return <span className="font-sans text-lmu-muted">{DASH}</span>;
  if (record.isThisCar) return null;
  return <span className="text-lmu-muted">+{circuit.gapToClassBest.toFixed(3)}</span>;
};

/** The car that holds the driver's class best there (a link to its page); "Your best" when this car holds it. */
const ClassHolder: React.FC<{ circuit: CarCircuit; carClass: string }> = ({ circuit, carClass }) => {
  const record = circuit.classBest;
  if (!record || circuit.gapToClassBest === null) return null;
  if (record.isThisCar) return <span className="font-sans font-semibold text-lmu-text-soft" title="No car of the class went faster here">Your best</span>;
  return (
    <Link to={carHref({ carClass, model: record.car })} title={`${formatTime(record.lapTime)} in the ${record.car}`}
      className={`inline-flex min-w-0 max-w-full items-center gap-1.5 text-lmu-text-soft hover:text-white ${LINK}`}>
      <CarLogo carType={record.car} size="xs" decorative />
      <span className="truncate">{record.car}</span>
    </Link>
  );
};

const Pace: React.FC<{ percentage: number | null }> = ({ percentage }) => (percentage === null
  ? <span className="text-lmu-muted" title="No laps to compare with a benchmark on this layout">{DASH}</span>
  : <PaceBadge category={getPaceCategoryFromPercentage(percentage)} percentage={percentage} showPercentage />);

/** A column header: a sort button inside the th (the settings tables' markup), the Table Header style inherited. */
const HeaderCell: React.FC<{ column: Column; sort: CircuitSort; onSort: (key: CircuitSortKey) => void }> = ({ column, sort, onSort }) => {
  const { sortKey } = column;
  const active = sortKey !== undefined && sort.key === sortKey;
  const Arrow = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th scope="col" className={`px-3 py-3 ${column.align === 'right' ? 'text-right' : 'text-left'}`}
      aria-sort={sortKey === undefined ? undefined : active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      {sortKey === undefined ? column.label : (
        <button type="button" onClick={() => onSort(sortKey)} title={column.hint}
          className={`inline-flex items-center gap-1 -mx-1 px-1 py-0.5 rounded uppercase tracking-wider cursor-pointer ${FOCUS_RING} ${active ? 'text-lmu-text' : 'hover:text-lmu-text'}`}>
          {column.label}
          <Arrow className={`w-3 h-3 shrink-0 ${active ? '' : 'text-lmu-faint'}`} aria-hidden="true" />
        </button>
      )}
    </th>
  );
};

/**
 * One row per layout driven in the car, strongest first against the benchmark (the server's order) until a column is
 * sorted. Each compares the car's best lap with the driver's class best on the layout and names the car holding it;
 * with no other car of the class driven (`compareClass` false) there is nothing to compare, and both columns are left out.
 */
export const CarCircuitsTable: React.FC<{ circuits: readonly CarCircuit[]; carClass: string; compareClass: boolean }> = ({ circuits, carClass, compareClass }) => {
  const columns = useMemo(() => COLUMNS.filter(column => compareClass || !column.classCompare), [compareClass]);
  const [sort, setSort] = useState<CircuitSort>(DEFAULT_CIRCUIT_SORT);
  const rows = useMemo<CircuitRow[]>(() => circuits.map(circuit => ({ circuit,
    name: getCircuitSpecification(circuit.trackVenue, circuit.trackCourse, null, null, circuit.layoutKey).shortName })), [circuits]);
  const sorted = useMemo(() => sortCircuitRows(rows, sort), [rows, sort]);
  const onSort = (key: CircuitSortKey) => setSort(current => (current.key === key
    ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
    : { key, dir: FIRST_DIRECTION[key] }));

  return (
    <SectionCard icon={MapPin} title="Circuits" compact count={circuits.length}>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-left text-xs">
          <caption className="sr-only">Your laps in this car by circuit</caption>
          <colgroup>{columns.map(column => <col key={column.label} className={compareClass ? column.width : column.soloWidth} />)}</colgroup>
          <thead className="bg-lmu-bg/80 uppercase tracking-wider text-[11px] font-bold text-lmu-muted border-b border-lmu-border">
            <tr>{columns.map(column => <HeaderCell key={column.label} column={column} sort={sort} onSort={onSort} />)}</tr>
          </thead>
          <tbody className="divide-y divide-lmu-border/60">
            {sorted.map(({ circuit, name }) => (
              <tr key={`${circuit.layoutKey}:${circuit.track}`} data-testid="car-circuit-row">
                <th scope="row" className="px-3 py-2.5 font-semibold text-lmu-text">
                  <Link to={circuitHref(circuit.track, carClass)} title={circuit.track} className={`block truncate ${LINK}`}>{name}</Link>
                </th>
                <td className={FIGURE}><BestLap circuit={circuit} /></td>
                <td className="px-3 py-2.5 text-right"><span className="inline-flex justify-end"><Pace percentage={circuit.bestPacePercentage} /></span></td>
                {compareClass && <td className={FIGURE}><ClassGap circuit={circuit} /></td>}
                {compareClass && <td className="px-3 py-2.5"><ClassHolder circuit={circuit} carClass={carClass} /></td>}
                <td className={`${FIGURE} text-lmu-text-soft`}>{circuit.laps.toLocaleString()}</td>
                <td className={`${FIGURE} text-lmu-text-soft`}>{circuit.sessions.toLocaleString()}</td>
                <td className={`${FIGURE} text-lmu-muted`}><LastDriven timestamp={circuit.lastDrivenTimestamp} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
};
