import type { CornerInsight } from './cornerInsight.js';
import { marksText } from './cornerCardText.js';

export function PassContext({ insight, compact = false }: { insight: CornerInsight; compact?: boolean }) {
  const marks = marksText(insight.marks, insight.counts, false);
  const weather = insight.wet == null ? 'Condition unknown' : insight.wet ? 'Wet' : 'Dry';
  return (
    <section aria-label="Pass context" className={`space-y-1 text-lmu-text-soft ${compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-[13px]'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <span className="text-xs text-lmu-muted">{compact ? 'L' : 'Pass context · Lap '}{insight.lapNumber} · {weather}</span>
        {marks && <span className="text-lmu-warn">{marks}</span>}
      </div>
      {insight.ahead && <p>{insight.ahead}</p>}
      {insight.previousPitLap != null && <p className="text-lmu-muted">Last recorded stop · L{insight.previousPitLap}</p>}
    </section>
  );
}
