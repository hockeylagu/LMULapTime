import { fetchJson } from '../apiClient.js';
import { isOutlineSvg, VEHICLE_OUTLINE_VIEWBOX } from '../../../shared/packageContract/outlines.js';

/** One stroke of an outline: a path of moves and lines, with its own width when it states one. */
export interface CarOutlinePath {
  d: string;
  strokeWidth?: string;
  nonScaling: boolean;
}

/** A car outline read from its checked SVG, drawn by the app as React elements: the package's markup is never injected. */
export interface CarOutlineDrawing {
  viewBox: typeof VEHICLE_OUTLINE_VIEWBOX;
  strokeWidth?: string;
  strokeLinecap?: 'butt' | 'round' | 'square';
  strokeLinejoin?: 'miter' | 'round' | 'bevel';
  paths: CarOutlinePath[];
}

const ATTRIBUTE = / ([A-Za-z-]+)="([^"]*)"/g;
const attributes = (text: string): Map<string, string> => new Map([...text.matchAll(ATTRIBUTE)].map(([, name, value]) => [name, value]));

/**
 * The drawing of an outline SVG, or null when it is not one of the contract's grammar (`isOutlineSvg`). The grammar fixes
 * every element and the values of every attribute, so the drawing keeps only the path data and the stroke settings.
 */
export function readCarOutline(svg: unknown): CarOutlineDrawing | null {
  if (typeof svg !== 'string' || !isOutlineSvg(svg)) return null;
  const root = attributes(/^<svg([^>]*)>/.exec(svg)?.[1] ?? '');
  const paths = [...svg.matchAll(/<path([^>]*)\/>/g)].map(([, text]) => {
    const path = attributes(text);
    return { d: path.get('d') ?? '', strokeWidth: path.get('stroke-width'), nonScaling: path.get('vector-effect') === 'non-scaling-stroke' };
  });
  return {
    viewBox: VEHICLE_OUTLINE_VIEWBOX,
    strokeWidth: root.get('stroke-width'),
    strokeLinecap: root.get('stroke-linecap') as CarOutlineDrawing['strokeLinecap'],
    strokeLinejoin: root.get('stroke-linejoin') as CarOutlineDrawing['strokeLinejoin'],
    paths,
  };
}

let cachedOutlines: Record<string, CarOutlineDrawing> | null = null;
let pendingPromise: Promise<Record<string, CarOutlineDrawing> | null> | null = null;
let failedAt: number | null = null;
let cacheGeneration = 0;
const listeners = new Set<(generation: number) => void>();
let vehicleOutlineSource: string | null = null;

export function subscribeVehicleOutlines(listener: (generation: number) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifyChanged(): void {
  for (const listener of listeners) listener(cacheGeneration);
}

export function getVehicleOutlineCacheGeneration(): number {
  return cacheGeneration;
}

/** Invalidate outlines when the source server process or local data package changes. */
export function setVehicleOutlineSource(source: string): void {
  if (vehicleOutlineSource === null) {
    vehicleOutlineSource = source;
  } else if (vehicleOutlineSource !== source) {
    vehicleOutlineSource = source;
    setCachedVehicleOutlines(null);
  }
}

/** After a failed fetch, mounting components get the failure from memory for this long before one retries. */
export const OUTLINE_RETRY_COOLDOWN_MS = 60_000;

/** The drawings by car id; an entry that fails the outline grammar is left out, so its car keeps the brand logo. */
export async function fetchVehicleOutlines(): Promise<Record<string, CarOutlineDrawing> | null> {
  if (cachedOutlines !== null) return cachedOutlines;
  if (pendingPromise !== null) return pendingPromise;
  if (failedAt !== null && Date.now() - failedAt < OUTLINE_RETRY_COOLDOWN_MS) return null;
  const requestGeneration = cacheGeneration;
  pendingPromise = (async () => {
    try {
      const data = await fetchJson<{ packageRevision: string; outlines?: Record<string, unknown> }>('/api/data-plugin/vehicles/outlines');
      if (requestGeneration !== cacheGeneration) return cachedOutlines;
      cachedOutlines = Object.fromEntries(Object.entries(data.outlines ?? {}).flatMap(([carId, svg]) => {
        const drawing = readCarOutline(svg);
        return drawing ? [[carId, drawing] as const] : [];
      }));
      failedAt = null;
      notifyChanged();
      return cachedOutlines;
    } catch {
      if (requestGeneration === cacheGeneration) {
        failedAt = Date.now();
        cachedOutlines = null;
        notifyChanged();
      }
      return null;
    } finally {
      if (requestGeneration === cacheGeneration) pendingPromise = null;
    }
  })();
  return pendingPromise;
}

export function getCachedVehicleOutlines(): Record<string, CarOutlineDrawing> | null {
  return cachedOutlines;
}

/** Sets the drawings (null clears them, so the next reader fetches again). */
export function setCachedVehicleOutlines(outlines: Record<string, CarOutlineDrawing> | null): void {
  cachedOutlines = outlines;
  pendingPromise = null;
  failedAt = null;
  cacheGeneration++;
  notifyChanged();
}
