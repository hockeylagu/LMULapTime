import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { GitCompareArrows, SlidersHorizontal } from 'lucide-react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import type { CarSetups, CarSetupUse } from '../../../shared/types/cars/carSetup.js';
import { apiErrorMessage, fetchJson } from '../../api/apiClient.js';
import { useRequest } from '../../api/useRequest.js';
import { FOCUS_RING, SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { LastDriven } from '../cars/CarCard.js';
import { CarSavedSetupsTable } from './CarSavedSetupsTable.js';
import { CarSetupFilesTable } from './CarSetupFilesTable.js';
import { SetupCompareTick } from './SetupCompareTick.js';
import { SetupNames } from '../setups/SetupNames.js';
import { carSetupsHref, FIXED_SETUP_HINT, OPEN_SETUP_HINT, setupSlotParam, type SetupSlot } from '../setups/setupText.js';

const loadCarSetups = (carId: string, signal: AbortSignal): Promise<CarSetups> =>
  fetchJson<CarSetups>(`/api/car/${encodeURIComponent(carId)}/setups`, { signal });

const FIGURE = 'px-3 py-2 text-right font-mono tabular-nums';
const LINK = `rounded-sm hover:underline underline-offset-4 ${FOCUS_RING}`;
/** `width` is the share with the Name column, `soloWidth` without it; the Name column has no `soloWidth`. */
interface Header { label: string; width: string; soloWidth?: string; align: 'left' | 'right'; hint?: string }
const HEADERS: readonly Header[] = [
  { label: 'Compare', width: 'w-[8%]', soloWidth: 'w-[8%]', align: 'left', hint: 'Tick two setups to compare them' },
  { label: 'Circuit', width: 'w-[22%]', soloWidth: 'w-[28%]', align: 'left' },
  { label: 'Name', width: 'w-[18%]', align: 'left', hint: "The saved setups and the game's setup files that read the same as the setup" },
  { label: 'Setup rule', width: 'w-[10%]', soloWidth: 'w-[12%]', align: 'left', hint: 'Fixed: the event fixed the setup. Open: the driver could change it.' },
  { label: 'Sessions', width: 'w-[9%]', soloWidth: 'w-[11%]', align: 'right' },
  { label: 'Runs', width: 'w-[7%]', soloWidth: 'w-[9%]', align: 'right' },
  { label: 'First driven', width: 'w-[13%]', soloWidth: 'w-[16%]', align: 'right' },
  { label: 'Last driven', width: 'w-[13%]', soloWidth: 'w-[16%]', align: 'right', hint: 'Opens the latest session with the setup' },
];

const shortName = (use: CarSetupUse) => getCircuitSpecification(use.trackVenue, use.trackCourse, null, null, use.layoutKey).shortName;

interface RowProps { use: CarSetupUse; carId: string; ticked: boolean; full: boolean; showNames: boolean; onTick: (ticked: boolean) => void; }

/** One setup driven on a circuit: a click opens it; the tick picks it for the comparison. */
const SetupRow: React.FC<RowProps> = ({ use, carId, ticked, full, showNames, onTick }) => {
  const navigate = useNavigate();
  const name = shortName(use);
  const href = carSetupsHref(carId, { setupId: use.setupId });
  const open = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('a, input, label')) return;
    void navigate(href);
  };
  return (
    <tr data-testid="car-setup-row" onClick={open} className="cursor-pointer hover:bg-lmu-cardHover transition-colors">
      <td className="px-3 py-2"><SetupCompareTick what={`the ${name} setup`} ticked={ticked} full={full} onTick={onTick} /></td>
      <th scope="row" className="px-3 py-2 text-left font-semibold text-lmu-text">
        <Link to={href} title={use.track} className={`block truncate ${LINK}`}>{name}</Link>
      </th>
      {showNames && (
        <td className="px-3 py-2">
          {use.savedNames.length + use.fileNames.length > 0 ? <SetupNames saved={use.savedNames} files={use.fileNames} /> : <span className="text-lmu-muted">—</span>}
        </td>
      )}
      <td className="px-3 py-2">
        <span className="cursor-help text-lmu-text-soft" title={use.fixedSetup ? FIXED_SETUP_HINT : OPEN_SETUP_HINT}>{use.fixedSetup ? 'Fixed' : 'Open'}</span>
      </td>
      <td className={`${FIGURE} text-lmu-text-soft`}>{use.sessions.toLocaleString()}</td>
      <td className={`${FIGURE} text-lmu-text-soft`}>{use.runs.toLocaleString()}</td>
      <td className={`${FIGURE} text-lmu-muted`}><LastDriven timestamp={use.firstDrivenTimestamp} /></td>
      <td className={FIGURE}>
        <Link to={`/session/${encodeURIComponent(use.latestSessionId)}`} aria-label={`Open the latest session with the ${name} setup`}
          title="Open the latest session with this setup" className={`text-lmu-text-soft hover:text-white ${LINK}`}>
          <LastDriven timestamp={use.lastDrivenTimestamp} />
        </Link>
      </td>
    </tr>
  );
};

