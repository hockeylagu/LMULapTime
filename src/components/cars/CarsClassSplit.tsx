import React from 'react';
import { Layers } from 'lucide-react';
import type { CarClassShare } from '../../../shared/types/cars/carsOverview.js';
import { CarClassBadge } from '../common/CarClassBadge.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { formatKm } from './CarCard.js';
import { classLabel } from './CarClassSection.js';
import { PANEL_BODY, PANEL_HEADER, PANEL_ROW, PANEL_ROWS } from './carsPanelRows.js';
import { pluralize } from '../../utils/format/countFormat.js';

const COLUMNS = 'grid-cols-[64px_minmax(0,1fr)_48px_84px]';

/**
 * One class on one line, all of it one button that selects the class (the selected one goes back to All): badge, a
 * neutral laps bar (the badge carries the class hue), the laps, and how many of its cars were driven. The distance
 * and sessions stand in the hover.
 */
const ClassRow: React.FC<{ share: CarClassShare; maxLaps: number; quiet: boolean; current: boolean; onSelect: () => void }> = ({ share, maxLaps, quiet, current, onSelect }) => (
  <li data-testid="class-split-row" className={PANEL_ROW} title={`${formatKm(share.km)} km in ${pluralize(share.sessions, 'session')}`}>
    <button type="button" aria-pressed={current} onClick={onSelect}
      className={`group grid h-full ${COLUMNS} items-center gap-x-3 rounded-lg -mx-1.5 px-1.5 text-left cursor-pointer hover:bg-lmu-cardHover transition-colors ${FOCUS_RING}`}
      style={{ width: 'calc(100% + 0.75rem)' }}>
      <span className="flex">
        <CarClassBadge carClass={share.carClass} isElms={share.carClass === 'LMP2_ELMS'} hasOrangeCorner={share.carClass === 'LMP2_ELMS'}
          size="sm" ariaHidden />
        <span className="sr-only">{classLabel(share.carClass)}</span>
      </span>
      <span aria-hidden="true" data-testid="class-split-bar"
        className={`block h-2 rounded-[2px] bg-lmu-muted transition-opacity ${quiet ? 'opacity-40 group-hover:opacity-100' : ''}`}
        style={{ width: `${Math.max(1, Math.round((share.laps / maxLaps) * 100))}%` }} />
      <span className={`text-xs font-mono font-bold tabular-nums text-right transition-colors ${quiet ? 'text-lmu-muted group-hover:text-white' : 'text-white'}`}>
        {share.laps.toLocaleString()}<span className="sr-only"> laps</span>
      </span>
      <span className="text-[11px] font-mono text-lmu-muted tabular-nums text-right whitespace-nowrap">
        {share.carsDriven} of {share.cars}<span className="sr-only"> cars driven</span>
      </span>
    </button>
  </li>
);

/**
 * The laps of each class of the game, whatever class the page shows: the driven classes most laps first, each bar
 * on the scale of the most driven one. With one class selected the others stay listed, quieter. The rows are also the
 * panel's own class selector, sharing the page's selection.
 */
export const CarsClassSplit: React.FC<{ classSplit: readonly CarClassShare[]; selectedCarClass: string; onSelectClass: (carClass: string) => void }> = ({ classSplit, selectedCarClass, onSelectClass }) => {
  const driven = classSplit.filter(share => share.laps > 0);
  const undriven = classSplit.length - driven.length;
  const maxLaps = Math.max(1, ...driven.map(share => share.laps));
  return (
    <SectionCard compact icon={Layers} title="Laps by class" className="h-full">
      <div className={PANEL_BODY}>
      <div aria-hidden="true" className={`grid ${COLUMNS} gap-x-3 ${PANEL_HEADER}`}>
        <span>Class</span>
        <span>Laps</span>
        <span />
        <span className="text-right">Cars driven</span>
      </div>
      <ul className={PANEL_ROWS}>
        {driven.map(share => {
          const current = selectedCarClass === share.carClass;
          return <ClassRow key={share.carClass} share={share} maxLaps={maxLaps} current={current} quiet={selectedCarClass !== 'All' && !current}
            onSelect={() => onSelectClass(current ? 'All' : share.carClass)} />;
        })}
      </ul>
      {undriven > 0 && (
        <p className="text-[11px] text-lmu-muted mt-2.5">{pluralize(undriven, 'class', 'classes')} not driven yet</p>
      )}
      </div>
    </SectionCard>
  );
};
