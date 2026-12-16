import type { CornerSegmentKind, LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';
import type { CornerSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import type { CornerLinkRequest } from '../../../utils/telemetryCompareLink.js';

/** Stable identity of a selected corner/sequence within a resolved layout & class map. */
export interface CornerSelectionIdentity {
  layoutKey: string;
  carClass: string;
  kind: CornerSegmentKind;
  turnIdsKey: string;
  entryDistM: number;
  exitDistM: number;
}

export interface CornerSelectionState {
  identity: CornerSelectionIdentity;
  cornerNumber: number;
  /** Retained official turn label when opened from a specific turn link (e.g. "T2" inside SQ1). */
  pinnedTurnLabel: string | null;
}

export type CornerLinkResolution =
  | { ok: true; selection: CornerSelectionState; segment: CornerSegmentComparison }
  | { ok: false; reason: string };

const turnIdsOf = (segment: CornerSegmentComparison): number[] =>
  segment.turnIds && segment.turnIds.length > 0
    ? segment.turnIds
    : segment.cornerId !== undefined
      ? [segment.cornerId]
      : [segment.cornerNumber];

export function identityOfCorner(
  segment: CornerSegmentComparison,
  layoutKey: string,
  carClass: string,
  kind: CornerSegmentKind,
): CornerSelectionIdentity {
  return {
    layoutKey,
    carClass,
    kind,
    turnIdsKey: turnIdsOf(segment).join(','),
    entryDistM: segment.entryDistM,
    exitDistM: segment.exitDistM,
  };
}

/**
 * Resolves a validated URL corner link against the primary layout's placed corner segments.
 * A supplied `turnId` always takes precedence over a stale `corner` index; ambiguous or missing
 * turns never fall back to guessing from the index.
 */
export function resolveCornerLink(
  link: Extract<CornerLinkRequest, { kind: 'valid' }>,
  cornerSegments: readonly CornerSegmentComparison[],
  layoutCorners: LayoutCorners | null,
  layoutKey: string,
  carClass: string,
): CornerLinkResolution {
  if (!layoutCorners || cornerSegments.length === 0) {
    return { ok: false, reason: 'Corner placement is unavailable for this layout.' };
  }

  if (link.turnId !== undefined) {
    const matches = cornerSegments.filter(seg => turnIdsOf(seg).includes(link.turnId as number));
    if (matches.length > 1) {
      return { ok: false, reason: `Turn link (ID ${link.turnId}) is ambiguous in this corner map.` };
    }
    if (matches.length === 0) {
      return { ok: false, reason: `Requested turn (ID ${link.turnId}) was not found on this layout.` };
    }
    const segment = matches[0];
    const officialTurn = layoutCorners.turns.find(t => t.id === link.turnId);
    const pinnedTurnLabel = officialTurn?.label || null;
    return {
      ok: true,
      segment,
      selection: {
        identity: identityOfCorner(segment, layoutKey, carClass, layoutCorners.kind),
        cornerNumber: segment.cornerNumber,
        pinnedTurnLabel,
      },
    };
  }

  if (link.corner !== undefined) {
    const segment = cornerSegments.find(s => s.cornerNumber === link.corner);
    if (!segment) {
      return { ok: false, reason: `Requested corner #${link.corner} is out of range for this layout.` };
    }
    return {
      ok: true,
      segment,
      selection: {
        identity: identityOfCorner(segment, layoutKey, carClass, layoutCorners.kind),
        cornerNumber: segment.cornerNumber,
        pinnedTurnLabel: null,
      },
    };
  }

  return { ok: false, reason: 'Invalid corner link.' };
}

/**
 * Rebinds an existing selection after a lap, driver, baseline, or map change.
 * Clears if the primary layout, class, grouping (ordered turn IDs), or boundaries no longer match.
 */
export function rebindCornerSelection(
  current: CornerSelectionState | null,
  cornerSegments: readonly CornerSegmentComparison[],
  layoutCorners: LayoutCorners | null,
  layoutKey: string | undefined,
  carClass: string,
): CornerSelectionState | null {
  if (!current || !layoutKey || !layoutCorners) return null;
  if (
    current.identity.layoutKey !== layoutKey ||
    current.identity.carClass !== carClass ||
    current.identity.kind !== layoutCorners.kind
  ) {
    return null;
  }
  const match = cornerSegments.find(seg => turnIdsOf(seg).join(',') === current.identity.turnIdsKey);
  if (!match) return null;
  // Validate boundaries (allow small per-lap discretization jitter up to 25 m).
  if (
    Math.abs(match.entryDistM - current.identity.entryDistM) > 25 ||
    Math.abs(match.exitDistM - current.identity.exitDistM) > 25
  ) {
    return null;
  }
  return {
    ...current,
    cornerNumber: match.cornerNumber,
    identity: identityOfCorner(match, layoutKey, carClass, layoutCorners.kind),
  };
}
