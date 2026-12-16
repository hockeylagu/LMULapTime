import type { LiveSessionResult } from '../../../../shared/types/liveInsights.js';
import type { LiveSnapshot } from '../../../../shared/types/live.js';
import { formatLapTime, UNKNOWN } from '../liveFormat.js';
import { formatAmount, formatPerLap, resourceName } from '../race/livePlanFormat.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import { pluralize } from '../../../utils/format/countFormat.js';

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="min-w-0 border-l border-lmu-border pl-10">
    <h2 className="text-[44px] font-semibold text-lmu-muted">{label}</h2>
    <div className="mt-3 whitespace-nowrap font-mono text-[96px] font-bold tracking-[-0.025em]">{value}</div>
    {note && <p className="mt-3 text-[40px] font-semibold text-lmu-text-soft">{note}</p>}
  </div>;
}

/** `0.93`, `SET 0.95 · 8 LAPS`: the ratio the car really ran, against the setting it ran with. */
function fuelRatioFigure(ratio: NonNullable<LiveSessionResult['fuelRatio']>) {
  return { value: ratio.ratio.toFixed(2),
    note: [ratio.setting !== null ? `SET ${ratio.setting.toFixed(2)}` : null, pluralize(ratio.laps, 'LAP', 'LAPS')].filter(Boolean).join(' · ') };
}

/**
 * Live result, explicitly provisional; only captured clean laps contribute to the average. Practice and qualifying
 * end on what the race takes from them: the tread, the use per lap and, for a VE car, the fuel ratio it really ran.
 */
export function LiveSessionReview({ snapshot, result }: { snapshot: LiveSnapshot; result: LiveSessionResult }) {
  const practice = result.kind === 'practice';
  const beforeRace = result.kind === 'qualifying' || practice;
  const settled = practice || (beforeRace && result.settled === true);
  const ratio = beforeRace && result.fuelRatio ? fuelRatioFigure(result.fuelRatio) : null;
  const record = snapshot.identity?.personalBestSeconds ?? null;
  const delta = record !== null && result.bestLap !== null ? result.bestLap - record : null;
  const unit = result.resourceKind === 'fuel' ? 'L' : '%';
  const consumptionDelta = result.actualPerLap !== null && result.plannedPerLap !== null ? result.actualPerLap - result.plannedPerLap : null;
  return <section aria-label="Live session result" data-testid="live-session-review" className="flex min-h-0 flex-1 flex-col justify-center gap-10">
    <div>
      <h1 className="text-[120px] font-bold leading-tight tracking-[-0.03em]">{practice ? 'PRACTICE COMPLETE' : beforeRace ? settled ? 'QUALIFYING COMPLETE' : 'QUALIFYING · WAITING' : result.finishStatus === 2 ? 'RACE · DNF' : result.finishStatus === 3 ? 'RACE · DISQUALIFIED' : 'RACE COMPLETE'}</h1>
      {!settled && <p className="mt-5 text-[48px] font-semibold text-lmu-warn">PROVISIONAL RESULT</p>}
    </div>
    <div className="grid grid-cols-3 gap-10">
      <Figure label="CLASS POSITION" value={result.classPlace !== null ? `P${result.classPlace}` : UNKNOWN} note={result.overallPlace !== null && result.overallPlace !== result.classPlace ? `OVERALL P${result.overallPlace}` : undefined}/>
      <Figure label="BEST VALID LAP" value={formatLapTime(result.bestLap)}/>
      <Figure label={beforeRace ? 'VS PERSONAL RECORD' : 'CLEAN AVERAGE'} value={beforeRace ? delta === null ? UNKNOWN : `${formatSigned(delta, 3)} s` : formatLapTime(result.cleanAverage)} note={beforeRace ? undefined : `${result.cleanLaps} CLEAN LAPS${result.completeHistory ? '' : ' · CAPTURED ONLY'}`}/>
    </div>
    <div className="grid grid-cols-3 gap-10 border-t border-lmu-border pt-12">
      <Figure label={beforeRace ? 'FITTED TYRE TREAD' : 'PIT STOPS'} value={beforeRace ? result.tyreTread === null ? UNKNOWN : `${Math.round(result.tyreTread * 100)}%` : result.pitStops?.toString() ?? UNKNOWN}/>
      {ratio ? <Figure label="MEASURED USE / LAP" value={`${formatPerLap(result.actualPerLap, unit)} ${unit}`}/>
        : <Figure label={result.resourceKind ? `${resourceName(result.resourceKind)} REMAINING` : 'RESOURCE REMAINING'} value={`${formatAmount(result.resourceRemaining, unit)}${unit}`}/>}
      {ratio ? <Figure label="REAL FUEL RATIO" value={ratio.value} note={ratio.note}/>
        : <Figure label={beforeRace ? 'MEASURED USE / LAP' : 'USE VS START PLAN'} value={beforeRace ? `${formatPerLap(result.actualPerLap, unit)} ${unit}` : consumptionDelta === null ? UNKNOWN : `${consumptionDelta >= 0 ? '+' : '−'}${formatPerLap(Math.abs(consumptionDelta), unit)} ${unit}`} note={beforeRace ? undefined : 'LAST CLEAN LAPS'}/>}
    </div>
    {snapshot.audit?.status === 'unavailable' && <p className="text-[40px] text-lmu-muted">STRATEGY HISTORY COULD NOT BE SAVED</p>}
  </section>;
}
