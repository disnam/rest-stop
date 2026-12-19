// Hand-made routes along the equator, where one degree is a known number of metres.
import type { RestPoint } from '../src/core/types';

export const M_PER_DEG = (Math.PI / 180) * 6371008.8; // ≈ 111195 m

/** A point `east` metres along the equator and `north` metres off it. */
export function pt(east: number, north = 0): [number, number] {
  return [north / M_PER_DEG, east / M_PER_DEG];
}

/** A straight east-west route of `length` metres, cut into `parts` segments. */
export function straightRoute(length: number, parts = 4): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= parts; i++) out.push(pt((length * i) / parts));
  return out;
}

let n = 0;
export function seat(east: number, north = 0, kind: RestPoint['kind'] = 'bench', name?: string): RestPoint {
  const [lat, lon] = pt(east, north);
  return { id: `node/${++n}`, kind, lat, lon, ...(name ? { name } : {}) };
}
