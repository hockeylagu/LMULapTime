import React from 'react';
import type { SheetMeter } from './setupSheetRows.js';

/**
 * A value's place in its range: a hairline with a tick at the position, quiet and neutral, never a control. With no
 * meter (fixed, or fewer than three positions) it keeps its width so every value starts on one edge. Dropping the meter
 * means rendering only the spacer here; the rows stay as they are.
 */
export const SetupMeter: React.FC<{ meter: SheetMeter | null }> = ({ meter }) => {
  if (!meter) return <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-5 shrink-0" />;
  const share = (meter.index / (meter.count - 1)) * 100;
  return (
    <span aria-hidden="true" data-testid="setup-meter" className="relative mr-1.5 inline-block h-2 w-5 shrink-0 align-middle">
      <span className="absolute inset-x-0 top-1/2 h-px bg-lmu-faint" />
      <span className="absolute inset-y-0 w-0.5 rounded-sm bg-lmu-muted" style={{ left: `calc(${share}% - ${share / 50}px)` }} />
    </span>
  );
};
