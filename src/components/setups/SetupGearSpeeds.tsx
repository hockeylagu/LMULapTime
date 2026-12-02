import React from 'react';
import { SetupTag } from './SetupColumnHead.js';
import type { SheetGearSpeeds } from './setupSheetRows.js';

/**
 * The gears' top speeds under the sheet: information, not a setting (driver, 2026-12-01: "the top speed per gear is cool
 * info but not a setup per say?"). A 10px caption with the unit once, the gears across, one line of speeds per setup,
 * each line led by its side's tag in a comparison, numbers aligned gear by gear. A setup with no gears (a file, a saved
 * setup) reads one dash. Never marked, never filtered.
 */
export const SetupGearSpeeds: React.FC<{ speeds: SheetGearSpeeds }> = ({ speeds }) => {
  const pair = speeds.speeds.length === 2;
  return (
    <table className="text-xs" data-testid="setup-gear-speeds">
      <caption className="pb-1 text-left text-[10px] font-bold uppercase tracking-wider text-lmu-muted">
        Top speed per gear <span className="font-normal normal-case tracking-normal text-lmu-faint">km/h</span>
      </caption>
      <thead>
        <tr className="border-b border-lmu-border/60">
          {pair && <td />}
          {speeds.gears.map(gear => (
            <th key={gear} scope="col" className="h-6 min-w-12 pl-3 text-right align-bottom font-mono text-[10px] font-bold text-lmu-faint tabular-nums">
              <span className="sr-only">Gear </span>{gear}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-lmu-border/40">
        {speeds.speeds.map((line, index) => {
          const side = index === 0 ? 'A' : 'B';
          return (
            <tr key={side} className="h-7" data-testid="setup-gear-line">
              {pair && <th scope="row" className="pr-1 text-left font-normal"><SetupTag side={side} /></th>}
              {line === null ? (
                <td colSpan={speeds.gears.length} className="pl-3 font-mono text-lmu-faint" title="No gear graph: a setup file or a saved setup states no top speeds">—</td>
              ) : line.map((speed, gear) => (
                <td key={speeds.gears[gear]} className={`pl-3 text-right font-mono tabular-nums ${speed === null ? 'text-lmu-faint' : 'text-lmu-text-soft'}`}>
                  {speed ?? '—'}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};
