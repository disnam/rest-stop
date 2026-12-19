// Fetches the four example walks once and saves them in src/data/examples/<id>.json,
// so the examples in the app never depend on a live server.
//
//   ORS_API_KEY=your-key npm run build:examples          (all four)
//   ORS_API_KEY=your-key npm run build:examples london   (just one)
//
// The key can also be put in a local .env file (never committed).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error plain JS module
import { createHandler } from '../netlify/functions/ors.mjs';
import { buildBusStopQuery, buildCorridorQuery, fetchOverpass, parseElements } from '../src/services/overpass';
import { nearestBusStop, placeStops } from '../src/core/analysis';
import type { RouteData, WalkData } from '../src/core/types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'src/data/examples');

function readKey(): string | undefined {
  if (process.env.ORS_API_KEY) return process.env.ORS_API_KEY;
  const envFile = join(root, '.env');
  if (!existsSync(envFile)) return undefined;
  const m = /^ORS_API_KEY=(.*)$/m.exec(readFileSync(envFile, 'utf8'));
  return m?.[1].trim().replace(/^["']|["']$/g, '') || undefined;
}

async function useProxyIfSet() {
  if (!process.env.HTTPS_PROXY && !process.env.https_proxy) return;
  const { EnvHttpProxyAgent, setGlobalDispatcher } = await import('undici');
  setGlobalDispatcher(new EnvHttpProxyAgent());
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await useProxyIfSet();
  const key = readKey();
  if (!key) {
    console.error('ORS_API_KEY is not set. Get a free key at https://openrouteservice.org and run:\n  ORS_API_KEY=your-key npm run build:examples');
    process.exit(1);
  }
  const ors = createHandler({ fetch: globalThis.fetch, getKey: () => key });
  const walks = JSON.parse(readFileSync(join(root, 'src/data/examples.json'), 'utf8')) as Array<{
    id: string; from: WalkData['from']; to: WalkData['to'];
  }>;
  const only = process.argv.slice(2);
  mkdirSync(outDir, { recursive: true });

  for (const w of walks) {
    if (only.length && !only.includes(w.id)) continue;
    console.log(`\n${w.id}: ${w.from.label} → ${w.to.label}`);
    const res: Response = await ors(new Request('http://local/api/ors?op=route', {
      method: 'POST',
      body: JSON.stringify({ from: [w.from.lat, w.from.lon], to: [w.to.lat, w.to.lon] }),
    }));
    const body = await res.json();
    if (!res.ok) throw new Error(`Routes failed for ${w.id}: ${body.error}`);
    const routes: RouteData[] = [];
    for (const [i, r] of (body.routes as Omit<RouteData, 'points'>[]).entries()) {
      const elements = await fetchOverpass(buildCorridorQuery(r.coords), { timeoutMs: 25_000 });
      const all = parseElements(elements);
      // keep only what the app will use (within 25 m), so the files stay small
      const near = new Set(placeStops(r.coords, all).map((s) => s.id));
      const points = all.filter((p) => near.has(p.id));
      console.log(`  route ${i + 1}: ${r.distance} m, ${points.length} rest points`);
      routes.push({ ...r, points });
      await sleep(1500); // be polite to the public Overpass servers
    }
    const stops = parseElements(await fetchOverpass(buildBusStopQuery(w.from), { timeoutMs: 25_000 }), 'bus_stop');
    const planB = nearestBusStop(w.from, stops);
    const data: WalkData = { from: w.from, to: w.to, routes, planB, fetchedAt: new Date().toISOString() };
    writeFileSync(join(outDir, `${w.id}.json`), JSON.stringify(data) + '\n');
    console.log(`  saved src/data/examples/${w.id}.json`);
    await sleep(1500);
  }
}

main().catch((e) => {
  console.error(String(e?.message ?? e));
  process.exit(1);
});
