import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { LapCategoryShift } from '../../../../shared/types/index.js';
import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { CarClassBadge } from '../../common/CarClassBadge.js';
import { PaceBadge } from '../../common/PaceBadge.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { formatSigned, SIGNED_TONE_TEXT, signedTone } from '../../../utils/format/signedFormat.js';
import { formatNumber, pluralize } from '../../../utils/format/countFormat.js';
import { drivenSessions, targetChange, type BenchmarkChangeRow } from './benchmarkChangeFilter.js';

/** A body cell: the header cells' side padding, so labels and values share an edge. */
const CELL = 'px-3 py-2.5';

/** The new target and how far it moved; a removed target shows its last time struck through. */
const TargetCell: React.FC<{ row: BenchmarkChangeRow }> = ({ row: { item } }) => {
  if (item.type === 'removed') {
    return <span className="text-lmu-muted line-through">{formatTime(item.oldAlienSec)}</span>;
  }
  const change = targetChange(item);
  return (
    <span className="inline-flex items-baseline justify-end gap-2" title={item.oldAlienSec !== undefined ? `Was ${formatTime(item.oldAlienSec)}` : undefined}>
      <span className="font-bold text-lmu-text">{formatTime(item.newAlienSec)}</span>
      {change !== null && (
        <span className={`w-14 font-bold ${SIGNED_TONE_TEXT[signedTone(change, 3)]}`}>{formatSigned(change, 3)}</span>
      )}
    </span>
  );
};

/** The laps that moved to another pace category, under the row. */
const ShiftList: React.FC<{ shifts: LapCategoryShift[] }> = ({ shifts }) => (
  <ul className="ml-3 pl-3 border-l border-lmu-border space-y-1.5">
    {shifts.map((shift, i) => (
      <li key={`${shift.sessionId}_${shift.lapNumber}_${i}`} className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate">
          <span className="font-semibold text-lmu-text-soft">{shift.driverName}</span>
          <span className="ml-2">Lap {shift.lapNumber}</span>
          <span className="ml-2 font-mono text-lmu-text-soft">{formatTime(shift.lapTimeSec)}</span>
          {shift.sessionName && <span className="ml-2 text-lmu-faint">{shift.sessionName}</span>}
        </span>
        <span className="shrink-0 inline-flex items-center gap-2">
          <PaceBadge category={shift.oldCategory} size="xs" />
          <span aria-hidden="true">→</span>
          <span className="sr-only">to</span>
          <PaceBadge category={shift.newCategory} size="xs" />
        </span>
      </li>
    ))}
  </ul>
);

/** One changed target: layout, class, the target, your sessions there and the laps it re-rated, which open under it. */
export const ReferenceChangeRow: React.FC<{ row: BenchmarkChangeRow }> = ({ row }) => {
  const [isOpen, setIsOpen] = useState(false);
  const { item, spec } = row;
  const sessions = drivenSessions(item);
  const shifts = item.impact?.categoryShifts ?? [];
  const shiftCount = item.impact?.categoryShiftsCount ?? 0;
  const patchMoved = item.type === 'updated' && item.newPatch && item.newPatch !== item.oldPatch;
  return (
    <>
      <tr>
        <td className={CELL}>
          <span className="font-semibold text-lmu-text" title={spec.officialName}>{spec.shortName}</span>
          {item.type !== 'updated' && (
            <span className={`ml-2 text-[10px] font-bold uppercase tracking-wider ${item.type === 'added' ? 'text-lmu-gain' : 'text-lmu-loss'}`}>
              {item.type === 'added' ? 'New' : 'Removed'}
            </span>
          )}
          {patchMoved && <span className="ml-2 text-[11px] text-lmu-muted" title="Game version of the target">{item.oldPatch || '?'} → {item.newPatch}</span>}
        </td>
        <td className={CELL}><CarClassBadge carClass={item.carClass} size="xs" /></td>
        <td className={`${CELL} text-right font-mono`}><TargetCell row={row} /></td>
        <td className={`${CELL} text-right font-mono ${sessions > 0 ? 'text-lmu-text-soft' : ''}`}>{item.impact ? formatNumber(sessions) : '—'}</td>
        <td className={`${CELL} text-right`}>
          {shiftCount > 0 ? (
            <button type="button" onClick={() => setIsOpen(open => !open)} aria-expanded={isOpen}
              className={`inline-flex items-center gap-1 font-semibold text-lmu-text-soft hover:text-lmu-text cursor-pointer ${FOCUS_RING}`}>
              {pluralize(shiftCount, 'lap')} re-rated
              {isOpen ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          ) : '—'}
        </td>
      </tr>
      {isOpen && shifts.length > 0 && (
        <tr>
          <td colSpan={5} className="px-3 pb-3">
            <ShiftList shifts={shifts} />
          </td>
        </tr>
      )}
    </>
  );
};
