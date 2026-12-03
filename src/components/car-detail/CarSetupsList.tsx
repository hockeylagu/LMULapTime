import React from 'react';
import type { CarSetupUse } from '../../../shared/types/cars/carSetup.js';
import { SEGMENT_NARROWED, SEGMENT_RESTING } from '../common/SessionTypePills.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import type { SetupSlot } from '../setups/setupText.js';
import { CAR_SETUP_FILTERS, drivenRuns, type CarSetupEntry, type CarSetupFilter } from './carSetupList.js';
import { DrivenSetupRow, SavedSetupRow, SetupFileRow } from './CarSetupRows.js';

const HEADERS: ReadonlyArray<{ label: string; width: string; align: 'left' | 'right'; hint?: string; sr?: boolean }> = [
  { label: 'Compare', width: 'w-[8%]', align: 'left', hint: 'Tick two setups to compare them' },
  { label: 'Name', width: 'w-[20%]', align: 'left', hint: "A driven setup goes by the names of your setups and the game's files that read the same" },
  { label: 'Kind', width: 'w-[8%]', align: 'left' },
  { label: 'Circuit', width: 'w-[12%]', align: 'left' },
  { label: 'Rule', width: 'w-[7%]', align: 'left', hint: 'Fixed: a fixed setup session\'s setup, only its free values change. Open: every value changes.' },
  { label: 'Details', width: 'w-[19%]', align: 'left' },
  { label: 'Date', width: 'w-[9%]', align: 'right', hint: 'Your setup: last changed. Driven: last driven. Game file: saved.' },
  { label: 'Driven', width: 'w-[11%]', align: 'right', hint: 'The runs of the driven setups that read the same' },
  { label: 'Edit', width: 'w-[6%]', align: 'right', sr: true },
];

/** The All / Mine / Driven / Game files segments, a count on each: the filter control, red when it narrows the list. */
export const CarSetupsFilterPills: React.FC<{ filter: CarSetupFilter; counts: Record<CarSetupFilter, number>; onFilter: (filter: CarSetupFilter) => void }> = ({ filter, counts, onFilter }) => (
  <div role="group" aria-label="Show setups" className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-lmu-border bg-lmu-bg px-1.5 font-semibold">
    {CAR_SETUP_FILTERS.map(option => {
      const selected = filter === option.value;
      return (
        <button key={option.value} type="button" aria-pressed={selected} title={option.hint} onClick={() => onFilter(option.value)}
          className={`inline-flex h-6 items-center gap-1.5 rounded-[5px] border px-3.5 font-mono text-xs font-bold uppercase leading-none tracking-wider whitespace-nowrap transition-colors cursor-pointer ${FOCUS_RING} ${
            !selected ? 'border-lmu-border text-lmu-faint hover:border-lmu-rule hover:text-lmu-text' : option.value === 'all' ? SEGMENT_RESTING : SEGMENT_NARROWED}`}>
          {option.label}<span className="tabular-nums">{counts[option.value]}</span>
        </button>
      );
    })}
  </div>
);

interface CarSetupsListProps {
  carId: string;
  entries: readonly CarSetupEntry[];
  setups: readonly CarSetupUse[];
  buildable: boolean;
  /** The card's two compare ticks, over every kind. */
  isTicked: (slot: SetupSlot) => boolean;
  full: boolean;
  onTick: (slot: SetupSlot, ticked: boolean) => void;
}

/** The car's setups, one table: the driver's own, the driven ones and the game files, latest first. */
export const CarSetupsList: React.FC<CarSetupsListProps> = ({ carId, entries, setups, buildable, isTicked, full, onTick }) => (
  <div className="overflow-x-auto">
    <table className="w-full table-fixed text-left text-xs">
      <caption className="sr-only">Setups of this car: yours, the driven ones and the game&apos;s files, latest first</caption>
      <colgroup>{HEADERS.map(header => <col key={header.label} className={header.width} />)}</colgroup>
      <thead className="bg-lmu-bg/80 uppercase tracking-wider text-[11px] font-bold text-lmu-muted border-b border-lmu-border">
        <tr>
          {HEADERS.map(header => (
            <th key={header.label} scope="col" title={header.hint} className={`px-3 py-3 ${header.align === 'right' ? 'text-right' : 'text-left'}`}>
              {header.sr ? <span className="sr-only">{header.label}</span> : header.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-lmu-border/60">
        {entries.map(entry => {
          const ticks = { buildable, ticked: isTicked(entry.slot), full, onTick: (ticked: boolean) => onTick(entry.slot, ticked) };
          switch (entry.kind) {
            case 'mine': return <SavedSetupRow key={entry.key} carId={carId} saved={entry.saved} runs={drivenRuns(entry.saved.carSetupKeys, setups)} {...ticks} />;
            case 'driven': return <DrivenSetupRow key={entry.key} carId={carId} use={entry.use} ordinal={entry.ordinal} {...ticks} />;
            case 'file': return <SetupFileRow key={entry.key} carId={carId} file={entry.file} runs={drivenRuns(entry.file.carSetupKeys, setups)} {...ticks} />;
          }
        })}
      </tbody>
    </table>
  </div>
);
