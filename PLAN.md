# Rest Stop — plan

## The question we answer

"Given how far I can walk before I need to sit, which route can I manage?"

## Stack

- **Vite + plain TypeScript, no UI framework.** Builds to a static `dist/` folder, which is the
  most reliable thing to host on Netlify. There is no server rendering and no framework runtime
  to break, and the first screen stays small and fast.
- **One Netlify Function (`netlify/functions/ors.mjs`)** keeps the openrouteservice key secret.
  It reads `ORS_API_KEY` from the environment and handles two operations: `route` and `geocode`.
- **Leaflet** (installed from npm, bundled, loaded only on the result screen) with OpenStreetMap tiles.
- **Overpass API** is called straight from the browser (it allows CORS and needs no key).
- **Vitest** for tests.

## Screens

1. **Home**: one sentence, three inputs (start, destination, walking limit with a metres/feet
   switch), a "Find my walk" button, four example buttons (London, Berlin, New York, Vienna) and a
   live preview of the London example so sample data is on screen at first load.
2. **Which place?** Shown only when a place name is ambiguous (the top matches are far apart).
   One question per screen, with big buttons.
3. **Working**: a plain message for each step ("Finding walking routes…", "Looking for seats
   along route 2 of 3…"). After 8 seconds it adds a message saying the servers are slow, and a
   Cancel button.
4. **Result**:
   - the recommendation in one large sentence, plus whether it fits the limit
   - a card per route showing "Longest stretch without a seat: 140 m", distance, time, seats and toilets
   - a strip per route, with the longest gap highlighted
   - a map of the routes and rest points
   - a written list for the chosen route
   - "Send this walk" (copies or shares the link) and "Print this walk"
   - plan B (the nearest bus stop to the start) when no route fits
   - a warning when few seats are mapped
5. **Problem**: a plain message for each error, always with a way forward
   ("Try again", "Change the places").

The app keeps its state in the URL hash, so the share link, the browser's back button and
reloading the page all work.

## Data shapes

```ts
type LatLon = { lat: number; lon: number };
type Place = LatLon & { label: string };
type RestKind = 'bench' | 'bus_stop' | 'shelter' | 'toilet';
type RestPoint = LatLon & { id: string; kind: RestKind; name?: string };
type RouteData = {
  coords: [number, number][];   // [lat, lon]
  distance: number;             // metres
  duration: number;             // seconds (from openrouteservice)
  points: RestPoint[];          // within 25 m of this route
};
type WalkData = {
  from: Place; to: Place;
  routes: RouteData[];          // up to 3
  planB?: (RestPoint & { distance: number }) | null; // nearest bus stop to start
  fetchedAt: string;
};
// Computed, never stored:
type Stop = { at: number; kind: RestKind; name?: string };  // at = metres from start
type RouteAnalysis = {
  index: number; distance: number; walkMinutes: number;
  seats: number; toilets: number; stops: Stop[];
  longestGap: { from: number; to: number; length: number };
  fits: boolean;
};
type Verdict = {
  best: number; anyFits: boolean; headline: string; detail: string; fewSeats: boolean;
};
```

Share link: `#/walk?from=lat,lon,label&to=lat,lon,label&limit=200&unit=m&route=0`
Example link: `#/example/london?limit=200&unit=m`

Browser cache: `localStorage` keys `rs:walk:v1:<rounded coords>` and `rs:geo:v1:<text>`, kept for 7 days.

## Rules

- Rest points: `amenity=bench`; `highway=bus_stop`, `public_transport=platform` and
  `amenity=shelter` only when tagged `bench=yes`; `amenity=toilets` (where `access` is not
  private or no). Kept only if within 25 m of the route line.
- Longest gap: sort the seat positions along the route, add 0 (start) and the route length
  (destination), and take the largest difference. Toilets do not count as seats.
- Recommendation: the smallest longest gap wins; on a tie, the shorter route wins.
  Fits when the longest gap is no more than the limit.
- Walks over 5 km are refused (checked as a straight line before routing, and again on the routes).
- "Few seats": fewer than 2 seats per km on the best-covered route.
- Time: shown at a gentle 3 km/h pace, not the 5 km/h a route planner assumes.
- Overpass: one query per route (an `around:` line corridor), 10 s timeout, one retry on a second
  public server, then a clear message.

## Test list (written before the code)

1. Distance maths: haversine, distance from a point to a line, position along a route.
2. Longest gap on hand-made routes with known answers.
3. A route with no seats (longest gap = whole route).
4. Rest points just inside (24 m) and just outside (26 m) the 25 m corridor.
5. Start and destination count as rest points; a seat at the start is not counted twice.
6. Metres and feet: conversion and display.
7. Recommendation picks the right route among three; tie-break; the fits and does-not-fit sentences.
8. Share link round-trips (encode, then decode, gives the same state).
9. Proxy never exposes the key: on success, on an upstream error that echoes the key, on a network
   failure, and when the key is missing.
10. Overpass: the query uses `around:` and a 10 s timeout; it falls back to the second server;
    OSM tags are classified correctly (a bus stop without a bench is not a seat).
11. Few-seats warning and plan B (nearest bus stop).
12. The 5 km limit.

## Commit plan

1. Plan
2. Project scaffold (Vite, TypeScript, Vitest, Netlify config, `.env.example`)
3. Failing tests for the core logic
4. Geometry and longest-gap logic
5. Units and formatting
6. Recommendation and wording
7. Share link and app state
8. Netlify Function proxy, with its tests
9. Overpass client, with its tests
10. Live search pipeline and browser cache
11. Example builder script and example data
12. Home screen
13. Result screen: sentence, cards and strips
14. Map
15. Written list, share and print
16. Loading, empty and error states
17. Mobile, keyboard and contrast pass
18. README and final checks
