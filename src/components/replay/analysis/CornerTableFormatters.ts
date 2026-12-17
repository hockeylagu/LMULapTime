import { formatSigned } from '../../../utils/format/signedFormat.js';

export function timeDeltaClass(delta: number): string {
  if (Math.abs(delta) < 0.02) return 'text-lmu-muted';
  return delta < 0 ? 'text-lmu-gain font-bold' : 'text-lmu-loss font-medium';
}

export function formatTimeDelta(delta: number): string {
  return Math.abs(delta) < 0.02 ? '±0.000s' : formatSigned(delta, 3, 's');
}
