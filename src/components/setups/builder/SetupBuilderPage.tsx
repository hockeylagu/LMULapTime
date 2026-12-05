import React from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import type { CarDetail } from '../../../../shared/types/cars/carDetail.js';
import type { CarSetups, SavedSetupSource } from '../../../../shared/types/cars/carSetup.js';
import type { CarSetupDefinition } from '../../../../shared/types/cars/setupDefinition.js';
import { ApiError, apiErrorMessage, fetchJson } from '../../../api/apiClient.js';
import { fetchSetupDefinition } from '../../../api/savedSetupApi.js';
import { useRequest } from '../../../api/useRequest.js';
import { CarClassBadge } from '../../common/CarClassBadge.js';
import { FOCUS_RING, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../common/buttonStyles.js';
import { LoadingState } from '../../common/LoadingState.js';
import { MessageCard } from '../../common/layout/MessageCard.js';
import { classLabel } from '../../cars/CarClassSection.js';
import { NO_DEFINITION_REASON } from '../NewSetupButton.js';
import { carSetupsHref, parseSetupSlot, type SetupSlot } from '../setupText.js';
import { findSource, loadView, saveSourceOf } from '../setupSlotViews.js';
import { circuitChoices, circuitLayout, entryIdentity, newSetupCircuit, type BuilderEntry, type SetupIdentity } from './builderEntry.js';
import { SetupBuilderCard } from './SetupBuilderCard.js';

export interface SetupBuilderPageProps {
  /** `carModelId` of the car. */
  carId: string;
  /** `/car/:carId/setups/new`: a new setup from the car's defaults; else `/car/:carId/setups/edit?setup=<slot>`. */
  newSetup: boolean;
}

interface BuilderData {
  car: CarDetail['car'];
  list: CarSetups;
  /** What the builder opens on; null for a setup of the address the car does not have. */
  entry: BuilderEntry | null;
  /** The identity it opens with; its circuit is the track the definition is read on. */
  identity: SetupIdentity;
  definition: CarSetupDefinition | null;
}

const notFound = (error: unknown) => error instanceof ApiError && error.status === 404;
const DEFAULTS: SavedSetupSource = { defaults: true };

/**
 * The car, its setups (names, circuits), the setup opened (`slot`: one of the driver's setups, a driven setup or a
 * game file; none for a new setup) and the car's definition (null when the package has none for it) on the track the
 * builder opens on (the tyre compound lists and other levels the track picks there).
 */
async function loadBuilder({ carId, slot }: { carId: string; slot: SetupSlot | null }, signal: AbortSignal): Promise<BuilderData> {
  const id = encodeURIComponent(carId);
  const [detail, list, loaded] = await Promise.all([
    fetchJson<CarDetail>(`/api/cars/${id}`, { signal }),
    fetchJson<CarSetups>(`/api/cars/${id}/setups`, { signal }),
    slot === null ? null : loadView(carId, slot, signal),
  ]);
  const source = loaded && (findSource(list, loaded) ?? null);
  const entry = loaded === null ? { source: null, view: null, from: DEFAULTS } : source && { source, view: loaded.view, from: saveSourceOf(loaded) };
  const identity = entryIdentity(entry?.source ?? null, newSetupCircuit(circuitChoices(list.setups), list.latestCircuit));
  const layout = circuitLayout(identity.circuit);
  const definition = await fetchSetupDefinition(carId, signal, layout).catch((error: unknown) => { if (notFound(error)) return null; throw error; });
  return { car: detail.car, list, entry, identity, definition };
}

const BackLink: React.FC<{ href: string; text: string }> = ({ href, text }) => (
  <Link to={href} className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-lmu-card border border-lmu-border text-xs font-semibold text-lmu-muted hover:text-white hover:border-lmu-accent transition-colors ${FOCUS_RING}`}>
    <ArrowLeft className="w-4 h-4" aria-hidden="true" />{text}
  </Link>
);

const PageMessage: React.FC<{ href: string; title: string; text: string; onRetry?: () => void; failed?: boolean }> = ({ href, title, text, onRetry, failed }) => (
  <MessageCard role={failed ? 'alert' : 'status'}>
    <p className="text-lg font-bold text-white mb-3">{title}</p>
    <p className="mb-4 break-words">{text}</p>
    <span className="inline-flex gap-3">
      {onRetry && <button type="button" onClick={onRetry} className={SECONDARY_BUTTON}>Try again</button>}
      <Link to={href} className={PRIMARY_BUTTON}>Return to the setups</Link>
    </span>
  </MessageCard>
);

/**
 * The setup builder's page: a new setup from the car's defaults (`/car/:carId/setups/new`), or one of the car's setups
 * (`/car/:carId/setups/edit?setup=<slot>`): one of the driver's setups to change, or a driven setup or game file to
 * start a new one from (never changed). Loading, error, unknown setup and a car without a definition each say so
 * with a way back.
 */
export const SetupBuilderPage: React.FC<SetupBuilderPageProps> = ({ carId, newSetup }) => {
  const [searchParams] = useSearchParams();
  const slot = newSetup ? null : parseSetupSlot(searchParams.get('setup'));
  const data = useRequest(newSetup || slot !== null ? { carId, slot } : null, loadBuilder);
  // A new setup was started from the car page's Setups card: back goes there, not to another setup's sheet.
  const back = newSetup ? `/car/${encodeURIComponent(carId)}` : carSetupsHref(carId, slot ?? undefined);
  const model = data.data?.car.model;
  const backLink = <div className="flex items-center"><BackLink href={back} text={newSetup ? (model ? `Back to ${model}` : 'Back to the car') : 'Back to the setup'} /></div>;

  if (!newSetup && slot === null) {
    return <div className="space-y-6">{backLink}<PageMessage href={back} title="No setup to edit" text="Open a setup and choose Edit, or start a new setup." /></div>;
  }
  if (!data.data) {
    if (data.loading) return <LoadingState size="compact" showQuote={false} title="Loading the setup builder" dataTestId="setup-builder-loading" />;
    return (
      <div className="space-y-6">
        {backLink}
        {notFound(data.error)
          ? <PageMessage href={back} title="Setup not found" text="No car or setup of this car has this address." />
          : <PageMessage href={back} title="Unable to load the setup builder" text={apiErrorMessage(data.error, 'The setup builder could not be loaded.')} onRetry={data.reload} failed />}
      </div>
    );
  }
  const { car, list, entry, identity, definition } = data.data;
  return (
    <div className="space-y-6">
      {backLink}
      <div className="flex items-center gap-3">
        <h2 dir="auto" className="text-xl font-extrabold text-white">{car.model}</h2>
        <CarClassBadge carClass={car.carClass} isElms={car.carClass === 'LMP2_ELMS'} hasOrangeCorner={car.carClass === 'LMP2_ELMS'} ariaHidden />
        <span className="sr-only">{classLabel(car.carClass)}</span>
      </div>
      {!definition ? (
        <PageMessage href={back} title="No setup definition for this car" text={`${NO_DEFINITION_REASON} Its setups still open and compare as they are.`} />
      ) : !entry ? (
        <PageMessage href={back} title="Setup not found" text="None of this car's setups has this address." />
      ) : (
        <SetupBuilderCard carId={carId} uses={list.setups} definition={definition} entry={entry} identity={identity} />
      )}
    </div>
  );
};
