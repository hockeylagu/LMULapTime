import React from 'react';
import { Link } from 'react-router';
import { History } from 'lucide-react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import type { CarSession } from '../../../shared/types/cars/carDetail.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { LastDriven } from '../cars/CarCard.js';
import { PANEL_BODY, PANEL_HEADER, PANEL_ROW, PANEL_ROWS } from '../cars/carsPanelRows.js';
import { SessionTypeChip } from '../session-list/SessionRowParts.js';

const COLUMNS = 'grid grid-cols-[96px_minmax(0,1fr)_44px_72px] gap-x-3';

/** The dashboard's session list narrowed to the car: its class, and its model in the search (which matches the player's car). */
export const carSessionsHref = (carClass: string, model: string): string =>
  `/dashboard?${new URLSearchParams({ carClass, q: model }).toString()}`;

export interface CarLatestSessionsProps {
  sessions: readonly CarSession[];
  carClass: string;
  model: string;
}

/** The last sessions in the car on the Cars page's panel rows, each a link to its session. */
export const CarLatestSessions: React.FC<CarLatestSessionsProps> = ({ sessions, carClass, model }) => (
  <SectionCard compact icon={History} title="Latest sessions" className="h-full"
    actions={(
      <Link to={carSessionsHref(carClass, model)} title={`Every session in the ${model}`}
        className={`text-xs font-semibold text-lmu-text-soft hover:text-white underline underline-offset-4 decoration-lmu-rule rounded-sm ${FOCUS_RING}`}>
        All sessions
      </Link>
    )}>
    <div className={`${PANEL_BODY} text-xs`}>
      <div aria-hidden="true" className={`${COLUMNS} ${PANEL_HEADER}`}>
        <span>Date</span>
        <span>Circuit</span>
        <span>Type</span>
        <span className="text-right">Best lap</span>
      </div>
      <ol aria-label="Latest sessions" className={PANEL_ROWS}>
        {sessions.map(session => {
          const spec = getCircuitSpecification(session.trackVenue, session.trackCourse, null, null, session.layoutKey);
          return (
            <li key={session.id}>
              <Link to={`/session/${encodeURIComponent(session.id)}`} data-testid="car-session-row"
                className={`${COLUMNS} ${PANEL_ROW} -mx-1 px-1 rounded-sm hover:bg-lmu-cardHover ${FOCUS_RING}`}>
                <span className="font-mono tabular-nums text-lmu-muted whitespace-nowrap"><LastDriven timestamp={session.timestamp} /></span>
                <span className="min-w-0 truncate text-lmu-text-soft" title={session.track}>{spec.shortName}</span>
                <span className="flex"><SessionTypeChip session={session} /></span>
                <span className="text-right font-mono tabular-nums font-bold text-white">{session.bestLapTime !== null ? formatTime(session.bestLapTime) : '—'}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  </SectionCard>
);
