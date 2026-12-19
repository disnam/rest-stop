import { isSeat, routeLetter } from '../core/analysis';
import { formatStretch } from '../core/units';
import type { RouteAnalysis, Unit } from '../core/types';
import { esc } from './dom';

const pct = (x: number, total: number) => `${Math.max(0, Math.min(100, (x / total) * 100)).toFixed(2)}%`;

/** A horizontal line from start to end with a mark for every seat and toilet; the longest gap highlighted. */
export function stripHtml(a: RouteAnalysis, _limit: number, unit: Unit): string {
  const total = a.distance || 1;
  const g = a.longestGap;
  const seats = a.stops.filter((s) => isSeat(s.kind));
  const toilets = a.stops.filter((s) => !isSeat(s.kind));
  const label =
    `Route ${routeLetter(a.index)} from start to end: ${a.seats} ${a.seats === 1 ? 'seat' : 'seats'} and ` +
    `${a.toilets} ${a.toilets === 1 ? 'toilet' : 'toilets'}. The longest stretch without a seat is ` +
    `${formatStretch(g.length, unit)}, from ${formatStretch(g.from, unit)} to ${formatStretch(g.to, unit)} along the way.`;
  // Keep the label inside the strip near its band, without spilling off either edge.
  const mid = ((g.from + g.to) / 2 / total) * 100;
  const labelStyle = mid < 30 ? 'left:0;transform:none' : mid > 70 ? 'left:auto;right:0;transform:none' : `left:${mid.toFixed(2)}%`;
  return `
  <div class="strip ${a.fits ? 'ok' : 'long'}" role="img" aria-label="${esc(label)}">
    <div class="strip-gaplabel" style="${labelStyle}">Longest: ${esc(formatStretch(g.length, unit))}</div>
    <div class="strip-track">
      <div class="strip-line"></div>
      <div class="strip-gap" style="left:${pct(g.from, total)};width:${pct(g.length, total)}"></div>
      <div class="strip-end start" style="left:0"></div>
      <div class="strip-end end" style="left:100%"></div>
      ${seats.map((s) => `<div class="mk seat" style="left:${pct(s.at, total)}"></div>`).join('')}
      ${toilets.map((s) => `<div class="mk toilet" style="left:${pct(s.at, total)}"></div>`).join('')}
    </div>
    <div class="strip-ends"><span>Start</span><span>End</span></div>
  </div>`;
}

export function stripLegendHtml(fits: boolean, limit: number, unit: Unit): string {
  return `
  <ul class="legend" aria-label="What the marks mean">
    <li><span class="lg seat" aria-hidden="true"></span> Seat (above the line)</li>
    <li><span class="lg toilet" aria-hidden="true"></span> Toilet (below the line)</li>
    <li><span class="lg gap ${fits ? 'ok' : 'long'}" aria-hidden="true"></span> Longest stretch without a seat</li>
  </ul>
  <p class="muted small">Your limit is ${esc(formatStretch(limit, unit))}.</p>`;
}