/** The compare action: enabled once two setups or files are ticked. */
const CompareAction: React.FC<{ carId: string; picked: readonly SetupSlot[] }> = ({ carId, picked }) => (picked.length === 2
  ? <Link to={carSetupsHref(carId, picked[0], picked[1])} className={SECONDARY_BUTTON}><GitCompareArrows className="size-3.5" aria-hidden="true" />Compare</Link>
  : (
    <button type="button" disabled className={SECONDARY_BUTTON} title="Tick two setups to compare them">
      <GitCompareArrows className="size-3.5" aria-hidden="true" />Compare
    </button>
  ));

/**
 * Every setup driven in the car, one row per setup and circuit, latest driven first. It loads on its own request, so
 * the rest of the car page never waits for it.
 */
export const CarSetupsCard: React.FC<{ carId: string }> = ({ carId }) => {
  const { data, error, loading, reload } = useRequest(carId, loadCarSetups);
  // Driven setups, saved setups and setup files share the two ticks.
  const [picked, setPicked] = useState<SetupSlot[]>([]);
  const setups = data?.setups ?? [];
  const files = data?.files ?? [];
  const saved = data?.saved ?? [];
  // The Name column shows when a driven setup can go by a saved setup's or a file's name.
  const showNames = files.length + saved.length > 0;
  const headers = HEADERS.filter(header => showNames || header.soloWidth !== undefined);
  const isTicked = (slot: SetupSlot) => picked.some(entry => setupSlotParam(entry) === setupSlotParam(slot));
  const tick = (slot: SetupSlot, ticked: boolean) => setPicked(current => {
    const others = current.filter(entry => setupSlotParam(entry) !== setupSlotParam(slot));
    if (!ticked) return others;
    return others.length < current.length || current.length >= 2 ? current : [...current, slot];
  });
  const full = picked.length >= 2;

  return (
    <SectionCard compact icon={SlidersHorizontal} title="Setups" count={data && setups.length > 0 ? setups.length : undefined} data-testid="car-setups"
      actions={setups.length + files.length + saved.length > 1 ? <CompareAction carId={carId} picked={picked} /> : undefined}>
      {!data ? (
        loading ? <p role="status" className="py-4 text-center text-xs text-lmu-muted animate-pulse">Loading setups</p> : (
          <div className="flex items-center justify-between gap-3 py-2">
            <p role="alert" className="text-xs text-lmu-loss">{apiErrorMessage(error, 'The setups could not be loaded.')}</p>
            <button type="button" onClick={reload} className={`text-xs font-bold text-lmu-text-soft hover:text-white ${FOCUS_RING}`}>Try again</button>
          </div>
        )
      ) : (
        <div className="space-y-4">
          {setups.length === 0 ? (
            <p role="status" className="py-4 text-xs text-lmu-muted">No setup recorded in this car yet: setups come from the game's telemetry recordings.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-left text-xs">
                <caption className="sr-only">Setups driven in this car, latest first</caption>
                <colgroup>{headers.map(header => <col key={header.label} className={showNames ? header.width : header.soloWidth} />)}</colgroup>
                <thead className="bg-lmu-bg/80 uppercase tracking-wider text-[11px] font-bold text-lmu-muted border-b border-lmu-border">
                  <tr>
                    {headers.map(header => (
                      <th key={header.label} scope="col" title={header.hint} className={`px-3 py-3 ${header.align === 'right' ? 'text-right' : 'text-left'}`}>
                        {header.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-lmu-border/60">
                  {setups.map(use => (
                    <SetupRow key={`${use.setupId}:${use.layoutKey}:${use.track}`} use={use} carId={carId} ticked={isTicked({ setupId: use.setupId })}
                      full={full} showNames={showNames} onTick={ticked => tick({ setupId: use.setupId }, ticked)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <CarSavedSetupsTable carId={carId} saved={saved} setups={setups} isTicked={isTicked} full={full} onTick={tick} />
          {(setups.length > 0 || showNames) && (
            <CarSetupFilesTable carId={carId} files={files} setups={setups} isTicked={isTicked} full={full} onTick={tick} />
          )}
        </div>
      )}
    </SectionCard>
  );
};
