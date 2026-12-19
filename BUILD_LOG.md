# Build log

One line per step.

- Wrote PLAN.md: stack, screens, data shapes, test list and commit plan.
- Scaffolded Vite + TypeScript + Vitest, netlify.toml (build: npm run build, publish: dist), .env.example and .gitignore.
- Wrote failing tests first: geometry, longest gap, 25 m corridor, units, recommendation, share link, proxy key safety, Overpass.
- Geometry (haversine, position along a route, simplify) and longest-gap logic with the 25 m corridor; tests pass.
- Route analysis and recommendation wording (fits / one stretch too long), few-seats flag, plan B and 5 km check.
- Share link: app state in the URL hash (walk or example, limit, unit, chosen route) with safe fallbacks.
- Netlify Function proxy for openrouteservice routes and place search; key read from ORS_API_KEY, never echoed (tests cover success, echoed errors, network failure, missing key).
- Overpass client: one corridor query per route, 10 s timeout, one retry on a second server, tag classification.
- Live search pipeline (place search, routes, seats per route, plan B) with a 7-day browser cache.
- Example builder script (npm run build:examples) that saves the four walks to src/data/examples/ via the same proxy code and Overpass client.
- Home screen: one sentence, three inputs (limit choices, metres/feet), four example buttons and a live London preview.
- Result strips: start-to-end line with seat and toilet marks and the longest gap highlighted; written seat-by-seat list.
- Leaflet map (bundled, lazy-loaded) with OSM tiles and attribution: chosen route, other routes, seats, toilets, longest stretch, plan B.
- Calm, large-type styles: soft green and amber, 58 px buttons, print view, 360 px layout.
- Tested in a browser with faked services: search, ambiguous place, not found, empty form, function missing, seat service down, share link reopens from cache, keyboard. Fixed home links doing nothing on problem screens.
- README: what it does, stack choice in two lines, local run, Netlify steps, refreshing examples.
- Final checks: 54 tests pass, production build passes. Example data files still to be generated with npm run build:examples (services blocked from the build environment).
