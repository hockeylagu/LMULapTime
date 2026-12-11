import { useMemo, useSyncExternalStore } from 'react';
import { Radio } from 'lucide-react';
import { radioCallWasSent } from '../../../../../shared/domain/live/radio/radioOutcome.js';
import { apiErrorMessage } from '../../../../api/apiClient.js';
import { fetchSessionRadio } from '../../../../api/sessionStrategyApi.js';
import { useRequest } from '../../../../api/useRequest.js';
import { FOCUS_RING } from '../../../common/buttonStyles.js';
import type { RaceClock } from '../raceClock.js';

const CAPTION_SECONDS = 4;
const POSITION = 'absolute inset-x-0 bottom-4 z-20 flex justify-center px-6';
const CARD = 'rounded-xl border border-lmu-border bg-lmu-strip/95';

export function RaceRadioCaption({ sessionId, clock }: { sessionId: string; clock: RaceClock }) {
  const { data, error, reload } = useRequest(sessionId, fetchSessionRadio);
  const calls = useMemo(() => (data ?? []).flatMap(call => {
    const timeSec = call.replayTimeSec;
    return timeSec != null && timeSec >= clock.startSec && timeSec <= clock.endSec && radioCallWasSent(call.outcome)
      ? [{ id: call.id, timeSec, text: call.text }]
      : [];
  }).sort((a, b) => a.timeSec - b.timeSec || a.id - b.id), [data, clock]);
  const active = useSyncExternalStore(clock.subscribe, () => {
    const timeSec = clock.getState().timeSec;
    return calls.findLast(call => call.timeSec <= timeSec && timeSec < call.timeSec + CAPTION_SECONDS) ?? null;
  });

  if (error !== null) {
    return (
      <div className={`${POSITION} pointer-events-none`}>
        <div role="alert" className={`pointer-events-auto flex items-center gap-3 px-3 py-2 text-xs ${CARD}`}>
          <span>{apiErrorMessage(error, 'Could not load radio calls.')}</span>
          <button type="button" className={`underline underline-offset-2 ${FOCUS_RING}`} onClick={reload}>Retry radio</button>
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-label="Race radio" className={`${POSITION} pointer-events-none`}>
      {active && (
        <div className={`flex max-w-xl items-start gap-2.5 px-4 py-2 text-sm leading-snug text-lmu-text ${CARD}`}>
          <Radio aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-lmu-info" />
          <p>{active.text}</p>
        </div>
      )}
    </div>
  );
}
