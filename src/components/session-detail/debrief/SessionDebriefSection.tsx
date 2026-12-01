import { ClipboardList } from 'lucide-react';
import type { DetailedSession, DriverData } from '../../../../shared/types/index.js';
import { fetchSessionRadio, fetchSessionStrategy } from '../../../api/sessionStrategyApi.js';
import { useRequest } from '../../../api/useRequest.js';
import { SessionStrategyCard } from './SessionStrategyCard.js';
import { SessionRadioCard } from './SessionRadioCard.js';
import { OneOffMistake, DrivingHabitsCard } from './DrivingHabitsCard.js';
import { useDrivingHabits } from './useDrivingHabits.js';
import { SectionCard } from '../../common/layout/SectionCard.js';

function PlayerDebrief({ session, driverName }: { session: DetailedSession; driverName: string }) {
  const race = session.sessionType === 'Race';
  const hasReplay = Boolean(session.matchingReplayFile);
  const { state, retry, unpin } = useDrivingHabits(session, driverName, hasReplay);
  // A race's strategy needs its telemetry recording: without one (online races) the side pane leaves it out.
  const strategy = useRequest(race ? session.id : null, fetchSessionStrategy);
  const hasStrategy = strategy.data !== null || strategy.error !== null;
  // The radio log exists only for sessions recorded live.
  const radio = useRequest(session.liveCaptures?.length ? session.id : null, fetchSessionRadio);
  const hasRadio = (radio.data?.length ?? 0) > 0 || radio.error !== null;
  const mistake = state.status === 'ready' ? state.habits.mistake : null;
  const hasSidePane = hasStrategy || hasRadio || mistake !== null;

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
            {hasStrategy && <SessionStrategyCard state={strategy} />}
            {hasRadio && <div className={hasStrategy ? 'mt-4 border-t border-lmu-border/60 pt-4' : undefined}><SessionRadioCard state={radio} /></div>}
            {mistake && <div className={hasStrategy || hasRadio ? 'mt-4 border-t border-lmu-border/60 pt-4' : undefined}><OneOffMistake mistake={mistake} /></div>}
          </aside>
        )}
      </div>
    </SectionCard>
  );
}

export function SessionDebriefSection({ session, selectedDriver }: { session: DetailedSession; selectedDriver: DriverData }) {
  if (selectedDriver.driverOrdinal !== session.playerDriver?.driverOrdinal) return null;
  if (!session.matchingReplayFile && session.sessionType !== 'Race') return null;
  return <PlayerDebrief key={session.id} session={session} driverName={selectedDriver.name} />;
}
