import examples from '../data/examples.json';
import { DEFAULT_LIMIT, LIMITS } from './units';
import type { Place, Unit } from './types';

export const EXAMPLE_IDS = examples.map((e) => e.id);

type Common = { limit: number; unit: Unit; route: number | null };
export type AppState =
  | ({ view: 'walk'; from: Place; to: Place } & Common)
  | ({ view: 'example'; id: string } & Common);

const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
const placeParam = (p: Place) => `${r5(p.lat)},${r5(p.lon)},${p.label}`;

export function encodeState(s: AppState): string {
  const q = new URLSearchParams();
  if (s.view === 'walk') {
    q.set('from', placeParam(s.from));
    q.set('to', placeParam(s.to));
  }
  q.set('limit', String(s.limit));
  q.set('unit', s.unit);
  if (s.route !== null && s.route !== undefined) q.set('route', String(s.route));
  const path = s.view === 'walk' ? '#/walk' : `#/example/${encodeURIComponent(s.id)}`;
  return `${path}?${q.toString()}`;
}

function parsePlace(v: string | null): Place | null {
  if (!v) return null;
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(.*)$/s.exec(v);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const label = m[3].trim().slice(0, 200) || `${lat}, ${lon}`;
  return { lat, lon, label };
}

/** Reads a hash (or a whole URL) back into app state. Returns null for home or a broken link. */
export function decodeState(input: string): AppState | null {
  const hashAt = input.indexOf('#');
  if (hashAt < 0) return null;
  const hash = input.slice(hashAt + 1);
  const [path, query = ''] = hash.split('?');
  const q = new URLSearchParams(query);
  const lim = Number(q.get('limit'));
  const limit = (LIMITS as readonly number[]).includes(lim) ? lim : DEFAULT_LIMIT;
  const unit: Unit = q.get('unit') === 'ft' ? 'ft' : 'm';
  const routeRaw = q.get('route');
  const routeNum = routeRaw === null ? NaN : Number(routeRaw);
  const route = Number.isInteger(routeNum) && routeNum >= 0 && routeNum < 3 ? routeNum : null;

  const ex = /^\/example\/([\w-]+)$/.exec(path);
  if (ex) {
    const id = decodeURIComponent(ex[1]);
    return EXAMPLE_IDS.includes(id) ? { view: 'example', id, limit, unit, route } : null;
  }
  if (path === '/walk') {
    const from = parsePlace(q.get('from'));
    const to = parsePlace(q.get('to'));
    if (!from || !to) return null;
    return { view: 'walk', from, to, limit, unit, route };
  }
  return null;
}
