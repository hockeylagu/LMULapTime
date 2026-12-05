import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { GitCompareArrows, SlidersHorizontal } from 'lucide-react';
import type { CarSetups } from '../../../shared/types/cars/carSetup.js';
import { apiErrorMessage, fetchJson } from '../../api/apiClient.js';
import { fetchSetupDefinition } from '../../api/savedSetupApi.js';
import { useRequest } from '../../api/useRequest.js';
import { FOCUS_RING, SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { carSetupsHref, setupSlotParam, type SetupSlot } from '../setups/setupText.js';
import { NewSetupButton } from '../setups/NewSetupButton.js';
import { carSetupCounts, carSetupEntries, emptyListText, type CarSetupFilter } from './carSetupList.js';
import { CarSetupsFilterPills, CarSetupsList } from './CarSetupsList.js';

/** The car's setups, and whether the data package has its setup definition ("New setup", "Edit"). */
interface CardData { list: CarSetups; buildable: boolean; }

const loadCarSetups = async (carId: string, signal: AbortSignal): Promise<CardData> => {
  const [list, buildable] = await Promise.all([
    fetchJson<CarSetups>(`/api/cars/${encodeURIComponent(carId)}/setups`, { signal }),
    // Only whether it exists: without one (404), or on any other failure, the builder is not offered.
    fetchSetupDefinition(carId, signal).then(() => true, () => false),
  ]);
  return { list, buildable };
};

/** The compare action: enabled once two setups are ticked, from any area. */
const CompareAction: React.FC<{ carId: string; picked: readonly SetupSlot[] }> = ({ carId, picked }) => (picked.length === 2
  ? <Link to={carSetupsHref(carId, picked[0], picked[1])} className={SECONDARY_BUTTON}><GitCompareArrows className="size-3.5" aria-hidden="true" />Compare</Link>
  : (
    <button type="button" disabled className={SECONDARY_BUTTON} title="Tick two setups to compare them">
      <GitCompareArrows className="size-3.5" aria-hidden="true" />Compare
    </button>
  ));

/**
 * The car's setups as one list with a filter (driver, 2026-12-02: "one list + filter", over three areas): the driver's
 * own (the only ones that change), the driven ones and the game files, latest first, each row saying its kind. "Edit"
 * on a driven setup or a file starts a new setup of the driver's from a copy of it. Two ticks in any mix open the
 * comparison; a tick stays when the filter hides its row. It loads on its own request, so the rest of the car page
 * never waits for it.
 */
export const CarSetupsCard: React.FC<{ carId: string }> = ({ carId }) => {
  const { data, error, loading, reload } = useRequest(carId, loadCarSetups);
  const [picked, setPicked] = useState<SetupSlot[]>([]);
  const [filter, setFilter] = useState<CarSetupFilter>('all');
  const setups = data?.list.setups ?? [];
  const entries = useMemo(() => (data ? carSetupEntries(data.list) : []), [data]);
  const shown = filter === 'all' ? entries : entries.filter(entry => entry.kind === filter);
  const isTicked = (slot: SetupSlot) => picked.some(entry => setupSlotParam(entry) === setupSlotParam(slot));
  const tick = (slot: SetupSlot, ticked: boolean) => setPicked(current => {
    const others = current.filter(entry => setupSlotParam(entry) !== setupSlotParam(slot));
    if (!ticked) return others;
    return others.length < current.length || current.length >= 2 ? current : [...current, slot];
  });
  const full = picked.length >= 2;

  return (
    <SectionCard compact icon={SlidersHorizontal} title="Setups" data-testid="car-setups"
      actions={(
        <div className="flex items-center gap-2">
          {entries.length > 1 && <CompareAction carId={carId} picked={picked} />}
          <NewSetupButton carId={carId} buildable={data ? data.buildable : null} />
        </div>
      )}>
      {!data ? (
        loading ? <p role="status" className="py-4 text-center text-xs text-lmu-muted animate-pulse">Loading setups</p> : (
          <div className="flex items-center justify-between gap-3 py-2">
            <p role="alert" className="text-xs text-lmu-loss">{apiErrorMessage(error, 'The setups could not be loaded.')}</p>
            <button type="button" onClick={reload} className={`text-xs font-bold text-lmu-text-soft hover:text-white ${FOCUS_RING}`}>Try again</button>
          </div>
        )
      ) : (
        <div className="space-y-3">
          {entries.length > 0 && <CarSetupsFilterPills filter={filter} counts={carSetupCounts(entries)} onFilter={setFilter} />}
          {shown.length === 0
            ? <p role="status" className="py-2 text-xs text-lmu-muted">{emptyListText(filter, data.buildable, setups.length + data.list.files.length > 0)}</p>
            : <CarSetupsList carId={carId} entries={shown} setups={setups} buildable={data.buildable} isTicked={isTicked} full={full} onTick={tick} />}
        </div>
      )}
    </SectionCard>
  );
};
