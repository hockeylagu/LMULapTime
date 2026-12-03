import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { CheckCircle2, LoaderCircle, Undo2, X } from 'lucide-react';
import type { SavedSetupBody } from '../../../shared/types/cars/carSetup.js';
import { apiErrorMessage } from '../../api/apiClient.js';
import { deleteSavedSetup, replaceSavedSetup } from '../../api/savedSetupApi.js';
import { FOCUS_RING, SECONDARY_BUTTON } from '../common/buttonStyles.js';

/** How a save is taken back: a new saved setup is deleted; an overwritten one gets its earlier identity and values again. */
export type SavedUndo = { kind: 'delete'; savedId: number } | { kind: 'restore'; savedId: number; body: SavedSetupBody };

/** What the setup builder hands the setups page after a save (the history entry's state). */
export interface SavedNoticeState { savedNotice: { name: string; overwrote: boolean; undo: SavedUndo } }

const noticeOf = (state: unknown): SavedNoticeState['savedNotice'] | null =>
  (typeof state === 'object' && state !== null && 'savedNotice' in state ? (state as SavedNoticeState).savedNotice : null);

export interface SavedNoticeProps {
  carId: string;
  /** After an undo: the page reads the car's setups again (a deleted setup also leaves the address). */
  onUndone: (undo: SavedUndo) => void;
}

/**
 * The setup builder's save, confirmed on the setups page it lands on: "Saved" or "Changes saved" with the setup's name,
 * and "Undo", which deletes a new setup or writes an overwritten one back as it was. Dismissed, undone or left, it is
 * gone: the history entry's state is cleared, so Back and a reload never show it again.
 */
export const SavedNotice: React.FC<SavedNoticeProps> = ({ carId, onUndone }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const notice = noticeOf(location.state);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (!notice) return null;
  const dismiss = () => { void navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null }); };
  const { undo } = notice;
  const onUndo = () => {
    setBusy(true);
    setFailure(null);
    const request = undo.kind === 'delete' ? deleteSavedSetup(carId, undo.savedId) : replaceSavedSetup(carId, undo.savedId, undo.body).then(() => undefined);
    request.then(() => { setBusy(false); dismiss(); onUndone(undo); }, (error: unknown) => {
      setBusy(false);
      setFailure(apiErrorMessage(error, 'The save could not be undone.'));
    });
  };
  return (
    <div role="status" data-testid="saved-notice"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-lmu-gain/40 bg-lmu-card px-4 py-2.5 text-xs">
      <CheckCircle2 className="size-4 shrink-0 text-lmu-gain" aria-hidden="true" />
      <span className="min-w-0 truncate text-lmu-text-soft">
        {notice.overwrote ? 'Changes saved to ' : 'Saved as '}<span className="font-semibold text-lmu-text">{notice.name}</span>
      </span>
      {failure && <span role="alert" className="font-semibold text-lmu-loss">{failure}</span>}
      <span className="ml-auto flex items-center gap-2">
        <button type="button" onClick={onUndo} disabled={busy} className={SECONDARY_BUTTON} data-testid="saved-notice-undo"
          title={undo.kind === 'delete' ? 'Delete the setup just saved' : 'Put the setup back as it was before this save'}>
          {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <Undo2 className="size-3.5" aria-hidden="true" />}Undo
        </button>
        <button type="button" onClick={dismiss} aria-label="Dismiss" className={`rounded-md p-1 text-lmu-muted hover:text-white ${FOCUS_RING}`}>
          <X className="size-4" aria-hidden="true" />
        </button>
      </span>
    </div>
  );
};
