import type { Unit } from './types';

export const M_PER_FT = 0.3048;
export const M_PER_MILE = 1609.344;
export const LIMITS = [100, 200, 400, 800] as const;
export const DEFAULT_LIMIT = 200;

const nf = new Intl.NumberFormat('en-GB');

export const toFeet = (m: number) => m / M_PER_FT;

const round10 = (x: number) => Math.max(10, Math.round(x / 10) * 10);

/** A stretch or position, always in m or ft, rounded to 10. */
export function formatStretch(m: number, unit: Unit): string {
  return unit === 'ft' ? `${nf.format(round10(toFeet(m)))} ft` : `${nf.format(round10(m))} m`;
}

export const limitLabel = (m: number, unit: Unit) => formatStretch(m, unit);

const oneDecimal = (x: number) => {
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

/** A whole walk: m or ft when short, km or miles when long. */
export function formatDistance(m: number, unit: Unit): string {
  if (unit === 'ft') {
    const ft = toFeet(m);
    if (ft < 1000) return `${nf.format(round10(ft))} ft`;
    const mi = oneDecimal(m / M_PER_MILE);
    return `${mi} ${mi === '1' ? 'mile' : 'miles'}`;
  }
  if (m < 1000) return `${nf.format(round10(m))} m`;
  return `${oneDecimal(m / 1000)} km`;
}

export function formatMinutes(min: number): string {
  const m = Math.max(1, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} hr ${rest} min` : `${h} hr`;
}
