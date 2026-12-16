import type { ReactNode } from 'react';
import { formatSigned } from '../../../../utils/format/signedFormat.js';

/** Leave the scrub line clear and move the readout to its left near the right edge. */
export function cursorPlacement(cursorPct: number, layer: 'z-30' | 'z-50' = 'z-50') {
  const offset = cursorPct > 85 ? '-translate-x-full -ml-2.5' : 'ml-2.5';
  return {
    className: `absolute pointer-events-none flex items-center gap-1 top-9 ${layer} ${offset}`,
    style: { left: `${cursorPct}%` },
  };
}

export function DeltaValue({ seconds }: { seconds: number }) {
  const tone = seconds <= 0 ? 'border-lmu-gain/80 text-lmu-gain-soft' : 'border-lmu-loss/80 text-lmu-loss-soft';
  return (
    <span className={`px-2 py-0.5 rounded-md bg-lmu-badge font-mono font-bold text-[11px] shadow-marker-lift whitespace-nowrap border ${tone}`}>
      Δt: {formatSigned(seconds, 3, 's')}
    </span>
  );
}

export function BaselineValue({ children }: { children: ReactNode }) {
  return (
    <span className="px-1.5 py-0.5 rounded-md bg-lmu-badge border border-lmu-warn-strong/80 font-mono font-bold text-[10px] text-lmu-warn-soft shadow-marker-lift whitespace-nowrap">
      B: {children}
    </span>
  );
}
