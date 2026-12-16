import { formatSigned } from '../../../utils/format/signedFormat.js';

export function speedDeltaClass(delta: number): string {
  if (Math.abs(delta) < 1) return 'text-lmu-muted';
  return delta > 0 ? 'text-lmu-gain font-bold' : 'text-lmu-loss font-medium';
}

export function timeDeltaClass(delta: number): string {
  if (Math.abs(delta) < 0.02) return 'text-lmu-muted';
  return delta < 0 ? 'text-lmu-gain font-bold' : 'text-lmu-loss font-medium';
}

export function formatSpeedDelta(delta: number): string {
  return Math.abs(delta) < 1 ? '±0' : formatSigned(delta, 0);
}

export function formatTimeDelta(delta: number): string {
  return Math.abs(delta) < 0.02 ? '±0.000s' : formatSigned(delta, 3, 's');
}

export function formatBrakingDelta(delta: number | null): string {
  if (delta === null) return '--';
  return Math.abs(delta) < 1 ? '±0m' : formatSigned(delta, 0, 'm');
}

export function brakingDeltaClass(delta: number | null): string {
  if (delta === null || Math.abs(delta) < 1) return 'text-lmu-muted';
  return delta > 0 ? 'text-lmu-gain font-bold' : 'text-lmu-loss font-medium';
}

export function throttleDeltaClass(delta: number | null): string {
  if (delta === null || Math.abs(delta) < 1) return 'text-lmu-muted';
  return delta < 0 ? 'text-lmu-gain font-bold' : 'text-lmu-loss font-medium';
}

export function formatDistPoint(distM: number | null): string {
  return distM === null ? '--' : `${distM}m`;
}

