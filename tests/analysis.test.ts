import { describe, it, expect } from 'vitest';
import {
  CORRIDOR_M, placeStops, longestGap, analyseRoute, recommend, isFewSeats,
  nearestBusStop, checkStraightLine, MAX_WALK_M,
} from '../src/core/analysis';
import type { RouteData } from '../src/core/types';
import { pt, seat, straightRoute } from './helpers';

function route(length: number, points: RouteData['points'], duration = length / 1.4): RouteData {
  return { coords: straightRoute(length), distance: length, duration, points };
}

describe('longest gap', () => {
  it('finds the longest gap with known seats', () => {
    // start 0, seats at 200 and 500, end 1000 → gaps 200, 300, 500
    expect(longestGap([200, 500], 1000)).toEqual({ from: 500, to: 1000, length: 500 });
  });

  it('handles unsorted seat positions', () => {
    expect(longestGap([700, 100, 350], 1000)).toEqual({ from: 350, to: 700, length: 350 });
  });

  it('treats a route with no seats as one long stretch', () => {
    expect(longestGap([], 640)).toEqual({ from: 0, to: 640, length: 640 });
  });

  it('counts the start and destination as rest points', () => {
    // seats at 100 and 900 on a 1000 m route: middle gap 800 is longest; ends are 100 each
    expect(longestGap([100, 900], 1000).length).toBe(800);
    // a single seat in the middle splits the route in two
    expect(longestGap([600], 1000)).toEqual({ from: 0, to: 600, length: 600 });
  });

  it('does not double count a seat at the start or end', () => {
    expect(longestGap([0, 1000], 1000)).toEqual({ from: 0, to: 1000, length: 1000 });
  });

  it('picks the first of two equal gaps', () => {
    expect(longestGap([500], 1000)).toEqual({ from: 0, to: 500, length: 500 });
  });
});

describe('the 25 m corridor', () => {
  it('is 25 metres', () => expect(CORRIDOR_M).toBe(25));

  it('keeps a rest point just inside and drops one just outside', () => {
    const coords = straightRoute(1000);
    const inside = seat(300, 24.5);
    const outside = seat(600, -25.5);
    const stops = placeStops(coords, [inside, outside]);
    expect(stops).toHaveLength(1);
    expect(stops[0].at).toBeCloseTo(300, 0);
  });

  it('keeps a rest point exactly on the line', () => {
    expect(placeStops(straightRoute(1000), [seat(10, 0)])).toHaveLength(1);
  });

  it('returns stops in order along the route', () => {
    const stops = placeStops(straightRoute(1000), [seat(800), seat(100), seat(450, 0, 'toilet')]);
    expect(stops.map((s) => Math.round(s.at))).toEqual([100, 450, 800]);
  });
});

describe('analysing a route', () => {
  it('counts seats and toilets separately, and toilets do not break up a stretch', () => {
    const r = route(1000, [seat(200), seat(500, 5, 'bus_stop', 'Russell Square'), seat(800, 3, 'toilet')]);
    const a = analyseRoute(r, 0, 200);
    expect(a.seats).toBe(2);
    expect(a.toilets).toBe(1);
    expect(Math.round(a.longestGap.length)).toBe(500);
    expect(a.fits).toBe(false);
  });

  it('a route with no seats has its whole length as the longest stretch', () => {
    const a = analyseRoute(route(350, []), 0, 400);
    expect(a.seats).toBe(0);
    expect(Math.round(a.longestGap.length)).toBe(350);
    expect(a.fits).toBe(true);
  });

  it('works out a gentle walking time of 3 km/h', () => {
    expect(analyseRoute(route(1500, []), 0, 200).walkMinutes).toBe(30);
  });

  it('merges seats that are at the same spot', () => {
    const a = analyseRoute(route(1000, [seat(400), seat(400, 2)]), 0, 200);
    expect(a.seats).toBe(2);
    expect(Math.round(a.longestGap.length)).toBe(600);
  });
});

