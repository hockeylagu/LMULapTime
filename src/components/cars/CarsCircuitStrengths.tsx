import React from 'react';
import { Link } from 'react-router';
import { MapPin } from 'lucide-react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { formatPacePercentage, getPaceCategoryFromPercentage, MIN_BENCHMARK_PACE_SESSIONS } from '../../../shared/domain/paceCategory.js';
import type { CarClassCircuit, CarClassPace } from '../../../shared/types/cars/carsOverview.js';
import { getPaceCategoryStyle } from '../../utils/paceCategoryStyles.js';
import { CarClassBadge } from '../common/CarClassBadge.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { SummaryCard } from '../dashboard/DashboardSummaryParts.js';
import { bestPaceTitle } from './CarCard.js';
import { classLabel } from './CarClassSection.js';
import { PANEL_BODY, PANEL_HEADER, PANEL_ROW, PANEL_ROWS } from './carsPanelRows.js';

const SHOWN = 6;

/** The track page of a circuit, opened on the class whose figure it is. */
const circuitHref = (track: string, carClass: string): string =>
  `/track/${encodeURIComponent(track)}?${new URLSearchParams({ carClass, track }).toString()}`;

/**
 * A class's strongest and weakest counted circuits, never the same one in both: half the circuits each at most,
 * SHOWN at most, the weakest listed slowest first.
 */
function splitStrengths(circuits: readonly CarClassCircuit[]): { strongest: CarClassCircuit[]; weakest: CarClassCircuit[] } {
  const strong = Math.min(SHOWN, Math.ceil(circuits.length / 2));
  const weak = Math.min(SHOWN, Math.floor(circuits.length / 2));
  return { strongest: circuits.slice(0, strong), weakest: circuits.slice(circuits.length - weak).toReversed() };
}

const circuitTitle = (circuit: CarClassCircuit): string =>
  `${bestPaceTitle(circuit.best, circuit.best.track)} in the ${circuit.best.car}. ${circuit.sessions} rated sessions`;

/** A counted circuit: its short name (the full one on hover) as a link to its track page on the class, and the class's best figure there. */
const Circuit: React.FC<{ circuit: CarClassCircuit; carClass: string }> = ({ circuit, carClass }) => (
  <span className="flex items-baseline justify-between gap-2 min-w-0">
    <Link to={circuitHref(circuit.best.track, carClass)} title={circuitTitle(circuit)}
      className={`min-w-0 truncate rounded-sm text-lmu-text-soft hover:text-white hover:underline underline-offset-4 ${FOCUS_RING}`}>
      {getCircuitSpecification(circuit.trackVenue, circuit.trackCourse, null, null, circuit.best.layoutKey).shortName}
    </Link>
    <span className={`shrink-0 font-mono tabular-nums ${getPaceCategoryStyle(getPaceCategoryFromPercentage(circuit.best.percentage)).textClass}`}>
      {formatPacePercentage(circuit.best.percentage)}
    </span>
  </span>
);

const ClassBadge: React.FC<{ carClass: string }> = ({ carClass }) => (
  <>
    <CarClassBadge carClass={carClass} isElms={carClass === 'LMP2_ELMS'} hasOrangeCorner={carClass === 'LMP2_ELMS'} size="sm" ariaHidden />
    <span className="sr-only">{classLabel(carClass)}</span>
  </>
);

/** Why a class lists no weakest circuit: one circuit is both its strongest and its weakest. */
const NO_WEAKEST = `Needs a second circuit with ${MIN_BENCHMARK_PACE_SESSIONS} rated sessions`;

const STRENGTH_COLUMNS = 'grid grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)] gap-x-3';

/**
 * Every class with a counted circuit: its strongest and its weakest one. A table by role, built of grid rows so each
 * row is exactly the shared 28px (a real table row cannot hold its hairline inside the height).
 */
