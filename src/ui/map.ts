import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { isSeat, routeLetter } from '../core/analysis';
import { formatStretch } from '../core/units';
import type { PlanB, RouteAnalysis, Unit, WalkData } from '../core/types';
import { esc } from './dom';

export type MapHandle = { show: (chosen: number, planB?: PlanB | null) => void; destroy: () => void };

const KIND_WORD = { bench: 'Bench', bus_stop: 'Bus stop with a seat', shelter: 'Shelter with a seat', toilet: 'Toilet' } as const;

const pill = (text: string, cls: string) =>
  L.divIcon({ className: '', html: `<span class="map-pill ${cls}">${esc(text)}</span>`, iconSize: undefined, iconAnchor: [0, 0] });

export function createMap(el: HTMLElement, data: WalkData, analyses: RouteAnalysis[], unit: Unit): MapHandle {
  const map = L.map(el, { scrollWheelZoom: false, zoomSnap: 0.5, tap: true } as L.MapOptions);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);

  const routeLayers = data.routes.map((r) =>
    L.polyline(r.coords, { color: '#7a776f', weight: 5, opacity: 0.8, dashArray: '8 10' }).addTo(map),
  );
  let pointLayer = L.layerGroup().addTo(map);

  L.marker([data.from.lat, data.from.lon], { icon: pill('Start', 'start'), keyboard: false }).addTo(map);
  L.marker([data.to.lat, data.to.lon], { icon: pill('End', 'end'), keyboard: false }).addTo(map);

  const all = L.featureGroup(routeLayers);
  map.fitBounds(all.getBounds(), { padding: [30, 30] });

  function show(chosen: number, planB?: PlanB | null) {
    routeLayers.forEach((layer, i) => {
      const on = i === chosen;
      layer.setStyle(on
        ? { color: '#1f4e9e', weight: 8, opacity: 0.95, dashArray: undefined }
        : { color: '#7a776f', weight: 5, opacity: 0.75, dashArray: '8 10' });
      if (on) layer.bringToFront();
      layer.bindTooltip(`Route ${routeLetter(i)}`, { sticky: true });
    });
    pointLayer.remove();
    pointLayer = L.layerGroup().addTo(map);
    const a = analyses[chosen];
    if (a) {
      const g = a.longestGap;
      const r = data.routes[chosen];
      // Highlight the longest stretch on the chosen route.
      const seg = sliceRoute(r.coords, g.from / (a.distance || 1), g.to / (a.distance || 1));
      if (seg.length > 1) {
        L.polyline(seg, { color: a.fits ? '#2e7d46' : '#c77d00', weight: 12, opacity: 0.55 })
          .bindTooltip(`Longest stretch without a seat: ${formatStretch(g.length, unit)}`, { sticky: true })
          .addTo(pointLayer);
      }
      for (const s of a.stops) {
        const seat = isSeat(s.kind);
        const word = KIND_WORD[s.kind] + (s.name ? `: ${s.name}` : '');
        const m = seat
          ? L.circleMarker([s.lat, s.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#1e5631', fillOpacity: 1 })
          : L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: '<span class="map-wc">WC</span>', iconSize: [30, 24], iconAnchor: [15, 12] }), keyboard: false });
        m.bindTooltip(`${esc(word)}, after ${formatStretch(s.at, unit)}`).addTo(pointLayer);
      }
    }
    if (planB) {
      L.marker([planB.lat, planB.lon], { icon: pill(`Bus stop${planB.name ? ': ' + planB.name : ''}`, 'bus'), keyboard: false }).addTo(pointLayer);
    }
  }

  return { show, destroy: () => map.remove() };
}

/** The part of a route between two fractions of its length. */
function sliceRoute(coords: [number, number][], f0: number, f1: number): [number, number][] {
  const d: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    const [a, b] = [coords[i - 1], coords[i]];
    const k = Math.cos((a[0] * Math.PI) / 180);
    d.push(d[i - 1] + Math.hypot(b[0] - a[0], (b[1] - a[1]) * k));
  }
  const total = d[d.length - 1] || 1;
  const t0 = f0 * total, t1 = f1 * total;
  const at = (t: number): [number, number] => {
    let i = d.findIndex((x) => x >= t);
    if (i <= 0) return coords[0];
    const f = (t - d[i - 1]) / (d[i] - d[i - 1] || 1);
    return [coords[i - 1][0] + f * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + f * (coords[i][1] - coords[i - 1][1])];
  };
  const out: [number, number][] = [at(t0)];
  for (let i = 0; i < coords.length; i++) if (d[i] > t0 && d[i] < t1) out.push(coords[i]);
  out.push(at(t1));
  return out;
}
