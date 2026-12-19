export type LatLon = { lat: number; lon: number };
export type Place = LatLon & { label: string };
export type Unit = 'm' | 'ft';
export type RestKind = 'bench' | 'bus_stop' | 'shelter' | 'toilet';
export type RestPoint = LatLon & { id: string; kind: RestKind; name?: string };

export type RouteData = {
  /** [lat, lon] pairs from start to destination */
  coords: [number, number][];
  /** metres */
  distance: number;
  /** seconds, as reported by the route planner */
  duration: number;
  /** rest points found near this route (may include some outside 25 m; analysis filters) */
  points: RestPoint[];
};

export type PlanB = RestPoint & { distance: number };

export type WalkData = {
  from: Place;
  to: Place;
  routes: RouteData[];
  planB?: PlanB | null;
  fetchedAt: string;
};

export type Stop = { at: number; kind: RestKind; name?: string; lat: number; lon: number; id: string };

export type Gap = { from: number; to: number; length: number };

export type RouteAnalysis = {
  index: number;
  distance: number;
  walkMinutes: number;
  seats: number;
  toilets: number;
  stops: Stop[];
  longestGap: Gap;
  /** how many stretches between seats are longer than the limit */
  overLimit: number;
  fits: boolean;
};

export type Verdict = {
  best: number;
  anyFits: boolean;
  headline: string;
  detail: string;
  fewSeats: boolean;
};
