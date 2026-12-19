# Rest Stop

**For a walk between two places, see which route you can manage.** Rest Stop measures the longest stretch with nowhere to sit on each route, and shows where the toilets are.

Bench maps show dots. Route planners show the fastest way. Rest Stop answers a different question: *"Given how far I can walk before I need to sit, which route can I manage?"*

## How it works

1. Type a start and a destination, and choose how far you can walk before you need a seat (100, 200, 400 or 800 m, shown in metres or feet).
2. Rest Stop gets up to three walking routes from openrouteservice, then asks OpenStreetMap (through the Overpass API) for benches, bus stops and shelters that have a seat, and public toilets, within 25 m of each route.
3. For each route it works out the distance, a gentle walking time (3 km/h), the number of seats and toilets, and **the longest stretch between seats**. The start and the destination count as rest points.
4. It recommends the route with the shortest longest stretch and says plainly whether that fits your limit. If no route fits, it says so kindly and shows the nearest bus stop to your start as plan B.

The result has a card and a strip for each route, a map, a seat-by-seat list, a share link that reopens the same walk, and a print view. Walks are limited to 5 km. Four example walks (London, Berlin, New York, Vienna) are saved in the repository, so they work without any live service.

## Stack

Vite with plain TypeScript, built to static files, plus one Netlify Function that hides the openrouteservice key.
It has no framework runtime and no server rendering, so it is the most dependable setup on Netlify's free plan, and the first screen stays small and fast.

## Run it locally

```bash
npm install
```

```bash
npm test
```

```bash
npm run dev
```

The examples work in `npm run dev`. Live search needs the Netlify Function. To run that locally, use the Netlify CLI (`npx netlify dev`) with `ORS_API_KEY` in a `.env` file.

## Deploy on Netlify

1. Connect this repository in Netlify. `netlify.toml` already sets the build command (`npm run build`), the publish folder (`dist`) and the functions folder.
2. Get a free key at [openrouteservice.org](https://openrouteservice.org/dev/#/signup).
3. In Netlify, open **Site configuration → Environment variables** and add `ORS_API_KEY` with your key. Then trigger a new deploy.

The key never reaches the browser and is never stored in this repository. See `.env.example` for the variable names.

## Refresh the example walks

```bash
ORS_API_KEY=your-key npm run build:examples
```

This fetches the four walks and saves them in `src/data/examples/`. Commit the changed files.

## Data and limits

- Seats and toilets come from OpenStreetMap, so they are only as complete as the map. When fewer than 2 seats per km are mapped, the app says so.
- Searches are cached in the browser for 7 days, so repeating one is instant.
- The Overpass API is called once per route, with a 10-second timeout and one retry on a second public server.
- Rest Stop does not do turn-by-turn directions, slopes or steps, opening hours, accounts or user-added benches.

## Licences

Map data © OpenStreetMap contributors, available under the Open Database Licence. Routes by openrouteservice.
