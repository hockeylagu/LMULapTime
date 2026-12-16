import React, { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { settingExplanation, type SettingDirection, type SettingExplanation } from '../../../shared/domain/setups/settingExplanations.js';
import { setupSettingInfo } from '../../../shared/domain/setups/setupKeys.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { DROPDOWN_CONTENT_INSET, DROPDOWN_PANEL } from '../common/dropdown/dropdownStyles.js';
import { useAnchoredPanel, useOutsidePress } from '../common/dropdown/useAnchoredPanel.js';

/** A hover waits this long before the panel opens, so moving the pointer across the rows opens nothing. */
export const EXPLANATION_DELAY_MS = 400;
/** Leaving the name closes the panel after this long, so the pointer can move onto it. */
const CLOSE_DELAY_MS = 120;

export interface SettingNameProps {
  /** The setting's id (a per-wheel setting without its wheel). */
  id: string;
  /** The name as the row shows it (the car's caption where it has one). */
  name: string;
  /** The row's own note (not adjustable, locked, not in the garage): the panel's last line, else the name's hover. */
  note?: string;
}

const Direction: React.FC<{ direction: SettingDirection }> = ({ direction }) => (
  <p><span className="font-semibold text-lmu-text">{direction.label}:</span> <span className="text-lmu-text-soft">{direction.text}</span></p>
);

const Panel: React.FC<{ name: string; explanation: SettingExplanation; note?: string }> = ({ name, explanation, note }) => (
  <>
    <p className="font-semibold text-lmu-text">{name}</p>
    <p className="text-lmu-text-soft">{explanation.what}</p>
    {explanation.more && <Direction direction={explanation.more} />}
    {explanation.less && <Direction direction={explanation.less} />}
    {explanation.worksWith && (
      <p className="text-lmu-muted">Works with: {explanation.worksWith.map(id => setupSettingInfo(id).name).join(', ')}</p>
    )}
    {note && <p className="border-t border-lmu-border/60 pt-1.5 text-lmu-muted">{note}</p>}
  </>
);

/**
 * The explained name: a short hover, keyboard focus or a click opens the panel under it (a click keeps it open until
 * a second click, a press outside or Escape). No icon and nothing moves: the cursor is the only hint.
 */
const ExplainedName: React.FC<SettingNameProps & { explanation: SettingExplanation }> = ({ name, note, explanation }) => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const nameRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const panelId = useId();
  const host = useAnchoredPanel(open, nameRef, panelRef);

  const wait = (ms: number, then: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(then, ms);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
    setPinned(false);
  };
  const leave = () => {
    if (pinned) window.clearTimeout(timer.current);
    else wait(CLOSE_DELAY_MS, close);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useOutsidePress(open, [nameRef, panelRef], close);

  // Escape closes the panel first, wherever focus is (a dialog around the sheet keeps its own Escape for the next press).
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    close();
  });
  useEffect(() => {
    if (!open) return;
    const listener = (event: KeyboardEvent) => onEscape(event);
    document.addEventListener('keydown', listener, true);
    return () => document.removeEventListener('keydown', listener, true);
  }, [open]);

  return (
    <>
      <span ref={nameRef} tabIndex={0} aria-describedby={open ? panelId : undefined} data-testid="setting-name"
        className={`cursor-help rounded-sm ${FOCUS_RING}`}
        onMouseEnter={() => wait(EXPLANATION_DELAY_MS, () => setOpen(true))} onMouseLeave={leave}
        onFocus={() => setOpen(true)} onBlur={() => { if (!pinned) close(); }}
        onClick={() => { if (pinned) close(); else { setPinned(true); setOpen(true); } }}>
        {name}
      </span>
      {open && host && createPortal(
        <div ref={panelRef} id={panelId} role="tooltip" data-testid="setting-explanation"
          className={`fixed left-0 top-0 z-[1200] w-72 space-y-1.5 overflow-y-auto whitespace-normal text-left text-xs font-normal normal-case tracking-normal ${DROPDOWN_PANEL} ${DROPDOWN_CONTENT_INSET}`}
          onMouseEnter={() => window.clearTimeout(timer.current)} onMouseLeave={leave}>
          <Panel name={name} explanation={explanation} note={note} />
        </div>, host)}
    </>
  );
};

/**
 * A setting's name in the setup sheet, a comparison or the builder, with its explanation (`settingExplanation`) one
 * hover, focus or click away; the row's own note is the panel's last line. A setting without an explanation keeps
 * its plain name, the note as its hover.
 */
export const SettingName: React.FC<SettingNameProps> = props => {
  const explanation = settingExplanation(props.id);
  return explanation ? <ExplainedName {...props} explanation={explanation} /> : <span title={props.note}>{props.name}</span>;
};
