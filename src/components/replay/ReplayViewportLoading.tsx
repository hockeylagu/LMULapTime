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
  scope?: 'viewport' | 'scene';
  children?: ReactNode;
}

/** Keep page loaders fixed across route changes. A split-view scene owns its own loading bounds. */
export function ReplayViewportLoading({ title, subtitle, dataTestId, backdrop = false, scope = 'viewport', children }: Props) {
  const scene = scope === 'scene';
  const overlay = (
    <div role="status" className={`pointer-events-none inset-0 ${scene ? 'absolute z-10' : 'fixed z-[1001]'} ${backdrop ? 'bg-lmu-deep' : ''}`}>
      <LoadingState card={false} title={title} subtitle={subtitle} quote={quote} dataTestId={dataTestId}
        className={scene ? 'h-full min-h-0! py-0!' : 'absolute inset-x-0 top-1/2 min-h-0! -translate-y-6 justify-start! py-0!'}>
        <div className="flex h-9 items-end justify-center">{children}</div>
      </LoadingState>
    </div>
  );
  return scene ? overlay : createPortal(overlay, document.body);
}
