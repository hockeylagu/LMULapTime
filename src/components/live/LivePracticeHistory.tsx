import { Fragment } from 'react';
import type { LiveLapRecord, LiveSessionBest } from '../../../shared/types/live.js';
import { useLiveTiming, type LiveTimingStore } from '../../api/liveStream.js';
import { LiveDelta } from './LiveDelta.js';
import { formatLapTime, formatSectorTime, UNKNOWN } from './liveFormat.js';
import { RunningLapClock } from './timing/RunningLapClock.js';
import { formatSigned } from '../../utils/format/signedFormat.js';

export const HISTORY_ROWS = 2;
/** Section height by completed rows (the race drops one while the damage row takes the top of the page). */
const HEIGHT = { 1: 'h-[420px]', 2: 'h-[530px]' } as const;

const HEAD = 'px-5 text-left text-[48px] font-medium text-lmu-text-soft';
const CELL = 'px-5 text-left font-mono text-[80px] font-medium leading-[1.08]';

/** A lap against the session best; unknown for an invalid lap or before a best exists. */
function vsBest(lap: LiveLapRecord, best: LiveSessionBest | null): number | null {
  return lap.valid && lap.lapSeconds !== null && best?.lapSeconds != null ? lap.lapSeconds - best.lapSeconds : null;
}

/**
 * The lap in progress, in the same pattern as the completed rows: lap number, the running lap clock (or the
 * estimated lap, `~` marked, when asked and known), and each sector as it is crossed. Only this row subscribes to
 * the 5 Hz timing stream; completed history stays stable.
 */
function CurrentLapRow({ store, estimate }: { store: LiveTimingStore; estimate: boolean }) {
  const timing = useLiveTiming(store);
  const estimated = estimate && !timing?.isOutLap ? timing?.lapEstimate?.seconds : null;
  return (
    <tr data-testid="live-history-current" className="border-b border-lmu-border bg-lmu-card font-bold">
      <th scope="row" className={CELL}>{timing?.lapNumber ?? UNKNOWN}</th>
      <td className={CELL} data-testid="live-history-current-time">
        {estimated != null && Number.isFinite(estimated) && estimated > 0
          ? <><span className="font-normal text-lmu-text-soft">~</span>{formatLapTime(estimated)}</>
          : <RunningLapClock lapNumber={timing?.lapNumber ?? 0} seconds={timing?.lapElapsedSeconds} />}
      </td>
      {[0, 1, 2].map((index) => (
        <td key={index} className={CELL}>{formatSectorTime(timing?.sectors[index])}</td>
      ))}
      <td className={CELL}><LiveDelta seconds={timing?.deltaSeconds ?? null} unit={false} /></td>
    </tr>
  );
}

/**
 * The lap in progress on top, then the last two laps and the session's best row. When the lap ends it moves
 * down as the newest completed row. Only that lap gets a second row of colored sector deltas, against the best sectors.
 * Rows not driven yet are held at full height with hidden cells, so the table never reflows as laps arrive.
 */
export function LivePracticeHistory({ laps, best, store, completedRows = HISTORY_ROWS, estimate = false }: {
  laps: LiveLapRecord[]; best: LiveSessionBest | null; store: LiveTimingStore; completedRows?: 1 | 2; estimate?: boolean;
}) {
  const rows = laps.slice(-completedRows).toReversed();
  const blanks = completedRows - rows.length;
  return (
    <section aria-label="Lap in progress and the last completed laps" className={`${HEIGHT[completedRows]} shrink-0 px-9`}>
      <table data-testid="live-history" className="h-full w-full table-fixed border-collapse">
        <colgroup><col className="w-[10%]" /><col className="w-[20%]" /><col /><col /><col /><col className="w-[17%]" /></colgroup>
        <thead className="h-16">
          <tr>
            <th scope="col" className={HEAD}>LAP</th>
            <th scope="col" className={HEAD}>LAP TIME</th>
            <th scope="col" className={HEAD}>S1</th>
            <th scope="col" className={HEAD}>S2</th>
            <th scope="col" className={HEAD}>S3</th>
            <th scope="col" className={HEAD}>VS BEST</th>
          </tr>
        </thead>
        <tbody>
          <CurrentLapRow store={store} estimate={estimate} />
          {rows.map((lap, row) => <Fragment key={lap.lapNumber}>
            <tr
              data-testid={row === 0 ? 'live-history-latest' : 'live-history-row'}
              className={`${row === 0 ? '' : 'border-b border-lmu-border'} ${lap.valid ? '' : 'text-lmu-muted'}`}
            >
              <th scope="row" className={`${CELL} ${row === 0 ? 'text-lmu-text' : 'text-lmu-muted'}`}>{lap.lapNumber}</th>
              <td className={CELL} title={lap.timeSource === 'lap-start' ? 'Computed lap time' : undefined}>{formatLapTime(lap.lapSeconds)}</td>
              {lap.sectors.map((sector, index) => (
                <td
                  key={index}
                  className={CELL}
                >
                  {formatSectorTime(sector)}
                </td>
              ))}
              <td className={CELL}><LiveDelta seconds={vsBest(lap, best)} unit={false} /></td>
            </tr>
            {row === 0 && <tr aria-label={`Lap ${lap.lapNumber} sector deltas against the best sectors`} className="border-b border-lmu-border">
              <th colSpan={2} scope="row" className="px-5 pb-3 text-left text-[32px] font-normal text-lmu-muted">
                VS BEST
              </th>
              {[0, 1, 2].map(index => {
                const time = lap.sectors[index];
                // Each sector against the session's best of that sector, from whichever lap it came.
                const reference = best?.bestSectors[index] ?? best?.lapSectors[index];
                const delta = time != null && reference != null ? time - reference : null;
                return <td key={index} data-testid={`live-completed-sector-delta-${index + 1}`} className="px-5 pb-3 text-left font-mono text-[64px] font-semibold leading-none">
                  {lap.valid ? <LiveDelta seconds={delta} unit={false} /> : <span className="text-lmu-muted">{delta === null ? UNKNOWN : formatSigned(delta, 3)}</span>}
                </td>;
              })}
              <td />
            </tr>}
          </Fragment>)}
          {Array.from({ length: blanks }, (_, index) => (
            <tr key={`blank-${index}`} aria-hidden="true" data-testid="live-history-blank" className="invisible border-b border-lmu-border">
              {Array.from({ length: 6 }, (_slot, cell) => <td key={cell} className={CELL}>{UNKNOWN}</td>)}
            </tr>
          ))}
          {rows.length === 0 && <tr aria-hidden="true" className="invisible"><td colSpan={6} className="h-[76px]" /></tr>}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-lmu-border" data-testid="live-history-best">
            <th scope="row" className="px-5 text-left text-[48px] font-medium text-lmu-text-soft">BEST</th>
            <td className={CELL}>{formatLapTime(best?.lapSeconds)}</td>
            {/* The best of each sector over the session's valid laps (the best lap's own until one is recorded here). */}
            {[0, 1, 2].map((index) => <td key={index} className={CELL}>{formatSectorTime(best?.bestSectors[index] ?? best?.lapSectors[index])}</td>)}
            <td className={CELL} />
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
