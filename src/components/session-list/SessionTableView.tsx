import React from 'react';
import type { SessionCard } from '../../../shared/types/sessionSummaries.js';
import type { DetailedSession } from '../../../shared/types/session.js';
import { SessionTableRow } from './SessionTableRow';
import type { PaceBadgeValue } from '../common/PaceBadge.js';
import { HEADER_CELL, TABLE, TABLE_BODY, TABLE_HEAD } from '../common/table/tableStyles.js';

export interface SessionTableViewProps {
  sessions: (SessionCard | DetailedSession)[];
  onSelectSession: (sessionId: string) => void;
  onOpenReplay?: (sessionId: string) => void;
  showTrackColumn?: boolean;
  resolvePaceBadge: (session: SessionCard | DetailedSession) => PaceBadgeValue | null;
}

export const SessionTableView: React.FC<SessionTableViewProps> = ({
  sessions,
  onSelectSession,
  onOpenReplay,
  showTrackColumn = true,
  resolvePaceBadge,
}) => {
  return (
    <div className="overflow-x-auto custom-scrollbar">
      <table className={TABLE}>
        <thead className={TABLE_HEAD}>
          <tr>
            {showTrackColumn && <th scope="col" className={HEADER_CELL}>Track</th>}
            <th scope="col" className={HEADER_CELL}>Session</th>
            <th scope="col" className={HEADER_CELL}>Date & Time</th>
            <th scope="col" className={HEADER_CELL}>Car / Class</th>
            <th scope="col" className={`${HEADER_CELL} text-center`}>Laps</th>
            <th scope="col" className={`${HEADER_CELL} text-right`}>Best Lap</th>
            <th scope="col" className={`${HEADER_CELL} text-center`}>Benchmark Pace</th>
            <th scope="col" className={`${HEADER_CELL} text-right`}>Actions</th>
          </tr>
        </thead>
        <tbody className={TABLE_BODY}>
          {sessions.map((s) => (
            <SessionTableRow
              key={s.id}
              session={s}
              onSelectSession={onSelectSession}
              onOpenReplay={onOpenReplay}
              showTrackColumn={showTrackColumn}
              paceBadge={resolvePaceBadge(s)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
