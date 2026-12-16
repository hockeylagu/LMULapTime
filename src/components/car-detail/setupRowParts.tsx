import React from 'react';
import { Link, useNavigate } from 'react-router';
import { SlidersVertical, StickyNote } from 'lucide-react';
import { FOCUS_RING } from '../common/buttonStyles.js';
import type { CarSetupKind } from './carSetupList.js';
import { pluralize } from '../../utils/format/countFormat.js';

export const ROW_LINK = `rounded-sm hover:underline underline-offset-4 ${FOCUS_RING}`;
export const CELL = 'px-3 py-2';
export const FIGURE = `${CELL} text-right font-mono tabular-nums`;

const KIND_WORDS: Record<CarSetupKind, string> = { mine: 'Mine', driven: 'Driven', file: 'Game file' };
const KIND_HINTS: Record<CarSetupKind, string> = {
  mine: 'Your setup: made in the setup builder',
  driven: "A setup the car ran, from the game's telemetry recordings; never changed",
  file: "A setup file in the game's settings folder; never changed",
};

/** A row's click opens its setup, except on its links and its tick. */
export function useRowOpen(href: string): (event: React.MouseEvent) => void {
  const navigate = useNavigate();
  return event => {
    if ((event.target as HTMLElement).closest('a, input, label')) return;
    void navigate(href);
  };
}

/** The row's kind, in words. */
export const KindCell: React.FC<{ kind: CarSetupKind }> = ({ kind }) => (
  <td className={CELL}><span className="cursor-help text-lmu-muted" title={KIND_HINTS[kind]}>{KIND_WORDS[kind]}</span></td>
);

/** The name link, with a note icon whose hover reads the note. */
export const NameWithNote: React.FC<{ href: string; name: string; note: string; noteWord: 'Note' | 'Notes' }> = ({ href, name, note, noteWord }) => (
  <span className="flex min-w-0 items-center gap-1.5">
    <Link to={href} title={name} className={`truncate ${ROW_LINK}`}>{name}</Link>
    {note !== '' && (
      <span className="shrink-0 text-lmu-muted" title={note} role="img" aria-label={`${noteWord}: ${note}`}>
        <StickyNote className="size-3" aria-hidden="true" />
      </span>
    )}
  </span>
);

/** Fixed or Open, its meaning on hover. */
export const RuleCell: React.FC<{ fixed: boolean; hint: string }> = ({ fixed, hint }) => (
  <td className={CELL}><span className="cursor-help text-lmu-text-soft" title={hint}>{fixed ? 'Fixed' : 'Open'}</span></td>
);

/** A muted dash for a column that does not apply to the row. */
export const NoneCell: React.FC<{ right?: boolean }> = ({ right = false }) => (
  <td className={`${CELL} text-lmu-faint ${right ? 'text-right' : ''}`}><span aria-label="None">—</span></td>
);

/** Runs driven, or a muted "Not driven". */
export const DrivenRuns: React.FC<{ runs: number }> = ({ runs }) => (runs === 0
  ? <span className="font-sans text-lmu-muted">Not driven</span>
  : <>{pluralize(runs, 'run')}</>);

/** "Edit": the builder on one of the driver's setups. */
export const EditLink: React.FC<{ href: string; name: string }> = ({ href, name }) => (
  <Link to={href} aria-label={`Edit ${name}`} title="Change its name, track, tags, rule, note and values in the setup builder"
    className={`inline-flex items-center gap-1 text-lmu-text-soft hover:text-lmu-text ${ROW_LINK}`}>
    <SlidersVertical className="size-3" aria-hidden="true" />Edit
  </Link>
);
