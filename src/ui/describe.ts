import { isSeat } from '../core/analysis';
import { formatDistance, formatStretch } from '../core/units';
import type { Place, RouteAnalysis, Stop, Unit } from '../core/types';
import { esc } from './dom';

function stopSentence(s: Stop, count: number, unit: Unit): string {
  const at = s.at < 10 ? 'at the start' : `after ${formatStretch(s.at, unit)}`;
  const name = s.name ? ` (${s.name})` : '';
  if (s.kind === 'toilet') return `Toilet ${at}${name}.`;
  const what = count > 1 ? `Seats ${at}` : `Seat ${at}`;
  if (s.kind === 'bus_stop') return `${what}, at the bus stop${name}.`;
  if (s.kind === 'shelter') return `${what}, in a shelter${name}.`;
  return count > 1 ? `${what}: ${count} benches${name}.` : `${what}, a bench${name}.`;
}

/** The written list for one route: every seat and toilet in order, with the long stretch called out. */
export function stepsHtml(a: RouteAnalysis, from: Place, to: Place, limit: number, unit: Unit): string {
  // Group stops of the same kind within 15 m into one line.
  const groups: { stop: Stop; count: number; lastAt: number }[] = [];
  for (const s of a.stops) {
    const last = groups[groups.length - 1];
    if (last && last.stop.kind === s.kind && s.at - last.stop.at < 15) { last.count++; last.lastAt = s.at; }
    else groups.push({ stop: s, count: 1, lastAt: s.at });
  }
  const items: string[] = [];
  items.push(`<li class="step start"><strong>Start:</strong> ${esc(from.label)}</li>`);
  const warn = (len: number) =>
    `<li class="step stretch ${len > limit ? 'long' : 'ok'}">Next comes the longest stretch: <strong>${esc(formatStretch(len, unit))}</strong> with no seat${len > limit ? `, longer than your ${esc(formatStretch(limit, unit))}` : ''}.</li>`;
  const g = a.longestGap;
  let warned = false;
  if (g.from < 1) { items.push(warn(g.length)); warned = true; }
  for (const { stop, count, lastAt } of groups) {
    items.push(`<li class="step ${isSeat(stop.kind) ? 'seat' : 'toilet'}">${esc(stopSentence(stop, count, unit))}</li>`);
    if (!warned && isSeat(stop.kind) && Math.abs(lastAt - g.from) < 1) { items.push(warn(g.length)); warned = true; }
  }
  if (!warned) items.push(warn(g.length));
  items.push(`<li class="step end"><strong>Arrive after ${esc(formatDistance(a.distance, unit))}:</strong> ${esc(to.label)}</li>`);
  return `<ol class="steps">${items.join('')}</ol>`;
}
