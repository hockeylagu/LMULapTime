import { createPortal } from 'react-dom';
import { useModalFocus } from './useModalFocus.js';

/** A dialog panel drawn by hand (one not built on `SectionCard`): the card fill, hairline and 16px radius. */
export const MODAL_PANEL = 'bg-lmu-card border border-lmu-border rounded-2xl shadow-2xl';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** The dialog's name, when no heading names it. */
  label?: string;
  /** The id of the heading that names the dialog. */
  labelledBy?: string;
  /** `top` for a dialog whose height changes as it is used (a picker), so its heading stays put. */
  align?: 'center' | 'top';
  /** The panel's size and layout; its look is the caller's (`MODAL_PANEL` or a `SectionCard`). */
  className?: string;
  children: React.ReactNode;
  'data-testid'?: string;
}

/**
 * Every dialog (DESIGN.md, Dialogs): portaled to the body over a blurred 75% black scrim, above the page and the replay, under
 * dropdown lists. Focus is trapped and returns to the trigger; Escape, a click on the scrim and the close control
 * close it. Escape stops here, so a page's own shortcuts never see it.
 */
export function Modal({ open, onClose, label, labelledBy, align = 'center', className = '', children, 'data-testid': testId }: ModalProps) {
  const dialogRef = useModalFocus(open, onClose);
  if (!open) return null;
  return createPortal(
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} aria-labelledby={labelledBy} data-testid={testId}
      className={`fixed inset-0 z-[1100] flex justify-center p-4 bg-lmu-scrim/75 backdrop-blur-sm animate-fade-in ${align === 'top' ? 'items-start' : 'items-center'}`}
      onClick={onClose}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}>
      <div className={`w-full ${className}`} onClick={event => event.stopPropagation()}>{children}</div>
    </div>,
    document.body,
  );
}
