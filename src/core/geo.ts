import type { LatLon } from './types';

const R = 6371008.8; // mean Earth radius, metres
const RAD = Math.PI / 180;

export function haversine(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

const ll = (c: [number, number]): LatLon => ({ lat: c[0], lon: c[1] });

export function routeLength(coords: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) total += haversine(ll(coords[i - 1]), ll(coords[i]));
  return total;
}

/**
 * Where a point sits relative to a route: `along` is metres from the start to the
 * closest spot on the route, `offset` is the distance from the point to that spot.
 * Uses a local flat projection per segment, which is accurate to well under a metre
 * for the short segments of a walking route.
 */
export function locateOnRoute(p: LatLon, coords: [number, number][]): { along: number; offset: number } {
  let best = { along: 0, offset: Infinity };
  let travelled = 0;
  if (coords.length === 1) return { along: 0, offset: haversine(p, ll(coords[0])) };
  for (let i = 1; i < coords.length; i++) {
    const [aLat, aLon] = coords[i - 1];
    const [bLat, bLon] = coords[i];
    const k = Math.cos(aLat * RAD) * R * RAD;
    const bx = (bLon - aLon) * k;
    const by = (bLat - aLat) * R * RAD;
    const px = (p.lon - aLon) * k;
    const py = (p.lat - aLat) * R * RAD;
    const len2 = bx * bx + by * by;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
    const offset = Math.hypot(px - t * bx, py - t * by);
    const segLen = haversine({ lat: aLat, lon: aLon }, { lat: bLat, lon: bLon });
    if (offset < best.offset) best = { along: travelled + t * segLen, offset };
    travelled += segLen;
  }
  return best;
}

/** Bounding box [south, west, north, east] of a set of [lat, lon] pairs. */
export function bbox(coords: [number, number][]): [number, number, number, number] {
  let s = 90, w = 180, n = -90, e = -180;
  for (const [lat, lon] of coords) {
    s = Math.min(s, lat); n = Math.max(n, lat);
    w = Math.min(w, lon); e = Math.max(e, lon);
  }
  return [s, w, n, e];
}

/** Ramer–Douglas–Peucker simplification in metres. Keeps first and last points. */
export function simplify(coords: [number, number][], tolerance: number): [number, number][] {
  if (coords.length <= 2) return coords.slice();
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const stack: [number, number][] = [[0, coords.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let maxD = -1, idx = -1;
    for (let k = i + 1; k < j; k++) {
      const d = locateOnRoute(ll(coords[k]), [coords[i], coords[j]]).offset;
      if (d > maxD) { maxD = d; idx = k; }
    }
    if (maxD > tolerance && idx > 0) {
      keep[idx] = 1;
      stack.push([i, idx], [idx, j]);
    }
  }
  return coords.filter((_, k) => keep[k]);
}
