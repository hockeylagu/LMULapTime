import React, { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import type { CarDetail } from '../../../shared/types/cars/carDetail.js';
import type { CarSetups, SavedSetup } from '../../../shared/types/cars/carSetup.js';
import type { CarSetupDefinition } from '../../../shared/types/cars/setupDefinition.js';
import { ApiError, apiErrorMessage, fetchJson } from '../../api/apiClient.js';
import { fetchSetupDefinition } from '../../api/savedSetupApi.js';
import { useRequest } from '../../api/useRequest.js';
import { updateSearchParams } from '../../utils/urlParams.js';
import { CarClassBadge } from '../common/CarClassBadge.js';
import { FOCUS_RING, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { LoadingState } from '../common/LoadingState.js';
import { MessageCard } from '../common/layout/MessageCard.js';
import { classLabel } from '../cars/CarClassSection.js';
import type { SetupSource } from './SetupColumnHead.js';
import { SetupSheetCard } from './SetupSheetCard.js';
import { NewSetupButton } from './NewSetupButton.js';
import { SavedNotice, type SavedUndo } from './SavedNotice.js';
import { parseSetupSlot, setupEditHref, setupSlotParam, type SetupSlot } from './setupText.js';
import { findSource, loadView, type LoadedView } from './setupSlotViews.js';

export interface CarSetupsPageProps {
  /** `carModelId` of the car. */
  carId: string;
}

/**
 * The car, its setups, and its setup definition from the data package (the setup builder's "Edit" and "New setup", and
 * the safe-or-pointy reading); null for a car without one.
 */
interface CarAndSetups { car: CarDetail['car']; list: CarSetups; definition: CarSetupDefinition | null; }

const loadCarAndSetups = async (carId: string, signal: AbortSignal): Promise<CarAndSetups> => {
  const id = encodeURIComponent(carId);
  const [detail, list, definition] = await Promise.all([
    fetchJson<CarDetail>(`/api/car/${id}`, { signal }),
    fetchJson<CarSetups>(`/api/car/${id}/setups`, { signal }),
    // A car without one (404) has no "Edit", no "New setup" and no reading; any other failure neither.
    fetchSetupDefinition(carId, signal).catch(() => null),
  ]);
  return { car: detail.car, list, definition };
};

const loadViews = ({ carId, slots }: { carId: string; slots: SetupSlot[] }, signal: AbortSignal): Promise<LoadedView[]> =>
  Promise.all(slots.map(slot => loadView(carId, slot, signal)));

/** The slot the page opens without `a`: the latest driven setup, else the latest setup file, else the latest saved setup. */
function latestSlot(list: CarSetups): SetupSlot | null {
  const [use] = list.setups, [file] = list.files, [saved] = list.saved;
  if (use) return { setupId: use.setupId };
  if (file) return { folder: file.folder, name: file.name };
  return saved ? { savedId: saved.id } : null;
}

const BackToCar: React.FC<{ carId: string; model?: string }> = ({ carId, model }) => (
  <Link to={`/car/${encodeURIComponent(carId)}`}
    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-lmu-card border border-lmu-border text-xs font-semibold text-lmu-muted hover:text-white hover:border-lmu-accent transition-colors ${FOCUS_RING}`}>
    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
    {model ? `Back to ${model}` : 'Back to the car'}
  </Link>
);

/**
 * A page or a part that could not be shown: unknown, empty or failed, with a way back and, on a failure, a retry; an
 * empty car's page offers "New setup" (`action`).
 */
const PageMessage: React.FC<{ carId: string; title: string; text: string; onRetry?: () => void; failed?: boolean; action?: React.ReactNode }> = ({ carId, title, text, onRetry, failed, action }) => (
  <MessageCard role={failed ? 'alert' : 'status'}>
    <p className="text-lg font-bold text-white mb-3">{title}</p>
    <p className="mb-4 break-words">{text}</p>
    <span className="inline-flex gap-3">
      {onRetry && <button type="button" onClick={onRetry} className={SECONDARY_BUTTON}>Try again</button>}
      {action}
      <Link to={`/car/${encodeURIComponent(carId)}`} className={PRIMARY_BUTTON}>Return to the car</Link>
    </span>
  </MessageCard>
);

const notFound = (error: unknown) => error instanceof ApiError && error.status === 404;

/**
 * A car's setups page (`/car/:carId/setups?a=…&b=…`): one setup, setup file or saved setup, or two side by side (a
 * slot is a driven setup's id, `file:<folder>/<name>` or `saved:<id>`). Without `a` it opens the car's latest driven
 * setup, else its latest setup file, else its latest saved setup; `a` and `b` the same show once and say so.
 */
export const CarSetupsPage: React.FC<CarSetupsPageProps> = ({ carId }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = useRequest(carId, loadCarAndSetups);
  const latest = page.data ? latestSlot(page.data.list) : null;
  const latestParam = latest && setupSlotParam(latest);
  const a = parseSetupSlot(searchParams.get('a')) ?? latest;
  const bParam = parseSetupSlot(searchParams.get('b'));
  const same = bParam !== null && a !== null && setupSlotParam(bParam) === setupSlotParam(a);
  const b = same ? null : bParam;
  const slots = a === null ? null : b === null ? [a] : [a, b];
  const views = useRequest(page.data && slots ? { carId, slots } : null, loadViews);

  // Without `a` the address names the latest setup, so a reload or a shared link opens the same one.
  useEffect(() => {
    if (searchParams.get('a') === null && latestParam !== null) updateSearchParams(searchParams, setSearchParams, { a: latestParam });
  }, [latestParam, searchParams, setSearchParams]);

  const remove = (index: 0 | 1) => updateSearchParams(searchParams, setSearchParams,
    index === 0 ? { a: b === null ? null : setupSlotParam(b), b: null } : { b: null });
  // A delete goes back to the page's default, the deleted setup left out.
  const onDeletedId = (id: number) => {
    const rest = page.data && latestSlot({ ...page.data.list, saved: page.data.list.saved.filter(entry => entry.id !== id) });
    page.reload();
    updateSearchParams(searchParams, setSearchParams, { a: rest ? setupSlotParam(rest) : null, b: null });
  };
  const onDeleted = (setup: SavedSetup) => onDeletedId(setup.id);
  // An undone save: a deleted setup leaves the address as a delete does; a restored one reads again.
  const onUndone = (undo: SavedUndo) => {
    if (undo.kind === 'delete') { onDeletedId(undo.savedId); return; }
    page.reload();
    views.reload();
  };

  if (!page.data) {
    if (page.loading) return <LoadingState size="compact" showQuote={false} title="Loading setups" dataTestId="car-setups-loading" />;
    return (
      <div className="space-y-6">
        <div className="flex items-center"><BackToCar carId={carId} /></div>
        {notFound(page.error)
          ? <PageMessage carId={carId} title="Car not found" text="No car of the game or of your sessions has this address." />
          : <PageMessage carId={carId} title="Unable to load the setups" text={apiErrorMessage(page.error, 'The setups could not be loaded.')} onRetry={page.reload} failed />}
      </div>
    );
  }

  const { car, list, definition } = page.data;
  const buildable = definition !== null;
  const sources = views.data?.map(loaded => findSource(list, loaded)).filter((source): source is SetupSource => source !== undefined);
  const known = sources !== undefined && sources.length === views.data?.length;
  return (
    <div className="space-y-6">
      <div className="flex items-center"><BackToCar carId={carId} model={car.model} /></div>
      <div className="flex items-center gap-3">
        <h2 dir="auto" className="text-xl font-extrabold text-white">{car.model}</h2>
        <CarClassBadge carClass={car.carClass} isElms={car.carClass === 'LMP2_ELMS'} hasOrangeCorner={car.carClass === 'LMP2_ELMS'} ariaHidden />
        <span className="sr-only">{classLabel(car.carClass)}</span>
      </div>
      <SavedNotice carId={carId} onUndone={onUndone} />
      {list.setups.length === 0 && list.files.length === 0 && list.saved.length === 0 ? (
        <PageMessage carId={carId} title="No setup yet" action={<NewSetupButton carId={carId} buildable={buildable} />}
          text="No setup recorded in this car yet: driven setups come from the game's telemetry recordings. Start a new one from the car's defaults." />
      ) : views.data && sources && known ? (
        <SetupSheetCard carId={carId} views={views.data.map(loaded => loaded.view)} sources={sources} same={same} definition={definition}
          editHref={buildable && slots?.length === 1 ? setupEditHref(carId, slots[0]) : null}
          onRemove={remove} onDeleted={onDeleted}
          onSwap={() => { if (a && b) updateSearchParams(searchParams, setSearchParams, { a: setupSlotParam(b), b: setupSlotParam(a) }); }} />
      ) : (views.data || notFound(views.error)) && !page.loading ? (
        <PageMessage carId={carId} title="Setup not found" text="No setup of this car has this address." />
      ) : views.error !== null && !notFound(views.error) ? (
        <PageMessage carId={carId} title="Unable to load the setup" text={apiErrorMessage(views.error, 'The setup could not be loaded.')} onRetry={views.reload} failed />
      ) : (
        <LoadingState size="compact" showQuote={false} title="Loading the setup" dataTestId="car-setup-loading" />
      )}
    </div>
  );
};
