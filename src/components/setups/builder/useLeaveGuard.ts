import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

export interface LeaveGuard {
  /** The in-app address a link click wanted while there were unsaved changes; null when none waits. */
  pending: string | null;
  /** Goes where the link pointed, the changes dropped. */
  leave: () => void;
  /** Stays on the page with the changes. */
  stay: () => void;
}

/** A plain left click on an in-app link of this page, not one that opens a new tab or window. */
function inAppHref(event: MouseEvent): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(anchor instanceof HTMLAnchorElement) || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return null;
  const url = new URL(anchor.href, window.location.href);
  return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : null;
}

/**
 * Asks once before unsaved changes are dropped (`dirty`): a click on any in-app link (the navigation bar, the back
 * link) is held while the page asks in place (`pending`), and reloading or closing the tab gets the browser's own
 * question, the only one a page can raise there. The app's router (`BrowserRouter`) cannot hold the browser's Back
 * button, so that one leaves without asking.
 */
export function useLeaveGuard(dirty: boolean): LeaveGuard {
  const navigate = useNavigate();
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onClick = (event: MouseEvent) => {
      const href = inAppHref(event);
      if (href === null) return;
      event.preventDefault();
      event.stopPropagation();
      setPending(href);
    };
    const onUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    // Capture: the router's link handler must not see the click first.
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty]);

  return {
    pending: dirty ? pending : null,
    leave: () => { const href = pending; setPending(null); if (href !== null) void navigate(href); },
    stay: () => setPending(null),
  };
}