describe('recommendation', () => {
  const three: RouteData[] = [
    route(1200, [seat(300), seat(900)]),                    // longest 600
    route(1400, [seat(150), seat(330), seat(500), seat(700), seat(880), seat(1050), seat(1250)]), // longest 200
    route(1100, [seat(550)]),                               // longest 550
  ];

  it('picks the route with the shortest longest stretch', () => {
    const v = recommend(three.map((r, i) => analyseRoute(r, i, 200)), 200, 'm');
    expect(v.best).toBe(1);
  });

  it('says plainly when it fits', () => {
    const v = recommend(three.map((r, i) => analyseRoute(r, i, 400)), 400, 'm');
    expect(v.anyFits).toBe(true);
    expect(v.detail).toBe('Every stretch is under 400 m.');
  });

  it('says plainly when one stretch does not fit', () => {
    // seats at 200 and 400 on a 740 m route: gaps 200, 200, 340
    const r = [route(740, [seat(200), seat(400)])];
    const v = recommend(r.map((x, i) => analyseRoute(x, i, 200)), 200, 'm');
    expect(v.anyFits).toBe(false);
    expect(v.detail).toBe('One stretch is 340 m, longer than your 200 m.');
  });

  it('says plainly when several stretches do not fit', () => {
    const v = recommend(three.map((r, i) => analyseRoute(r, i, 100)), 100, 'm');
    expect(v.anyFits).toBe(false);
    expect(v.best).toBe(1);
    expect(v.detail).toBe('The longest stretch is 200 m, longer than your 100 m.');
  });

  it('speaks feet when feet are chosen', () => {
    const r = [route(740, [seat(200), seat(400)])];
    const v = recommend(r.map((x, i) => analyseRoute(x, i, 200)), 200, 'ft');
    expect(v.detail).toBe('One stretch is 1,120 ft, longer than your 660 ft.');
  });

  it('breaks a tie with the shorter route', () => {
    const tie = [route(1200, [seat(600)]), route(1100, [seat(500)]), route(1300, [seat(650)])];
    // longest: 600, 600, 650
    const v = recommend(tie.map((r, i) => analyseRoute(r, i, 800)), 800, 'm');
    expect(v.best).toBe(1);
  });

  it('flags when few seats are mapped', () => {
    expect(isFewSeats([analyseRoute(route(2000, [seat(1000)]), 0, 200)])).toBe(true);
    expect(isFewSeats([analyseRoute(route(1000, [seat(300), seat(600)]), 0, 200)])).toBe(false);
  });
});

describe('plan B and limits', () => {
  it('finds the nearest bus stop to the start', () => {
    const [lat, lon] = pt(0);
    const stops = [seat(400, 0, 'bus_stop', 'Far'), seat(90, 40, 'bus_stop', 'Near'), seat(250, 0, 'bus_stop', 'Mid')];
    const b = nearestBusStop({ lat, lon }, stops);
    expect(b?.name).toBe('Near');
    expect(b?.distance).toBeCloseTo(Math.hypot(90, 40), 0);
  });

  it('returns null with no bus stops', () => {
    expect(nearestBusStop({ lat: 0, lon: 0 }, [])).toBeNull();
  });

  it('refuses walks over 5 km', () => {
    expect(MAX_WALK_M).toBe(5000);
    const [aLat, aLon] = pt(0);
    const [bLat, bLon] = pt(5200);
    const [cLat, cLon] = pt(4800);
    expect(checkStraightLine({ lat: aLat, lon: aLon }, { lat: bLat, lon: bLon })).toBe('too_far');
    expect(checkStraightLine({ lat: aLat, lon: aLon }, { lat: cLat, lon: cLon })).toBe('ok');
    expect(checkStraightLine({ lat: aLat, lon: aLon }, { lat: aLat, lon: aLon })).toBe('same_place');
  });
});
