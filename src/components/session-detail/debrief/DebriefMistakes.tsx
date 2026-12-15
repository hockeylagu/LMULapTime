import { useState } from 'react';
import { ChevronDown, Zap } from 'lucide-react';
import { Term } from '../../common/Term.js';
import type { DebriefMistake } from './drivingHabits.js';
import { ONE_OFF_EXPLANATION } from './habitText.js';
import { readout, RowLink, SectionHeading, toggleClass } from './debriefParts.js';

const TIMES = ['', '', ' twice'];
/** Where the mistakes were, each turn once in race order: "T1 twice, T3". */
function mistakePlaces(mistakes: DebriefMistake[]): string {
  const counts = new Map<string, number>();
  for (const item of mistakes.toSorted((a, b) => a.lapNumber - b.lapNumber)) counts.set(item.turnLabel, (counts.get(item.turnLabel) ?? 0) + 1);
  return [...counts].map(([turn, count]) => `${turn}${TIMES[count] ?? ` ${count} times`}`).join(', ');
}

/**
 * The race's big mistakes (a spin, an off, a hit): one line with where they were and what they cost together; Details
 * opens one line each, its lap to replay, where, what happened and its cost.
 */
export function DebriefMistakes({ mistakes }: { mistakes: DebriefMistake[] }) {
  const [expanded, setExpanded] = useState(false);
  const totalSec = mistakes.reduce((sum, item) => sum + item.lossSec, 0);
  return (
    <section aria-labelledby="debrief-mistakes" className="space-y-1">
      <div className="flex items-baseline justify-between gap-3">
        <SectionHeading id="debrief-mistakes" icon={Zap} tone="text-lmu-loss"><Term explanation={ONE_OFF_EXPLANATION}>Mistakes</Term></SectionHeading>
        <span className={`${readout} text-lmu-text`} title="Time lost in these mistakes, against your usual">+{totalSec.toFixed(1)} s</span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs text-lmu-text-soft">{mistakePlaces(mistakes)}</p>
        <button type="button" aria-expanded={expanded} aria-label={expanded ? 'Hide the mistakes' : 'Show the mistakes'} onClick={() => setExpanded(open => !open)} className={toggleClass}>
          <span>{expanded ? 'Hide details' : 'Details'}</span>
          <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {expanded && (
        <ul className="space-y-1 border-l border-lmu-border pl-3">
          {mistakes.map(mistake => (
            <li key={`${mistake.lapNumber}-${mistake.turnLabel}`} className="flex items-baseline justify-between gap-3 text-xs text-lmu-text-soft">
              <span>
                <RowLink to={mistake.link} title={`Replay lap ${mistake.lapNumber} against your usual lap there`}>{`Lap ${mistake.lapNumber}`}</RowLink>
                {' · '}{mistake.turnLabel}{mistake.cause && <> · <Term explanation={mistake.cause.explanation}>{mistake.cause.label}</Term></>}
              </span>
              <span className="font-mono font-semibold tabular-nums text-lmu-text">+{mistake.lossSec.toFixed(1)} s</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
