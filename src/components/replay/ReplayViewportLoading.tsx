import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LoadingState } from '../common/LoadingState.js';
import { getRandomLoadingQuote } from '../common/loadingQuotes.js';

const quote = getRandomLoadingQuote();

interface Props {
  title: string;
  subtitle?: string;
  dataTestId?: string;
  backdrop?: boolean;
  children?: ReactNode;
}

/** The route, map and scene can have different bounds. Keep the spinner at the viewport midpoint through each handoff. */
export function ReplayViewportLoading({ title, subtitle, dataTestId, backdrop = false, children }: Props) {
  return createPortal(
    <div role="status" className={`pointer-events-none fixed inset-0 z-[1001] ${backdrop ? 'bg-lmu-deep' : ''}`}>
      <LoadingState card={false} title={title} subtitle={subtitle} quote={quote} dataTestId={dataTestId}
        className="absolute inset-x-0 top-1/2 min-h-0! -translate-y-6 justify-start! py-0!">
        <div className="flex h-9 items-end justify-center">{children}</div>
      </LoadingState>
    </div>,
    document.body,
  );
}
