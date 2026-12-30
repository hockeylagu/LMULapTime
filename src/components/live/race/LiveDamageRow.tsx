import type { LiveDamage, LiveStrategy } from '../../../../shared/types/liveStrategy.js';
import { damageStop } from '../../../../shared/domain/live/radio/damageStop.js';
import { UNKNOWN } from '../liveFormat.js';
import { RACE_COLUMN, RACE_LEAD, RACE_ROW, UNRULED } from '../raceColumns.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import { pluralize } from '../../../utils/format/countFormat.js';

const LABEL = 'mb-2 whitespace-nowrap text-[48px] font-semibold text-lmu-text-soft';
const VALUE = 'whitespace-nowrap font-mono text-[88px] font-semibold leading-[1.1] tracking-[-0.025em]';
const UNIT = 'ml-3 text-[48px] font-normal text-lmu-text-soft';

/** A damage share as a percent; above 1 (the body after a big hit) its full scale is unknown. */
const share = (value: number | null) => (value === null ? UNKNOWN : value > 1 ? '100+' : String(Math.round(value * 100)));

/**
 * A red alert in the session bar's place while damage matters: the pace it costs (measured on the driver's own laps),
 * how bad the suspension and body are, the loss to the finish at that pace, and what the repair costs: the whole stop, or
 * the repair alone in a stop planned anyway (`damageStop`), with the bar's data status at its right end. Never a repair call: the driver weighs the two.
 */
export function LiveDamageRow({ damage, strategy, lapsLeft, status }: {
  damage: LiveDamage; strategy: LiveStrategy; lapsLeft: number | null; status: { label: string; className: string };
}) {
  const pace = damage.paceLossPerLap;
  const stop = damageStop(strategy);
  return (
    <section
      aria-label="Damage impact"
      data-testid="live-damage-row"
      className={`${RACE_ROW} relative h-[184px] shrink-0 items-center rounded-xl bg-lmu-loss/15 ring-2 ring-inset ring-lmu-loss`}
    >
      <div className={RACE_LEAD}>
        <h2 className={LABEL}>PACE LOSS · MEASURED</h2>
        <div className={`${VALUE} ${pace ? 'text-lmu-loss' : ''}`}>
          {pace === null ? <span className="text-lmu-muted">{UNKNOWN}</span> : formatSigned(pace, 1)}
          <span className={UNIT}>s/lap</span>
        </div>
      </div>
      <div className={`${RACE_COLUMN} ${UNRULED}`}>
        <h2 className={LABEL}>SUSPENSION</h2>
        <div className={VALUE}>
          {share(damage.suspension)}%
          <span className={UNIT}>BODY {share(damage.body)}%</span>
        </div>
      </div>
      <div className={`${RACE_COLUMN} ${UNRULED}`}>
        <h2 className={LABEL}>{lapsLeft !== null ? `TO FINISH · ${pluralize(lapsLeft, 'LAP', 'LAPS')}` : 'TO FINISH'}</h2>
        <div className={`${VALUE} ${damage.lossToFinish ? 'text-lmu-loss' : ''}`}>
          {damage.lossToFinish === null ? <span className="text-lmu-muted">{UNKNOWN}</span> : formatSigned(damage.lossToFinish, 1)}
          <span className={UNIT}>s</span>
        </div>
      </div>
      <div className={`${RACE_COLUMN} ${UNRULED}`}>
        <h2 className={LABEL}>{stop?.extraStop ? 'STOP COST · EST.' : 'REPAIR TIME · EST.'}</h2>
        <div className={VALUE}>
          {stop === null ? <span className="text-lmu-muted">{UNKNOWN}</span> : stop.seconds}
          <span className={UNIT}>s</span>
        </div>
      </div>
      <div data-testid="live-status" className={`absolute bottom-[34px] right-9 font-mono text-[48px] font-semibold ${status.className}`}>{status.label}</div>
    </section>
  );
}
