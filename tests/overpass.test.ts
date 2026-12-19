import { describe, it, expect, vi } from 'vitest';
import { buildCorridorQuery, classify, parseElements, fetchOverpass, OVERPASS_SERVERS } from '../src/services/overpass';
import { straightRoute } from './helpers';

describe('Overpass', () => {
  it('builds one corridor query with a 10 second timeout', () => {
    const q = buildCorridorQuery(straightRoute(1000, 50));
    expect(q).toContain('[timeout:10]');
    expect(q).toMatch(/around:\d+,/);
    expect(q).toContain('"amenity"="bench"');
    expect(q).toContain('"amenity"="toilets"');
    expect(q).toContain('["bench"="yes"]');
    expect(q).toContain('out center tags;');
  });

  it('keeps the query small for long routes', () => {
    const q = buildCorridorQuery(straightRoute(5000, 2000));
    expect(q.length).toBeLessThan(12000);
  });

  it('classifies OpenStreetMap tags', () => {
    expect(classify({ amenity: 'bench' })).toBe('bench');
    expect(classify({ highway: 'bus_stop', bench: 'yes' })).toBe('bus_stop');
    expect(classify({ highway: 'bus_stop' })).toBeNull();
    expect(classify({ highway: 'bus_stop', bench: 'no' })).toBeNull();
    expect(classify({ public_transport: 'platform', bench: 'yes', bus: 'yes' })).toBe('bus_stop');
    expect(classify({ amenity: 'shelter', bench: 'yes' })).toBe('shelter');
    expect(classify({ amenity: 'shelter' })).toBeNull();
    expect(classify({ amenity: 'toilets' })).toBe('toilet');
    expect(classify({ amenity: 'toilets', access: 'private' })).toBeNull();
    expect(classify({ amenity: 'toilets', access: 'customers' })).toBeNull();
    expect(classify({ shop: 'bakery' })).toBeNull();
  });

  it('parses nodes and ways (using their centre)', () => {
    const pts = parseElements([
      { type: 'node', id: 1, lat: 51.5, lon: -0.1, tags: { amenity: 'bench' } },
      { type: 'way', id: 2, center: { lat: 51.6, lon: -0.2 }, tags: { amenity: 'toilets', name: 'Euston Square WC' } },
      { type: 'node', id: 3, lat: 51.5, lon: -0.1, tags: { highway: 'bus_stop' } },
    ]);
    expect(pts).toEqual([
      { id: 'node/1', kind: 'bench', lat: 51.5, lon: -0.1 },
      { id: 'way/2', kind: 'toilet', lat: 51.6, lon: -0.2, name: 'Euston Square WC' },
    ]);
  });

  it('retries once on the second server', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('busy', { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ elements: [] }), { status: 200 }));
    const out = await fetchOverpass('[out:json];', { fetch: fetchMock, timeoutMs: 1000 });
    expect(out).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toBe(OVERPASS_SERVERS[0]);
    expect(String(fetchMock.mock.calls[1][0])).toBe(OVERPASS_SERVERS[1]);
  });

  it('gives a clear error when both servers fail', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(fetchOverpass('[out:json];', { fetch: fetchMock, timeoutMs: 1000 }))
      .rejects.toMatchObject({ code: 'seats_unavailable' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up on a server after the timeout', async () => {
    const hang = (_u: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
    const fetchMock = vi.fn(hang);
    const t0 = Date.now();
    await expect(fetchOverpass('[out:json];', { fetch: fetchMock, timeoutMs: 50 })).rejects.toMatchObject({ code: 'seats_unavailable' });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
