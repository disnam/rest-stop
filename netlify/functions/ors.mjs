// Netlify Function: a small proxy to openrouteservice so the API key never reaches the browser.
// The key is read from the ORS_API_KEY environment variable (set it in Netlify, never in the repo).
//
//   POST /api/ors?op=route     body: {"from":[lat,lon],"to":[lat,lon]}
//   GET  /api/ors?op=geocode&text=...&lat=..&lon=..   (lat/lon optional: search near this point)

const ORS = 'https://api.openrouteservice.org';
const MAX_WALK_M = 5000;
const UPSTREAM_TIMEOUT_MS = 8000;

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}

function haversine(a, b) {
  const R = 6371008.8, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

const isLatLon = (p) =>
  Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === 'number' && Number.isFinite(x)) &&
  Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

const r6 = (x) => Math.round(x * 1e6) / 1e6;

/** Maps an upstream failure to a plain error code. Never passes upstream text through. */
async function upstreamError(res) {
  let code = 'upstream';
  if (res.status === 429) code = 'busy';
  else if (res.status === 401 || res.status === 403) code = 'key_rejected';
  else {
    try {
      const body = await res.json();
      const c = body && body.error && body.error.code;
      // 2009/2010: no route / point not near a path; 2004: route too long
      if (c === 2009 || c === 2010) code = 'no_route';
      if (c === 2004) code = 'too_far';
    } catch { /* ignore */ }
  }
  return json({ error: code }, 502);
}

export function createHandler({ fetch, getKey }) {
  async function call(url, init) {
    return fetch(url, { ...init, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
  }

  async function route(req, key) {
    if (req.method !== 'POST') return json({ error: 'bad_request' }, 405);
    let body;
    try {
      const text = await req.text();
      if (text.length > 2000) return json({ error: 'bad_request' }, 400);
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad_request' }, 400);
    }
    const { from, to } = body || {};
    if (!isLatLon(from) || !isLatLon(to)) return json({ error: 'bad_request' }, 400);
    if (haversine(from, to) > MAX_WALK_M) return json({ error: 'too_far' }, 422);

    const res = await call(`${ORS}/v2/directions/foot-walking/geojson`, {
      method: 'POST',
      headers: {
        Authorization: key,
        'Content-Type': 'application/json',
        Accept: 'application/geo+json, application/json',
      },
      body: JSON.stringify({
        coordinates: [[from[1], from[0]], [to[1], to[0]]],
        alternative_routes: { target_count: 3, share_factor: 0.6, weight_factor: 1.6 },
        instructions: false,
        elevation: false,
      }),
    });
    if (!res.ok) return upstreamError(res);
    const data = await res.json();
    const routes = (data.features || []).slice(0, 3).map((f) => ({
      coords: (f.geometry?.coordinates || []).map((c) => [r6(c[1]), r6(c[0])]),
      distance: Math.round(f.properties?.summary?.distance ?? 0),
      duration: Math.round(f.properties?.summary?.duration ?? 0),
    })).filter((r) => r.coords.length >= 2);
    return json({ routes });
  }

  async function geocode(req, key) {
    const u = new URL(req.url);
    const text = (u.searchParams.get('text') || '').trim();
    if (!text || text.length > 200) return json({ error: 'bad_request' }, 400);
    const q = new URLSearchParams({ text, size: '5' });
    const lat = Number(u.searchParams.get('lat'));
    const lon = Number(u.searchParams.get('lon'));
    if (u.searchParams.has('lat') && isLatLon([lat, lon])) {
      q.set('focus.point.lat', String(lat));
      q.set('focus.point.lon', String(lon));
    }
    const res = await call(`${ORS}/geocode/search?${q}`, {
      headers: { Authorization: key, Accept: 'application/json' },
    });
    if (!res.ok) return upstreamError(res);
    const data = await res.json();
    const places = (data.features || []).map((f) => ({
      label: String(f.properties?.label || f.properties?.name || '').slice(0, 200),
      lat: r6(f.geometry?.coordinates?.[1]),
      lon: r6(f.geometry?.coordinates?.[0]),
    })).filter((p) => p.label && isLatLon([p.lat, p.lon]));
    return json({ places }, 200, { 'cache-control': 'public, max-age=86400' });
  }

  return async function handler(req) {
    const op = new URL(req.url).searchParams.get('op');
    if (op !== 'route' && op !== 'geocode') return json({ error: 'bad_request' }, 400);
    const key = getKey();
    if (!key) return json({ error: 'not_configured' }, 503);
    try {
      const res = op === 'route' ? await route(req, key) : await geocode(req, key);
      return res;
    } catch (e) {
      const timedOut = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
      return json({ error: timedOut ? 'timeout' : 'upstream' }, 502);
    }
  };
}

export default createHandler({
  fetch: (...args) => globalThis.fetch(...args),
  getKey: () => process.env.ORS_API_KEY,
});

export const config = { path: '/api/ors' };
