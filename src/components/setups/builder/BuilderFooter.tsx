import React from 'react';
import { BookmarkPlus, LoaderCircle, RotateCcw, Save, Undo2 } from 'lucide-react';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../common/buttonStyles.js';
import { InlineConfirm } from '../../settings/controls/InlineConfirm.js';
import { plural, pluralize } from '../../../utils/format/countFormat.js';

export interface BuilderFooterProps {
  /** Settings changed against the start, per-run ones left out. */
  changedSettings: number;
  /** Per-run values changed (counted apart: they are never a setup change). */
  changedPerRun: number;
  /** A value differs from the start or "Symmetric" switched: what "Reset" takes back. */
  valuesChanged: boolean;
  /** Something to save: a value, the identity (name, track, tags, note) or the rule changed. */
  dirty: boolean;
  /** The heading's name is empty: nothing saves without one. */
  missingName: boolean;
  /** Why saving is refused (a value out of its range); null when it is not. */
  invalid: string | null;
  /** The name of the saved setup "Save" overwrites; null when "Save" creates one (a new setup, one based on a driven setup or a file). */
  overwrites: string | null;
  busy: boolean;
  /** The server's refusal of the last save, in its words. */
  failure: string | null;
  /** An in-app link waits on the unsaved changes (`useLeaveGuard`). */
  leaving: boolean;
  onReset: () => void;
  /** Takes "Reset" back; null when there is none to take back (nothing reset, or a change since). */
  onUndoReset: (() => void) | null;
  onSave: () => void;
  onSaveAsNew: () => void;
  onLeave: () => void;
  onStay: () => void;
}

const countText = (settings: number, perRun: number): string => {
  const setup = settings === 0 ? 'No setting changed' : `${pluralize(settings, 'setting')} changed`;
  return perRun === 0 ? setup : `${setup} · ${perRun} per-run ${plural(perRun, 'value')}`;
};

/**
 * The builder's footer, held at the bottom of the window: what changed against the start, "Reset" (then "Undo reset"
 * until the next change), and the one way out: "Save changes" overwrites the saved setup edited (with "Save as new"
 * beside it), "Save" creates one of the driver's setups; the setups page then offers to undo the save. A disabled save says why on hover; the server's refusal shows beside the buttons. An in-app link clicked
 * with unsaved changes asks here, once.
 */
export const BuilderFooter: React.FC<BuilderFooterProps> = props => {
  const { changedSettings, changedPerRun, valuesChanged, dirty, missingName, invalid, overwrites, busy, failure, leaving } = props;
  const named = missingName ? 'Name the setup first' : null;
  const saveBlocked = named ?? (overwrites !== null && !dirty ? 'Nothing changed yet' : invalid);
  const asNewBlocked = named ?? invalid;
  const spinner = <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />;
  return (
    <div role="region" aria-label="Changes" data-testid="builder-footer"
      className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-lmu-rule bg-lmu-card px-4 py-3 shadow-xl">
      <span role="status" className="font-mono text-xs tabular-nums text-lmu-text-soft" data-testid="builder-change-count">{countText(changedSettings, changedPerRun)}</span>
      <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {failure && !leaving && <span role="alert" className="text-xs font-semibold text-lmu-loss" data-testid="builder-save-failure">{failure}</span>}
        {leaving ? (
          <InlineConfirm label="Leave the setup builder" message="Leave without saving? The changes are dropped."
            confirmLabel="Leave" onConfirm={props.onLeave} onCancel={props.onStay} />
        ) : (
          <>
            {named && <span className="text-[11px] text-lmu-muted" data-testid="builder-save-reason">{named}</span>}
            {props.onUndoReset ? (
              <button type="button" onClick={props.onUndoReset} disabled={busy} className={SECONDARY_BUTTON} data-testid="builder-undo-reset" title="Every value back to before the reset">
                <Undo2 className="size-3.5" aria-hidden="true" />Undo reset
              </button>
            ) : (
              <button type="button" onClick={props.onReset} disabled={!valuesChanged || busy} className={SECONDARY_BUTTON} title="Every value back to the starting setup's">
                <RotateCcw className="size-3.5" aria-hidden="true" />Reset
              </button>
            )}
            {overwrites !== null && (
              <button type="button" onClick={props.onSaveAsNew} disabled={asNewBlocked !== null || busy} data-testid="builder-save-new"
                title={asNewBlocked ?? `Keep this as another of your setups (a name not taken on its track); "${overwrites}" stays as it was`} className={SECONDARY_BUTTON}>
                <BookmarkPlus className="size-3.5" aria-hidden="true" />Save as new
              </button>
            )}
            <button type="button" onClick={props.onSave} disabled={saveBlocked !== null || busy} data-busy={busy || undefined} data-testid="builder-save"
              title={saveBlocked ?? (overwrites === null ? 'Keep this setup in your setups' : `Save the changes to "${overwrites}"`)} className={PRIMARY_BUTTON}>
              {busy ? spinner : <Save className="size-3.5" aria-hidden="true" />}
              {busy ? 'Saving' : overwrites === null ? 'Save' : 'Save changes'}
            </button>
          </>
        )}
      </span>
    </div>
  );
};
