import { checkStraightLine, MAX_WALK_M, nearestBusStop } from '../core/analysis';
import { haversine } from '../core/geo';
import type { LatLon, Place, PlanB, RouteData, WalkData } from '../core/types';
import { cacheGet, cacheSet } from './cache';
import { AppError, asAppError, type ErrorCode } from './errors';
import { buildBusStopQuery, buildCorridorQuery, fetchOverpass, parseElements } from './overpass';

const API = '/api/ors';
const r5 = (x: number) => x.toFixed(5);
const walkKey = (a: LatLon, b: LatLon) => `walk:v1:${r5(a.lat)},${r5(a.lon)};${r5(b.lat)},${r5(b.lon)}`;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    throw asAppError(e);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch { /* not JSON: e.g. the function is missing */ }
  if (!res.ok) {
    const code = (body as { error?: ErrorCode } | null)?.error;
    throw new AppError(code ?? (res.status === 404 ? 'not_configured' : 'upstream'));
  }
  return body as T;
}

export async function geocode(text: string, near?: LatLon, signal?: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({ op: 'geocode', text: text.trim() });
  if (near) {
    q.set('lat', r5(near.lat));
    q.set('lon', r5(near.lon));
  }
  const key = `geo:v1:${q.toString().toLowerCase()}`;
  const hit = cacheGet<Place[]>(key);
  if (hit) return hit;
  const { places } = await api<{ places: Place[] }>(`${API}?${q}`, { signal });
  if (places.length) cacheSet(key, places);
  return places;
}

/** True when the top matches for a name are far apart, so we should ask which one was meant. */
export function isAmbiguous(places: Place[]): boolean {
  if (places.length < 2) return false;
  return places.slice(1, 4).some((p) => haversine(p, places[0]) > 5000);
}

export type Progress = (message: string) => void;

export function cachedWalk(from: LatLon, to: LatLon): WalkData | null {
  return cacheGet<WalkData>(walkKey(from, to));
}

export async function getWalk(from: Place, to: Place, onProgress: Progress, signal?: AbortSignal): Promise<WalkData> {
  const check = checkStraightLine(from, to);
  if (check === 'same_place') throw new AppError('same_place');
  if (check === 'too_far') throw new AppError('too_far', String(Math.round(haversine(from, to))));

  const hit = cachedWalk(from, to);
  if (hit) return { ...hit, from, to };

  onProgress('Finding walking routes…');
  const { routes: raw } = await api<{ routes: Omit<RouteData, 'points'>[] }>(`${API}?op=route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: [from.lat, from.lon], to: [to.lat, to.lon] }),
    signal,
  });
  if (!raw.length) throw new AppError('no_route');
  const short = raw.filter((r) => r.distance <= MAX_WALK_M);
  if (!short.length) throw new AppError('too_far', String(Math.min(...raw.map((r) => r.distance))));

  const routes: RouteData[] = [];
  for (let i = 0; i < short.length; i++) {
    onProgress(short.length === 1 ? 'Looking for seats and toilets along the route…' : `Looking for seats and toilets along route ${i + 1} of ${short.length}…`);
    const elements = await fetchOverpass(buildCorridorQuery(short[i].coords), { signal });
    routes.push({ ...short[i], points: parseElements(elements) });
  }
  const data: WalkData = { from, to, routes, fetchedAt: new Date().toISOString() };
  cacheSet(walkKey(from, to), data);
  return data;
}

/** Nearest bus stop to the start, fetched only when no route fits. */
export async function getPlanB(data: WalkData, signal?: AbortSignal): Promise<PlanB | null> {
  if (data.planB !== undefined) return data.planB;
  const elements = await fetchOverpass(buildBusStopQuery(data.from), { signal });
  const planB = nearestBusStop(data.from, parseElements(elements, 'bus_stop'));
  const hit = cachedWalk(data.from, data.to);
  if (hit) cacheSet(walkKey(data.from, data.to), { ...hit, planB });
  return planB;
}
