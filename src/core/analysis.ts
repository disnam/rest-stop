import { haversine, locateOnRoute } from './geo';
import { formatStretch, limitLabel } from './units';
import type { Gap, LatLon, PlanB, RestKind, RestPoint, RouteAnalysis, RouteData, Stop, Unit, Verdict } from './types';

export const CORRIDOR_M = 25;
export const MAX_WALK_M = 5000;
/** A gentle walking pace: 3 km/h = 50 m a minute. */
export const GENTLE_M_PER_MIN = 50;
/** Below this many seats per km on the best route, we warn that the map may be incomplete. */
export const FEW_SEATS_PER_KM = 2;

export const isSeat = (k: RestKind) => k !== 'toilet';
export const routeLetter = (i: number) => String.fromCharCode(65 + i);

/** Rest points within the corridor, with their position along the route, in order. */
export function placeStops(coords: [number, number][], points: RestPoint[]): Stop[] {
  const out: Stop[] = [];
  for (const p of points) {
    const { along, offset } = locateOnRoute(p, coords);
    if (offset <= CORRIDOR_M) out.push({ at: along, kind: p.kind, name: p.name, lat: p.lat, lon: p.lon, id: p.id });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Longest stretch between rest points; the start (0) and destination (total) count as rest points. */
export function longestGap(seatPositions: number[], total: number): Gap {
  const marks = [0, ...seatPositions.map((x) => Math.max(0, Math.min(total, x))), total].sort((a, b) => a - b);
  let best: Gap = { from: 0, to: total, length: -1 };
  for (let i = 1; i < marks.length; i++) {
    const len = marks[i] - marks[i - 1];
    if (len > best.length) best = { from: marks[i - 1], to: marks[i], length: len };
  }
  return best;
}

function gaps(seatPositions: number[], total: number): number[] {
  const marks = [0, ...seatPositions, total].sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 1; i < marks.length; i++) out.push(marks[i] - marks[i - 1]);
  return out;
}

export function analyseRoute(route: RouteData, index: number, limit: number): RouteAnalysis {
  const stops = placeStops(route.coords, route.points);
  const total = route.distance;
  // Scale positions so they match the planner's distance exactly (polyline length can differ slightly).
  const geomLen = stops.length ? lengthOf(route.coords) : total;
  const scale = geomLen > 0 ? total / geomLen : 1;
  for (const s of stops) s.at = Math.min(total, s.at * scale);
  const seatAt = stops.filter((s) => isSeat(s.kind)).map((s) => s.at);
  const lg = longestGap(seatAt, total);
  const overLimit = gaps(seatAt, total).filter((g) => g > limit).length;
  return {
    index,
    distance: total,
    walkMinutes: Math.max(1, Math.round(total / GENTLE_M_PER_MIN)),
    seats: seatAt.length,
    toilets: stops.length - seatAt.length,
    stops,
    longestGap: lg,
    overLimit,
    fits: lg.length <= limit,
  };
}

let lenCache = new WeakMap<object, number>();
function lengthOf(coords: [number, number][]): number {
  const hit = lenCache.get(coords);
  if (hit !== undefined) return hit;
  let t = 0;
  for (let i = 1; i < coords.length; i++)
    t += haversine({ lat: coords[i - 1][0], lon: coords[i - 1][1] }, { lat: coords[i][0], lon: coords[i][1] });
  lenCache.set(coords, t);
  return t;
}

export function isFewSeats(analyses: RouteAnalysis[]): boolean {
  if (!analyses.length) return false;
  const best = Math.max(...analyses.map((a) => a.seats / Math.max(0.1, a.distance / 1000)));
  return best < FEW_SEATS_PER_KM;
}

export function recommend(analyses: RouteAnalysis[], limit: number, unit: Unit): Verdict {
  const sorted = [...analyses].sort(
    (a, b) => a.longestGap.length - b.longestGap.length || a.distance - b.distance || a.index - b.index,
  );
  const top = sorted[0];
  const L = limitLabel(limit, unit);
  const stretch = formatStretch(top.longestGap.length, unit);
  const name = analyses.length === 1 ? 'This route' : `Route ${routeLetter(top.index)}`;
  let headline: string;
  let detail: string;
  if (top.fits) {
    headline = analyses.length === 1 ? 'This route should be manageable for you.' : `${name} is the one to take.`;
    detail = top.longestGap.length < limit ? `Every stretch is under ${L}.` : `No stretch is longer than ${L}.`;
  } else {
    headline =
      analyses.length === 1
        ? `This walk has a stretch longer than your ${L} without a seat.`
        : `No route keeps every stretch under ${L}. ${name} comes closest.`;
    detail =
      top.overLimit <= 1
        ? `One stretch is ${stretch}, longer than your ${L}.`
        : `The longest stretch is ${stretch}, longer than your ${L}.`;
  }
  return { best: top.index, anyFits: top.fits, headline, detail, fewSeats: isFewSeats(analyses) };
}

export function nearestBusStop(from: LatLon, stops: RestPoint[]): PlanB | null {
  let best: PlanB | null = null;
  for (const s of stops) {
    if (s.kind !== 'bus_stop') continue;
    const d = haversine(from, s);
    if (!best || d < best.distance) best = { ...s, distance: d };
  }
  return best;
}

export function checkStraightLine(a: LatLon, b: LatLon): 'ok' | 'too_far' | 'same_place' {
  const d = haversine(a, b);
  if (d < 20) return 'same_place';
  if (d > MAX_WALK_M) return 'too_far';
  return 'ok';
}

// Only for tests that need a clean slate.
export function _resetCaches() { lenCache = new WeakMap(); }
