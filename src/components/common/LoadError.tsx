import { TEXT_LINK } from './buttonStyles.js';

export interface LoadErrorProps {
  message: string;
  /** Loads again; the notice has no button without it. */
  onRetry?: () => void;
  /** Holds the button while a retry is on its way. */
  retrying?: boolean;
  /**
   * `failed`: the part has nothing to show (red). `stale`: a refresh failed and the last answer stays on screen (amber).
   */
  tone?: 'failed' | 'stale';
  className?: string;
}

const TONE = {
  failed: 'border-lmu-loss-strong/30 bg-lmu-loss-strong/10 text-lmu-loss-soft',
  stale: 'border-lmu-warn-strong/40 bg-lmu-warn-strong/10 text-lmu-warn-soft',
} as const;

/** The one "could not load" notice (DESIGN.md, Async States): the server's message and "Try again", in the part's own place. */
export const LoadError: React.FC<LoadErrorProps> = ({ message, onRetry, retrying = false, tone = 'failed', className = '' }) => (
  <div role="alert" className={`flex items-center justify-between gap-4 px-4 py-3 rounded-xl border text-xs ${TONE[tone]} ${className}`}>
    <p className="min-w-0 break-words">{message}</p>
    {onRetry && (
      <button type="button" onClick={onRetry} disabled={retrying}
        className={`${TEXT_LINK} shrink-0 font-bold disabled:text-lmu-faint disabled:cursor-not-allowed`}>
        Try again
      </button>
    )}
  </div>
);
