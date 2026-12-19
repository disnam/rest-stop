import { simplify } from '../core/geo';
import type { LatLon, RestKind, RestPoint } from '../core/types';

export const OVERPASS_SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
export const OVERPASS_TIMEOUT_MS = 10_000;
const MAX_LINE_POINTS = 200;

export class OverpassError extends Error {
  code = 'seats_unavailable' as const;
  constructor() {
    super('The seat map service did not answer.');
  }
}

type Tags = Record<string, string>;
export type OsmElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Tags;
};

const fmt = (x: number) => x.toFixed(6).replace(/\.?0+$/, '');

/**
 * One query for one route: everything that might be a rest point within a line corridor.
 * The line is simplified so long routes stay a small query; the search radius grows by the
 * simplification tolerance so nothing within 25 m of the real route is missed. The exact
 * 25 m check is done afterwards against the full route line.
 */
export function buildCorridorQuery(coords: [number, number][]): string {
  let tol = 3;
  let line = simplify(coords, tol);
  while (line.length > MAX_LINE_POINTS && tol < 40) {
    tol *= 2;
    line = simplify(coords, tol);
  }
  const radius = Math.ceil(25 + tol + 2);
  const pts = line.map(([lat, lon]) => `${fmt(lat)},${fmt(lon)}`).join(',');
  return (
    `[out:json][timeout:10];\n` +
    `(\n` +
    `  nwr["amenity"="bench"](around:${radius},${pts});\n` +
    `  nwr["amenity"="toilets"](around:${radius},${pts});\n` +
    `  nwr[~"^(highway|public_transport|amenity)$"~"^(bus_stop|platform|shelter)$"]["bench"="yes"](around:${radius},${pts});\n` +
    `);\n` +
    `out center tags;`
  );
}

/** Bus stops (with or without a seat) near a point, for plan B. */
export function buildBusStopQuery(p: LatLon, radius = 800): string {
  return (
    `[out:json][timeout:10];\n` +
    `nwr["highway"="bus_stop"](around:${radius},${fmt(p.lat)},${fmt(p.lon)});\n` +
    `out center tags;`
  );
}

const NO_ACCESS = new Set(['private', 'no', 'customers']);

export function classify(t: Tags): RestKind | null {
  if (t.amenity === 'toilets') return NO_ACCESS.has(t.access ?? '') ? null : 'toilet';
  if (NO_ACCESS.has(t.access ?? '')) return null;
  if (t.amenity === 'bench') return 'bench';
  const seated = t.bench === 'yes';
  if (!seated) return null;
  if (t.highway === 'bus_stop' || t.public_transport === 'platform' || t.highway === 'platform') return 'bus_stop';
  if (t.amenity === 'shelter') return 'shelter';
  return null;
}

function position(e: OsmElement): LatLon | null {
  if (typeof e.lat === 'number' && typeof e.lon === 'number') return { lat: e.lat, lon: e.lon };
  if (e.center) return { lat: e.center.lat, lon: e.center.lon };
  return null;
}

export function parseElements(elements: OsmElement[], force?: RestKind): RestPoint[] {
  const out: RestPoint[] = [];
  for (const e of elements) {
    const kind = force ?? classify(e.tags ?? {});
    const pos = position(e);
    if (!kind || !pos) continue;
    const name = e.tags?.name?.trim();
    out.push({ id: `${e.type}/${e.id}`, kind, lat: pos.lat, lon: pos.lon, ...(name ? { name } : {}) });
  }
  return out;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Runs a query on the first server, retrying once on the second. Each try has its own timeout. */
export async function fetchOverpass(
  query: string,
  opts: { fetch?: FetchLike; timeoutMs?: number; servers?: string[]; signal?: AbortSignal } = {},
): Promise<OsmElement[]> {
  const doFetch = opts.fetch ?? ((u, i) => fetch(u, i));
  const servers = opts.servers ?? OVERPASS_SERVERS;
  const timeoutMs = opts.timeoutMs ?? OVERPASS_TIMEOUT_MS;
  for (const server of servers.slice(0, 2)) {
    if (opts.signal?.aborted) break;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onAbort = () => ctrl.abort();
    opts.signal?.addEventListener('abort', onAbort);
    try {
      const res = await doFetch(server, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: ctrl.signal,
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (!data || !Array.isArray(data.elements)) continue;
      return data.elements as OsmElement[];
    } catch {
      // try the next server
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
    }
  }
  throw new OverpassError();
}
