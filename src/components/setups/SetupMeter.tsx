import React from 'react';
import type { SheetMeter } from './setupSheetRows.js';

const share = (index: number, count: number) => (index / (count - 1)) * 100;
const left = (percent: number) => `calc(${percent}% - ${percent / 50}px)`;

/**
 * A value's place in its range: a hairline with a tick at the position, quiet and neutral, never a control. With no
 * meter (fixed, or fewer than three positions) it keeps its width so every value starts on one edge. Dropping the meter
 * means rendering only the spacer here; the rows stay as they are. In the setup builder a shorter faint tick marks
 * where the starting setup was (`start`), so the meter moves with the value and the start stays visible.
 */
export const SetupMeter: React.FC<{ meter: (SheetMeter & { start?: number | null }) | null }> = ({ meter }) => {
  if (!meter) return <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-5 shrink-0" />;
  const start = meter.start ?? null;
  return (
    <span aria-hidden="true" data-testid="setup-meter" className="relative mr-1.5 inline-block h-2 w-5 shrink-0 align-middle">
      <span className="absolute inset-x-0 top-1/2 h-px bg-lmu-faint" />
      {start !== null && start !== meter.index && (
        <span className="absolute top-0.5 bottom-0.5 w-0.5 rounded-sm bg-lmu-faint" style={{ left: left(share(start, meter.count)) }} data-testid="setup-meter-start" />
      )}
      <span className="absolute inset-y-0 w-0.5 rounded-sm bg-lmu-muted" style={{ left: left(share(meter.index, meter.count)) }} />
    </span>
  );
};
