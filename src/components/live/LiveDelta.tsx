import { UNKNOWN } from './liveFormat.js';
import { formatSigned, signedTone, type SignedTone } from '../../utils/format/signedFormat.js';

const TONE_CLASS: Record<SignedTone, string> = {
  gain: 'text-lmu-gain',
  loss: 'text-lmu-loss',
  even: 'text-lmu-text',
};

interface LiveDeltaProps {
  seconds: number | null;
  /** Show the `s` unit after the value. */
  unit?: boolean;
}

/** A signed time delta in mono: green gain, red loss, the unknown mark (never 0) without a value. */
export function LiveDelta({ seconds, unit = true }: LiveDeltaProps) {
  if (seconds === null) return <span data-delta="unknown" className="text-lmu-muted">{UNKNOWN}</span>;
  const tone = signedTone(seconds, 3);
  return (
    <span data-delta={tone} className={TONE_CLASS[tone]}>
      {formatSigned(seconds, 3)}
      {unit && <span className="ml-[0.2em] text-[0.5em] font-normal text-lmu-text-soft">s</span>}
    </span>
  );
}
