import type { LiveRadioOutcome } from '../../../types/live.js';

/** The live page received the call and may have spoken it. */
export const radioCallWasSent = (outcome: LiveRadioOutcome): boolean =>
  outcome === 'spoken' || outcome === 'sent' || outcome === 'interrupted';
