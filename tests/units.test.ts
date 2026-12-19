import { describe, it, expect } from 'vitest';
import { toFeet, formatStretch, formatDistance, limitLabel, formatMinutes, LIMITS } from '../src/core/units';

describe('metres and feet', () => {
  it('converts metres to feet', () => {
    expect(toFeet(100)).toBeCloseTo(328.08, 2);
  });

  it('offers the four limits', () => expect(LIMITS).toEqual([100, 200, 400, 800]));

  it('shows a stretch rounded to 10 in metres or feet', () => {
    expect(formatStretch(143, 'm')).toBe('140 m');
    expect(formatStretch(143, 'ft')).toBe('470 ft');
    expect(formatStretch(3, 'm')).toBe('10 m');
    expect(formatStretch(1234, 'm')).toBe('1,230 m');
  });

  it('shows limits in the chosen unit', () => {
    expect(limitLabel(200, 'm')).toBe('200 m');
    expect(limitLabel(200, 'ft')).toBe('660 ft');
    expect(limitLabel(800, 'ft')).toBe('2,620 ft');
  });

  it('shows whole walks in km or miles once they are long', () => {
    expect(formatDistance(640, 'm')).toBe('640 m');
    expect(formatDistance(1460, 'm')).toBe('1.5 km');
    expect(formatDistance(250, 'ft')).toBe('820 ft');
    expect(formatDistance(1460, 'ft')).toBe('0.9 miles');
    expect(formatDistance(1609.344, 'ft')).toBe('1 mile');
  });

  it('shows minutes and hours', () => {
    expect(formatMinutes(25)).toBe('25 min');
    expect(formatMinutes(90)).toBe('1 hr 30 min');
    expect(formatMinutes(60)).toBe('1 hr');
  });
});
