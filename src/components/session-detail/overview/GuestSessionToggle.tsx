import React from 'react';
import { UserRound } from 'lucide-react';
import { putJson, apiErrorMessage } from '../../../api/apiClient.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';

const BUTTON =
  'inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:cursor-wait';
const OFF = 'border-lmu-border bg-lmu-card text-lmu-text-soft hover:text-lmu-text hover:border-lmu-rule';
const ON = 'border-lmu-warn-strong/40 bg-lmu-warn-strong/10 text-lmu-warn hover:border-lmu-warn-strong/80';

export interface GuestSessionToggleProps {
  sessionId: string;
  guest: boolean;
}

/** Marks the session as driven by a guest, so it counts in none of the driver's history; a second click gives it back. Keyed by session. */
export const GuestSessionToggle: React.FC<GuestSessionToggleProps> = ({ sessionId, guest: initial }) => {
  const [guest, setGuest] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const toggle = async () => {
    setSaving(true);
    setError(null);
    try {
      const result = await putJson<{ guest: boolean }>(`/api/sessions/${encodeURIComponent(sessionId)}/guest`, { guest: !guest });
      setGuest(result.guest);
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'Could not change the guest mark.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-pressed={guest}
        disabled={saving}
        onClick={() => void toggle()}
        className={`${BUTTON} ${guest ? ON : OFF} ${FOCUS_RING}`}
        title={guest
          ? 'A guest drove this session: it does not count in your stats. Click to count it again.'
          : 'Mark as driven by a guest: the session stops counting in your stats.'}
      >
        <UserRound className={`w-3.5 h-3.5 shrink-0 ${guest ? '' : 'text-lmu-muted'}`} aria-hidden="true" />
        Guest
      </button>
      {error && <span role="alert" className="text-xs text-lmu-loss">{error}</span>}
    </>
  );
};
