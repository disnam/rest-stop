import { describe, it, expect, vi } from 'vitest';
// @ts-expect-error plain JS module
import { createHandler } from '../netlify/functions/ors.mjs';

const KEY = 'secret-key-5b3ce3597851110001cf6248abcdef';

function req(path: string, init?: RequestInit) {
  return new Request('https://reststop.example' + path, init);
}
const routeBody = JSON.stringify({ from: [51.5308, -0.1238], to: [51.5194, -0.127] });

async function everything(res: Response) {
  const text = await res.text();
  const headers = JSON.stringify([...res.headers.entries()]);
  return text + headers;
}

describe('openrouteservice proxy', () => {
  it('adds the key upstream but never returns it', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ features: [] }), { status: 200 }));
    const handler = createHandler({ fetch: fetchMock, getKey: () => KEY });
    const res = await handler(req('/api/ors?op=route', { method: 'POST', body: routeBody }));
    expect(res.status).toBe(200);
    const call = (fetchMock.mock.calls[0] as unknown) as [string, RequestInit];
    expect(JSON.stringify(call[1].headers)).toContain(KEY);
    expect(await everything(res)).not.toContain(KEY);
  });

  it('scrubs the key when the upstream error echoes it', async () => {
    const fetchMock = vi.fn(async () => new Response(`Invalid key ${KEY} for https://api.openrouteservice.org/?api_key=${KEY}`, { status: 403 }));
    const handler = createHandler({ fetch: fetchMock, getKey: () => KEY });
    const res = await handler(req('/api/ors?op=geocode&text=Kings%20Cross'));
    expect(res.status).toBe(502);
    expect(await everything(res)).not.toContain(KEY);
  });

  it('does not leak the key when the network fails', async () => {
    const fetchMock = vi.fn(async () => { throw new Error(`connect failed with ${KEY}`); });
    const handler = createHandler({ fetch: fetchMock, getKey: () => KEY });
    const res = await handler(req('/api/ors?op=geocode&text=Berlin'));
    expect(res.status).toBe(502);
    expect(await everything(res)).not.toContain(KEY);
  });

  it('answers clearly when the key is not set', async () => {
    const fetchMock = vi.fn();
    const handler = createHandler({ fetch: fetchMock, getKey: () => undefined });
    const res = await handler(req('/api/ors?op=geocode&text=Berlin'));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('not_configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses unknown operations and bad input without calling upstream', async () => {
    const fetchMock = vi.fn();
    const handler = createHandler({ fetch: fetchMock, getKey: () => KEY });
    expect((await handler(req('/api/ors?op=key'))).status).toBe(400);
    expect((await handler(req('/api/ors?op=geocode&text='))).status).toBe(400);
    expect((await handler(req('/api/ors?op=route', { method: 'POST', body: '{"from":[999,0],"to":[0,0]}' }))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses walks over 5 km before calling upstream', async () => {
    const fetchMock = vi.fn();
    const handler = createHandler({ fetch: fetchMock, getKey: () => KEY });
    const far = JSON.stringify({ from: [51.5308, -0.1238], to: [51.48, -0.0] });
    const res = await handler(req('/api/ors?op=route', { method: 'POST', body: far }));
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe('too_far');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks openrouteservice for three alternative walking routes', async () => {
    const fetchMock = vi.fn(async () => new Response('{"features":[]}', { status: 200 }));
    const handler = createHandler({ fetch: fetchMock, getKey: () => KEY });
    await handler(req('/api/ors?op=route', { method: 'POST', body: routeBody }));
    const [url, init] = (fetchMock.mock.calls[0] as unknown) as [string, RequestInit];
    expect(url).toContain('/v2/directions/foot-walking/geojson');
    const body = JSON.parse(String(init.body));
    expect(body.alternative_routes.target_count).toBe(3);
    expect(body.coordinates).toEqual([[-0.1238, 51.5308], [-0.127, 51.5194]]);
  });
});
