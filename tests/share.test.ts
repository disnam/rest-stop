import { describe, it, expect } from 'vitest';
import { encodeState, decodeState, type AppState } from '../src/core/share';

describe('share link', () => {
  it('round-trips a live walk', () => {
    const s: AppState = {
      view: 'walk',
      from: { lat: 51.53081, lon: -0.12385, label: "King's Cross & St Pancras, London" },
      to: { lat: 51.51943, lon: -0.12696, label: 'British Museum, Great Russell St' },
      limit: 400, unit: 'ft', route: 2,
    };
    expect(decodeState(encodeState(s))).toEqual(s);
  });

  it('round-trips an example', () => {
    const s: AppState = { view: 'example', id: 'vienna', limit: 100, unit: 'm', route: 0 };
    expect(decodeState(encodeState(s))).toEqual(s);
  });

  it('survives a full URL being pasted', () => {
    const s: AppState = { view: 'example', id: 'berlin', limit: 200, unit: 'm', route: 1 };
    expect(decodeState('https://example.org/' + encodeState(s))).toEqual(s);
  });

  it('falls back to safe values for a damaged link', () => {
    expect(decodeState('#/walk?from=abc&to=1,2,x')).toBeNull();
    expect(decodeState('#/example/london?limit=9999&unit=zz')).toEqual({
      view: 'example', id: 'london', limit: 200, unit: 'm', route: null,
    });
    expect(decodeState('#/example/atlantis')).toBeNull();
    expect(decodeState('')).toBeNull();
  });
});
