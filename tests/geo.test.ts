import { describe, it, expect } from 'vitest';
import { haversine, routeLength, locateOnRoute } from '../src/core/geo';
import { pt, straightRoute } from './helpers';

describe('distance maths', () => {
  it('measures a known distance with haversine', () => {
    const [aLat, aLon] = pt(0);
    const [bLat, bLon] = pt(1000);
    expect(haversine({ lat: aLat, lon: aLon }, { lat: bLat, lon: bLon })).toBeCloseTo(1000, 3);
  });

  it('measures the length of a route made of several segments', () => {
    expect(routeLength(straightRoute(1234, 7))).toBeCloseTo(1234, 1);
  });

  it('measures an L-shaped route', () => {
    const route: [number, number][] = [pt(0), pt(300), pt(300, 400)];
    expect(routeLength(route)).toBeCloseTo(700, 0);
  });

  it('finds how far along the route a point is and how far off it', () => {
    const [lat, lon] = pt(420, 10);
    const r = locateOnRoute({ lat, lon }, straightRoute(1000));
    expect(r.along).toBeCloseTo(420, 0);
    expect(r.offset).toBeCloseTo(10, 0);
  });

  it('measures position along the second leg of an L-shaped route', () => {
    const route: [number, number][] = [pt(0), pt(300), pt(300, 400)];
    const [lat, lon] = pt(305, 100);
    const r = locateOnRoute({ lat, lon }, route);
    expect(r.along).toBeCloseTo(400, 0);
    expect(r.offset).toBeCloseTo(5, 0);
  });

  it('clamps points beyond the ends of the route', () => {
    const [lat, lon] = pt(-30, 0);
    const r = locateOnRoute({ lat, lon }, straightRoute(1000));
    expect(r.along).toBeCloseTo(0, 3);
    expect(r.offset).toBeCloseTo(30, 0);
  });
});
