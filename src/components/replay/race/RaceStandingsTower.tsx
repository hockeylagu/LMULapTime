import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { CarLogo } from '../../vehicle/CarLogo.js';
import type { RaceClock } from './raceClock.js';
import { raceStandingsAt, type RaceGap, type RaceStandingsIndex } from './raceStandings.js';
import { pluralize } from '../../../utils/format/countFormat.js';
import { carClassTone } from '../../common/carClassTone.js';

/** The tower refreshes ten times a second of replay time (the pose rate), not every frame. */
const STEPS_PER_SEC = 10;

export function formatRaceGap(gap: RaceGap | null, isRace: boolean): string {
  if (!gap) return '';
  if (gap.kind === 'out') return gap.status;
  if (gap.kind === 'leader') return isRace ? 'Leader' : '';
  if (gap.kind === 'laps') return `+${pluralize(gap.laps, 'lap')}`;
  if (gap.sec < 60) return `+${gap.sec.toFixed(3)}`;
  const tenths = Math.round(gap.sec * 10);
  const seconds = (tenths % 600) / 10;
  return `+${Math.floor(tenths / 600)}:${seconds.toFixed(1).padStart(4, '0')}`;
}

interface Props {
  index: RaceStandingsIndex;
  clock: RaceClock;
  followSlot: number | null;
  onFollow: (slot: number) => void;
  /** The cars in the pit lane now (dimmed as the map draws them). */
  pittedAt: (timeSec: number) => Set<number>;
  /** A double click: follow the car and keep the map on it. */
  onTrack: (slot: number) => void;
  /** The row under the pointer or focus; the map shows that car's tooltip. */
  onHover: (slot: number | null) => void;
  className?: string;
}

/** The timing screen at the session clock: running order, class places and gaps (a lapped car's gap is in laps); a row follows its car. */
export const RaceStandingsTower: React.FC<Props> = ({ index, clock, followSlot, onFollow, pittedAt, onTrack, onHover, className = '' }) => {
  // Race gaps to the class leader, or to the car ahead in the class.
  const [toAhead, setToAhead] = useState(false);
  const step = useSyncExternalStore(clock.subscribe, () => Math.floor(clock.getState().timeSec * STEPS_PER_SEC));
  const rows = useMemo(() => raceStandingsAt(index, step / STEPS_PER_SEC), [index, step]);
  const pitted = pittedAt(step / STEPS_PER_SEC);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const hoverAt = (event: React.PointerEvent, slot: number | null) => {
    const { clientX: x, clientY: y } = event;
    const previous = pointer.current;
    // A new row can move under a stationary pointer when the running order changes.
    if (previous?.x === x && previous.y === y) return;
    pointer.current = { x, y };
    onHover(slot);
  };

  return (
    <section aria-label="Standings" className={`flex min-h-0 flex-col border-l border-lmu-border bg-lmu-strip ${className}`}>
      <div className="grid grid-cols-[2.25rem_1fr_5.5rem] gap-2 border-b border-lmu-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-lmu-muted">
        <span>Pos</span><span>Driver</span>
        {index.isRace ? (
          <button type="button" onClick={() => setToAhead(value => !value)} aria-pressed={toAhead}
            title={toAhead ? 'Gap to the car ahead in the class: click for the gap to the class leader' : 'Gap to the class leader: click for the gap to the car ahead'}
            className={`justify-self-end rounded px-1 uppercase tracking-wider hover:bg-lmu-card hover:text-lmu-text ${FOCUS_RING}`}>
            {toAhead ? 'Interval' : 'Gap'}
          </button>
        ) : <span className="text-right">Best</span>}
      </div>
      <ol className="min-h-0 flex-1 overflow-y-auto" data-testid="race-standings"
        onPointerMove={event => { if (event.target === event.currentTarget) hoverAt(event, null); }}
        onPointerLeave={() => { pointer.current = null; onHover(null); }}>
        {rows.map(row => {
          const tone = carClassTone(row.car.carClass);
          const followed = row.car.slot === followSlot;
          const you = row.car.isPlayer === true;
          // Out of the race (its status in the gap column) or in the pits: the faint text tier and the class's faded step.
          const out = row.gap?.kind === 'out';
          const dimmed = out || pitted.has(row.car.slot);
          // The selected car reads loudest (white, bold name); your row keeps the accent tint and the You chip.
          const fill = you ? (followed ? 'bg-lmu-accent/20' : 'bg-lmu-accent/10') : followed ? 'bg-lmu-card' : '';
          const text = dimmed ? 'text-lmu-faint' : followed ? 'text-lmu-text' : you ? 'text-lmu-text' : 'text-lmu-text-soft';
          return (
            <li key={row.car.slot}>
              <button type="button" onClick={() => onFollow(row.car.slot)} onDoubleClick={() => onTrack(row.car.slot)} aria-pressed={followed}
                title="Click to select, double click to follow on the map"
                onPointerEnter={event => hoverAt(event, row.car.slot)} onPointerMove={event => hoverAt(event, row.car.slot)}
                onFocus={() => onHover(row.car.slot)} onBlur={() => onHover(null)}
                className={`grid w-full grid-cols-[2.25rem_1fr_5.5rem] items-center gap-2 px-3 py-1 text-left text-xs hover:bg-lmu-card ${fill} ${text} ${FOCUS_RING}`}>
                <span className="flex items-center gap-1.5 font-mono">
                  <span aria-hidden="true" className={`h-3.5 w-1 rounded-sm ${dimmed ? tone.barFaded : tone.bar}`} />{row.position}
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  {/* A car without a known make keeps the logo's space, so the numbers line up. */}
                  <CarLogo carType={row.car.carType} size="xs" className={dimmed ? 'opacity-50' : ''} fallback={<span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />} />
                  {row.car.carNumber && <span className={`shrink-0 font-mono ${dimmed ? tone.textFaded : tone.text}`}>#{row.car.carNumber}</span>}
                  <span className={`truncate ${followed ? 'font-extrabold' : ''}`}>{row.car.name}</span>
                  {you && <span className="shrink-0 rounded bg-lmu-accent/20 px-1.5 text-[11px] font-bold text-lmu-accent-soft">You</span>}
                </span>
                <span className={`text-right font-mono ${out ? 'text-lmu-loss-soft' : ''}`}>
                  {index.isRace || out ? formatRaceGap(toAhead ? row.interval : row.gap, true) : row.bestLapSec !== null ? formatTime(row.bestLapSec) : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