const StrengthsTable: React.FC<{ pace: readonly CarClassPace[] }> = ({ pace }) => (
  <div role="table" aria-label="Strongest and weakest circuit by class" className="text-xs">
    <div role="row" className={`${STRENGTH_COLUMNS} ${PANEL_HEADER}`}>
      <span role="columnheader">Class</span>
      <span role="columnheader">Strongest</span>
      <span role="columnheader">Weakest</span>
    </div>
    <div role="rowgroup" className={PANEL_ROWS}>
      {pace.map(series => {
        const { strongest, weakest } = splitStrengths(series.circuits);
        return (
          <div key={series.carClass} role="row" data-testid="strengths-row" className={`${STRENGTH_COLUMNS} ${PANEL_ROW}`}>
            <span role="rowheader" className="flex"><ClassBadge carClass={series.carClass} /></span>
            <span role="cell" className="min-w-0"><Circuit circuit={strongest[0]} carClass={series.carClass} /></span>
            <span role="cell" className="min-w-0">{weakest[0] ? <Circuit circuit={weakest[0]} carClass={series.carClass} /> : <span className="text-lmu-muted" title={NO_WEAKEST}>—</span>}</span>
          </div>
        );
      })}
    </div>
  </div>
);

const RankedCircuits: React.FC<{ label: string; circuits: readonly CarClassCircuit[]; carClass: string }> = ({ label, circuits, carClass }) => (
  <div className="min-w-0">
    <p className={PANEL_HEADER} id={`circuit-strengths-${label}`}>{label}</p>
    {circuits.length === 0 && <p className={`flex ${PANEL_ROW} text-xs text-lmu-muted whitespace-nowrap`} title={NO_WEAKEST}>Needs a second circuit</p>}
    {circuits.length > 0 && <ol aria-labelledby={`circuit-strengths-${label}`} className={`${PANEL_ROWS} text-xs`}>
      {circuits.map((circuit, index) => (
        <li key={circuit.best.track} className={`flex ${PANEL_ROW} gap-2`}>
          <span className="w-3 shrink-0 font-mono text-[11px] text-lmu-faint tabular-nums">{index + 1}</span>
          <span className="flex-1 min-w-0"><Circuit circuit={circuit} carClass={carClass} /></span>
        </li>
      ))}
    </ol>}
  </div>
);

/**
 * Where each class is quickest and slowest against the benchmark, from the circuits its level counts: the class's
 * best rated lap on each. All classes read as a table, in the order of the laps card; one class as two short ranked
 * lists. Both use the rows of `carsPanelRows`.
 */
export const CarsCircuitStrengths: React.FC<{ pace: readonly CarClassPace[]; selectedCarClass: string; classOrder: readonly string[] }> = ({ pace, selectedCarClass, classOrder }) => {
  const one = selectedCarClass !== 'All';
  const rank = (carClass: string): number => { const index = classOrder.indexOf(carClass); return index < 0 ? classOrder.length : index; };
  const counted = pace.filter(series => series.circuits.length > 0 && (!one || series.carClass === selectedCarClass))
    .toSorted((a, b) => rank(a.carClass) - rank(b.carClass));
  const selected = one ? counted[0] : undefined;
  const split = selected ? splitStrengths(selected.circuits) : null;
  return (
    <SummaryCard icon={MapPin} title="Strongest and weakest circuits"
      action={<span className="text-[10px] text-lmu-muted whitespace-nowrap">Best rated lap per circuit</span>}>
      <div className={PANEL_BODY}>
      {counted.length === 0 && (
        <p className="text-xs text-lmu-muted">{`No circuit with ${MIN_BENCHMARK_PACE_SESSIONS} rated sessions ${one ? 'in this class ' : ''}yet.`}</p>
      )}
      {!one && counted.length > 0 && <StrengthsTable pace={counted} />}
      {selected && split && (
        <div className="grid grid-cols-2 gap-5">
          <RankedCircuits label="Strongest" circuits={split.strongest} carClass={selected.carClass} />
          <RankedCircuits label="Weakest" circuits={split.weakest} carClass={selected.carClass} />
        </div>
      )}
      </div>
    </SummaryCard>
  );
};
