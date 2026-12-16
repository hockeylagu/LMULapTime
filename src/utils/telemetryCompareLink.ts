/** A lap as the telemetry view opens it: session plus stable source-order driver/lap locators. */
export interface TelemetryLapRef {
  sessionId: string;
  driverOrdinal: number;
  lapOrdinal: number;
  driverName?: string;
  lapNumber?: number;
}

const BASELINE_PARAMS = ['baselineSessionId', 'baselineDriverOrdinal', 'baselineLapOrdinal', 'compareDriver'];

/** A parsed corner link from URL search parameters. */
export type CornerLinkRequest =
  | { kind: 'none' }
  | { kind: 'valid'; corner?: number; turnId?: number }
  | { kind: 'invalid'; reason: string };

const DECIMAL_DIGITS = /^\d+$/;

function parseStrictIntParam(params: URLSearchParams, key: 'corner' | 'turnId', min: number): { present: false } | { present: true; value: number } | { present: true; error: string } {
  const all = params.getAll(key);
  if (all.length === 0) return { present: false };
  if (all.length > 1) return { present: true, error: `Duplicate ${key} link parameter.` };
  const raw = all[0];
  if (!DECIMAL_DIGITS.test(raw)) return { present: true, error: `Invalid ${key} link parameter.` };
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < min) return { present: true, error: `Invalid ${key} link parameter.` };
  return { present: true, value: parsed };
}

/**
 * Strictly validates `corner` (1-based index) and optional `turnId` (internal official turn ID, >= 0).
 * Rejects duplicate keys, non-decimal strings, unsafe integers, corner < 1, or turnId < 0.
 */
export function parseCornerLinkParams(params: URLSearchParams): CornerLinkRequest {
  const corner = parseStrictIntParam(params, 'corner', 1);
  if (corner.present && 'error' in corner) return { kind: 'invalid', reason: corner.error };
  const turnId = parseStrictIntParam(params, 'turnId', 0);
  if (turnId.present && 'error' in turnId) return { kind: 'invalid', reason: turnId.error };
  if (!corner.present && !turnId.present) return { kind: 'none' };
  return {
    kind: 'valid',
    corner: corner.present ? corner.value : undefined,
    turnId: turnId.present ? turnId.value : undefined,
  };
}

/**
 * The /telemetry path that shows `target`, against `baseline` when there is one. Other parameters
 * of the current page (track, class) are kept so the way back finds the same selection.
 */
export function buildTelemetryComparePath(
  current: URLSearchParams,
  target: TelemetryLapRef,
  baseline: TelemetryLapRef | null,
  /** Opens the view on this corner (1-based index in the layout's corner list). */
  corner?: number,
  /** Optional official placed turn's internal ID (0 is valid). */
  turnId?: number,
): string {
  const params = new URLSearchParams(current);
  params.set('sessionId', target.sessionId);
  params.set('driverOrdinal', String(target.driverOrdinal));
  params.set('lapOrdinal', String(target.lapOrdinal));
  BASELINE_PARAMS.forEach((key) => params.delete(key));
  if (baseline) {
    params.set('baselineSessionId', baseline.sessionId);
    params.set('baselineDriverOrdinal', String(baseline.driverOrdinal));
    params.set('baselineLapOrdinal', String(baseline.lapOrdinal));
    if (baseline.driverName) params.set('compareDriver', baseline.driverName);
  }
  if (corner !== undefined) params.set('corner', String(corner));
  else params.delete('corner');
  if (turnId !== undefined) params.set('turnId', String(turnId));
  else params.delete('turnId');
  return `/telemetry?${params.toString()}`;
}
