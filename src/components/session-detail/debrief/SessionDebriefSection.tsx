import { ClipboardList } from 'lucide-react';
import { carModelId } from '../../../../shared/domain/vehicleMapping.js';
import type { DetailedSession, DriverData } from '../../../../shared/types/index.js';
import { fetchSessionRadio, fetchSessionSetups, fetchSessionStrategy } from '../../../api/sessionStrategyApi.js';
import { useRequest } from '../../../api/useRequest.js';
import { SessionStrategyCard } from './SessionStrategyCard.js';
import { SessionRadioCard } from './SessionRadioCard.js';
import { SessionSetupBlock } from './SessionSetupBlock.js';
import { DrivingHabitsCard } from './DrivingHabitsCard.js';
import { DebriefMistakes } from './DebriefMistakes.js';
import { useDrivingHabits } from './useDrivingHabits.js';
import { ViewSetupButton } from '../setup/SessionSetupDialog.js';
import { sessionRaceReplayPath } from '../sessionDetailHelpers.js';
import { SectionCard } from '../../common/layout/SectionCard.js';

function PlayerDebrief({ session, driver }: { session: DetailedSession; driver: DriverData }) {
  const race = session.sessionType === 'Race';
  const hasReplay = Boolean(session.matchingReplayFile);
  const { state, retry, unpin } = useDrivingHabits(session, driver.name, hasReplay);
  // A race's strategy needs its telemetry recording: without one (online races) the side pane leaves it out.
  const strategy = useRequest(race ? session.id : null, fetchSessionStrategy);
  const hasStrategy = strategy.data !== null || strategy.error !== null;
  // The setup comes from the native telemetry too: "View setup" shows once it is read, never while loading or after an error.
  const setups = useRequest(session.duckdbFilename ? session.id : null, fetchSessionSetups);
  const carId = carModelId(driver.carClass, driver.carType);
  const setupButton = setups.data?.setup ? <ViewSetupButton setups={setups.data} carId={carId} /> : null;
  // The radio log exists only for sessions recorded live.
  const radio = useRequest(session.liveCaptures?.length ? session.id : null, fetchSessionRadio);
  const hasRadio = (radio.data?.length ?? 0) > 0 || radio.error !== null;
  const oneOffs = state.status === 'ready' ? state.habits.oneOffs : [];
  // Without a Race strategy block (qualifying, practice, a race with no strategy) the setup has a block of its own;
  // a race waits for its strategy first, so the button never moves from one block to the other.
  const hasSetupBlock = !hasStrategy && !strategy.loading && setupButton !== null;
  const hasFirst = hasStrategy || hasSetupBlock;
  const hasSidePane = hasFirst || hasRadio || oneOffs.length > 0;

  return (
    <SectionCard
      icon={ClipboardList}
      title="Session Debrief"
      headingId="session-debrief-title"
      headingLevel="h2"
      data-testid="session-debrief-section"
    >
      {/* Full bleed under the heading: the side pane's tint reaches the card's edges. */}
      <div className={`-mx-6 -mt-4 -mb-6 ${hasSidePane ? 'grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}`}>
        <DrivingHabitsCard state={state} retry={retry} onUnpin={unpin} />
        {hasSidePane && (
          <aside aria-label="Race and lap details" className="min-w-0 rounded-b-2xl border-t border-lmu-border bg-lmu-bg/45 px-6 pt-4 pb-5 lg:rounded-bl-none lg:border-t-0 lg:border-l">
            {hasStrategy && <SessionStrategyCard state={strategy} setup={setupButton} />}
            {hasSetupBlock && setups.data && <SessionSetupBlock setups={setups.data} carId={carId} />}
            {hasRadio && (
              <div className={hasFirst ? 'mt-4 border-t border-lmu-border/60 pt-4' : undefined}>
                <SessionRadioCard state={radio} replayPath={hasReplay
                  ? timeSec => sessionRaceReplayPath(new URLSearchParams(), session, driver, driver.bestLapNumber || 1, timeSec)
                  : undefined} />
              </div>
            )}
            {oneOffs.length > 0 && <div className={hasFirst || hasRadio ? 'mt-4 border-t border-lmu-border/60 pt-4' : undefined}><DebriefMistakes mistakes={oneOffs} /></div>}
          </aside>
        )}
      </div>
    </SectionCard>
  );
}

export function SessionDebriefSection({ session, selectedDriver }: { session: DetailedSession; selectedDriver: DriverData }) {
  if (selectedDriver.driverOrdinal !== session.playerDriver?.driverOrdinal) return null;
  if (!session.matchingReplayFile && session.sessionType !== 'Race') return null;
  return <PlayerDebrief key={session.id} session={session} driver={selectedDriver} />;
}
