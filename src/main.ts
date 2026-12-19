import './styles.css';
import { analyseRoute, MAX_WALK_M, recommend, routeLetter } from './core/analysis';
import { decodeState, encodeState, type AppState } from './core/share';
import type { Place, PlanB, RouteAnalysis, Unit, Verdict, WalkData } from './core/types';
import { DEFAULT_LIMIT, formatDistance, formatMinutes, formatStretch, LIMITS } from './core/units';
import { EXAMPLES, exampleNow, loadExample } from './examples';
import { AppError, asAppError } from './services/errors';
import { geocode, getPlanB, getWalk, isAmbiguous } from './services/walk';
import { $, $$, esc, icon } from './ui/dom';
import { stepsHtml } from './ui/describe';
import type { MapHandle } from './ui/map';
import { stripHtml, stripLegendHtml } from './ui/strip';

const main = document.getElementById('main')!;

/** What the person typed on the home screen, kept so "Change" brings it back. */
const form = {
  from: '',
  to: '',
  limit: DEFAULT_LIMIT,
  unit: (localStorage.getItem('rs:unit') === 'ft' ? 'ft' : 'm') as Unit,
};

let current: AbortController | null = null;
let mapHandle: MapHandle | null = null;
let slowTimer: number | undefined;
let focusLimit = false;

function setScreen(html: string, focus = true) {
  mapHandle?.destroy();
  mapHandle = null;
  window.clearTimeout(slowTimer);
  main.innerHTML = html;
  if (focus) {
    const h = $<HTMLElement>('h1', main);
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }
}

const go = (hash: string) => {
  if (location.hash === hash) void route();
  else location.hash = hash;
};

/* ---------------------------------------------------------------- Home */

function limitOptions(unit: Unit, selected: number) {
  return LIMITS.map(
    (m) => `
    <label class="choice">
      <input type="radio" name="limit" value="${m}" ${m === selected ? 'checked' : ''} />
      <span>${esc(formatStretch(m, unit))}</span>
    </label>`,
  ).join('');
}

function previewHtml(): string {
  const ex = EXAMPLES[0];
  const data = exampleNow(ex.id);
  if (!data || !data.routes.length) return '';
  const analyses = data.routes.map((r, i) => analyseRoute(r, i, form.limit));
  const v = recommend(analyses, form.limit, form.unit);
  const a = analyses[v.best];
  return `
  <section class="preview" aria-labelledby="preview-h">
    <h2 id="preview-h">What you get</h2>
    <a class="card preview-card ${a.fits ? 'ok' : 'long'}" href="${esc(encodeState({ view: 'example', id: ex.id, limit: form.limit, unit: form.unit, route: null }))}">
      <span class="eyebrow">${esc(ex.city)}: ${esc(ex.title)}</span>
      <span class="headline">Longest stretch without a seat: <strong>${esc(formatStretch(a.longestGap.length, form.unit))}</strong></span>
      ${stripHtml(a, form.limit, form.unit)}
      <span class="facts-line">${esc(formatDistance(a.distance, form.unit))} · about ${esc(formatMinutes(a.walkMinutes))} · ${a.seats} ${a.seats === 1 ? 'seat' : 'seats'} · ${a.toilets} ${a.toilets === 1 ? 'toilet' : 'toilets'}</span>
      <span class="link-like">See this walk in full</span>
    </a>
  </section>`;
}

function renderHome() {
  document.title = 'Rest Stop: find a walk with somewhere to sit';
  setScreen(`
  <section class="home">
    <h1>Find the walk you can manage, with a seat when you need one.</h1>
    <form id="plan" class="plan" novalidate>
      <div class="field">
        <label for="from">Where are you starting?</label>
        <input id="from" name="from" type="text" autocomplete="street-address" placeholder="For example: King's Cross Station, London" value="${esc(form.from)}" required />
      </div>
      <div class="field">
        <label for="to">Where are you going?</label>
        <input id="to" name="to" type="text" autocomplete="off" placeholder="For example: British Museum, London" value="${esc(form.to)}" required />
      </div>
      <fieldset class="field">
        <legend>How far can you walk before you need a seat?</legend>
        <div class="choices" id="limits">${limitOptions(form.unit, form.limit)}</div>
      </fieldset>
      <fieldset class="field">
        <legend>Show distances in</legend>
        <div class="choices two">
          <label class="choice"><input type="radio" name="unit" value="m" ${form.unit === 'm' ? 'checked' : ''} /><span>Metres</span></label>
          <label class="choice"><input type="radio" name="unit" value="ft" ${form.unit === 'ft' ? 'checked' : ''} /><span>Feet</span></label>
        </div>
      </fieldset>
      <p id="form-msg" class="form-msg" role="alert"></p>
      <button class="btn primary big" type="submit">Find my walk</button>
    </form>

    <section class="examples" aria-labelledby="ex-h">
      <h2 id="ex-h">Or try an example</h2>
      <p class="muted">These open straight away, using the limit you chose above.</p>
      <div class="example-grid">
        ${EXAMPLES.map((e) => `
          <button type="button" class="btn example" data-example="${esc(e.id)}">
            <strong>${esc(e.city)}</strong>
            <span>${esc(e.title)}</span>
          </button>`).join('')}
      </div>
    </section>
    <div id="preview">${previewHtml()}</div>
  </section>`, false);

  if (focusLimit) {
    focusLimit = false;
    $<HTMLInputElement>('#limits input:checked')?.focus();
  }
  const f = $<HTMLFormElement>('#plan')!;
  f.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.name === 'limit') form.limit = Number(t.value);
    if (t.name === 'unit') {
      form.unit = t.value as Unit;
      localStorage.setItem('rs:unit', form.unit);
      $('#limits')!.innerHTML = limitOptions(form.unit, form.limit);
    }
    if (t.name === 'limit' || t.name === 'unit') $('#preview')!.innerHTML = previewHtml();
  });
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    form.from = ($<HTMLInputElement>('#from')!).value.trim();
    form.to = ($<HTMLInputElement>('#to')!).value.trim();
    const msg = $('#form-msg')!;
    if (!form.from || !form.to) {
      msg.textContent = !form.from ? 'Please type where you are starting.' : 'Please type where you are going.';
      ($<HTMLInputElement>(!form.from ? '#from' : '#to')!).focus();
      return;
    }
    void startSearch();
  });
  $$<HTMLButtonElement>('[data-example]').forEach((b) =>
    b.addEventListener('click', () =>
      go(encodeState({ view: 'example', id: b.dataset.example!, limit: form.limit, unit: form.unit, route: null })),
    ),
  );
}

/* ------------------------------------------------------- Place search */

let chosen: { from?: Place; to?: Place } = {};

async function startSearch() {
  chosen = {};
  current?.abort();
  current = new AbortController();
  const signal = current.signal;
  showWorking('Finding the places…');
  try {
    const fromList = await geocode(form.from, undefined, signal);
    if (!fromList.length) throw new AppError('not_found', form.from);
    if (isAmbiguous(fromList)) return choosePlace('from', fromList);
    chosen.from = fromList[0];
    await continueSearch(signal);
  } catch (e) {
    showProblem(asAppError(e));
  }
}

async function continueSearch(signal: AbortSignal) {
  if (!chosen.to) {
    showWorking('Finding the places…');
    const toList = await geocode(form.to, chosen.from, signal);
    if (!toList.length) throw new AppError('not_found', form.to);
    if (isAmbiguous(toList)) return choosePlace('to', toList);
    chosen.to = toList[0];
  }
  go(encodeState({ view: 'walk', from: chosen.from!, to: chosen.to, limit: form.limit, unit: form.unit, route: null }));
}

function choosePlace(which: 'from' | 'to', places: Place[]) {
  const typed = which === 'from' ? form.from : form.to;
  setScreen(`
  <section class="choose">
    <h1>Which “${esc(typed)}” did you mean?</h1>
    <p class="muted">${which === 'from' ? 'This is where you start.' : 'This is where you are going.'}</p>
    <div class="stack">
      ${places.map((p, i) => `<button class="btn option" data-i="${i}">${esc(p.label)}</button>`).join('')}
    </div>
    <button class="btn secondary" id="none">None of these: change the places</button>
  </section>`);
  $$<HTMLButtonElement>('[data-i]').forEach((b) =>
    b.addEventListener('click', async () => {
      chosen[which] = places[Number(b.dataset.i)];
      current = new AbortController();
      try {
        await continueSearch(current.signal);
      } catch (e) {
        showProblem(asAppError(e));
      }
    }),
  );
  $('#none')!.addEventListener('click', () => go('#/'));
}

/* -------------------------------------------------------------- Working */

function showWorking(message: string) {
  if ($('#working')) {
    $('#working-msg')!.textContent = message;
    return;
  }
  setScreen(`
  <section class="working" id="working">
    <h1>Planning your walk</h1>
    <div class="dots" aria-hidden="true"><span></span><span></span><span></span></div>
    <p id="working-msg" class="big-msg" role="status" aria-live="polite">${esc(message)}</p>
    <p id="slow" class="muted" hidden>This is taking longer than usual. The free map services can be slow when they are busy. You can keep waiting, or go back.</p>
    <button class="btn secondary" id="cancel">Cancel and go back</button>
  </section>`);
  slowTimer = window.setTimeout(() => {
    const s = $('#slow');
    if (s) s.hidden = false;
  }, 8000);
  $('#cancel')!.addEventListener('click', () => {
    current?.abort();
    go('#/');
  });
}

/* -------------------------------------------------------------- Problems */

function showProblem(err: AppError) {
  if (err.code === 'cancelled') return;
  const again = `<button class="btn primary" data-act="again">Try again</button>`;
  const change = `<button class="btn primary" data-act="change">Change the places</button>`;
  const example = `<button class="btn secondary" data-act="example">See the London example</button>`;
  const home = `<button class="btn secondary" data-act="change">Plan another walk</button>`;
  const p: Record<string, [string, string, string]> = {
    not_found: [`We couldn't find “${err.detail ?? ''}”.`, 'Try adding the town or the postcode, for example “High Street, Leeds”.', change],
    too_far: [
      err.detail ? `This walk is about ${formatDistance(Number(err.detail), form.unit)}.` : 'This walk is too long.',
      `Rest Stop plans walks of up to ${formatDistance(MAX_WALK_M, form.unit)}. Try a closer destination, or take a bus or taxi for part of the way.`,
      change + example,
    ],
    same_place: ['The start and the destination are the same place.', 'Please type two different places.', change],
    no_route: [
      "We couldn't find a walking route between these places.",
      'One of them may be away from a path, for example in the middle of a park or a large building. Try a nearby street name.',
      change,
    ],
    busy: ['The route service is busy right now.', 'Please try again in a minute.', again + home],
    timeout: ['The route service took too long to answer.', 'Please try again in a minute.', again + home],
    upstream: ['Something went wrong while planning the walk.', 'Please try again in a minute. The examples below the form still work.', again + home],
    not_configured: [
      "Live route search isn't switched on for this website yet.",
      'The four examples still work, and they show exactly what Rest Stop does.',
      example + home,
    ],
    key_rejected: [
      'Live route search is not working on this website at the moment.',
      'The four examples still work, and they show exactly what Rest Stop does.',
      example + home,
    ],
    seats_unavailable: [
      "We found the routes, but couldn't check for seats.",
      'The OpenStreetMap seat service is busy. Please try again in a minute.',
      again + home,
    ],
    offline: ['You seem to be offline.', 'Check your internet connection, then try again.', again + home],
  };
  const [title, body, actions] = p[err.code] ?? p.upstream;
  setScreen(`
  <section class="problem">
    <h1>${esc(title)}</h1>
    <p class="big-msg">${esc(body)}</p>
    <div class="actions">${actions}</div>
  </section>`);
  $$<HTMLButtonElement>('[data-act]').forEach((b) =>
    b.addEventListener('click', () => {
      const act = b.dataset.act;
      if (act === 'change') go('#/');
      else if (act === 'example') go(encodeState({ view: 'example', id: 'london', limit: form.limit, unit: form.unit, route: null }));
      else if (decodeState(location.hash)) void route();
      else void startSearch();
    }),
  );
}

/* --------------------------------------------------------------- Result */

function cardHtml(a: RouteAnalysis, v: Verdict, chosenIdx: number, limit: number, unit: Unit, many: boolean) {
  const best = a.index === v.best;
  const on = a.index === chosenIdx;
  const name = many ? `Route ${routeLetter(a.index)}` : 'Your route';
  return `
  <article class="card route ${a.fits ? 'ok' : 'long'} ${on ? 'chosen' : ''}" aria-labelledby="r${a.index}-h">
    <header class="route-head">
      <h3 id="r${a.index}-h">${esc(name)}</h3>
      ${best && many ? '<span class="tag">Recommended</span>' : ''}
    </header>
    <p class="headline">Longest stretch without a seat: <strong>${esc(formatStretch(a.longestGap.length, unit))}</strong></p>
    <p class="fit ${a.fits ? 'ok' : 'long'}">${a.fits ? `Within your ${esc(formatStretch(limit, unit))}` : `Longer than your ${esc(formatStretch(limit, unit))}`}</p>
    ${stripHtml(a, limit, unit)}
    <ul class="facts">
      <li>${icon.walk}<span>${esc(formatDistance(a.distance, unit))}</span></li>
      <li>${icon.clock}<span>About ${esc(formatMinutes(a.walkMinutes))}</span></li>
      <li class="seat">${icon.seat}<span>${a.seats} ${a.seats === 1 ? 'seat' : 'seats'}</span></li>
      <li class="toilet">${icon.toilet}<span>${a.toilets} ${a.toilets === 1 ? 'toilet' : 'toilets'}</span></li>
    </ul>
    ${many ? `<button class="btn ${on ? 'selected' : 'secondary'}" data-route="${a.index}" aria-pressed="${on}">${on ? `Showing ${esc(name)} below` : `Show ${esc(name)} on the map and list`}</button>` : ''}
  </article>`;
}

function planBHtml(planB: PlanB | null | undefined, unit: Unit, loading: boolean) {
  let body: string;
  if (loading) body = '<p>Looking for the nearest bus stop to your start…</p>';
  else if (planB)
    body = `<p>The nearest bus stop to your start is <strong>${esc(planB.name ?? 'a bus stop')}</strong>, about ${esc(formatStretch(planB.distance, unit))} away. A bus could take you part of the way, so the walk is shorter.</p>`;
  else
    body = `<p>We couldn't find a bus stop near your start on the map. A taxi or a lift for part of the way could make this walk manageable.</p>`;
  return `<div class="box planb" id="planb"><h2>${icon.bus}<span>Plan B</span></h2>${body}</div>`;
}

type ResultCtx = { data: WalkData; state: AppState; title: string; isExample: boolean };

function renderResult(ctx: ResultCtx) {
  const { data, state } = ctx;
  const { limit, unit } = state;
  form.limit = limit;
  form.unit = unit;
  if (state.view === 'walk' && !form.from) {
    form.from = state.from.label;
    form.to = state.to.label;
  }
  const analyses = data.routes.map((r, i) => analyseRoute(r, i, limit));
  const v = recommend(analyses, limit, unit);
  const many = analyses.length > 1;
  let pick = state.route !== null && state.route < analyses.length ? state.route : v.best;
  document.title = `${ctx.title}: Rest Stop`;
  const checked = new Date(data.fetchedAt);
  const checkedText = Number.isNaN(checked.getTime())
    ? ''
    : checked.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  setScreen(`
  <section class="result">
    <nav class="topnav"><a class="btn secondary small-btn" href="#/">${icon.back}<span>Plan another walk</span></a></nav>
    <p class="trip"><span class="eyebrow">${ctx.isExample ? 'Example walk' : 'Your walk'}</span>
      <span class="trip-line"><strong>${esc(data.from.label)}</strong> to <strong>${esc(data.to.label)}</strong></span>
      <span class="trip-limit">You can walk ${esc(formatStretch(limit, unit))} before you need a seat. <a href="#/" id="change-limit">Change</a></span>
    </p>

    <div class="verdict ${v.anyFits ? 'ok' : 'long'}">
      <h1>${esc(v.headline)}</h1>
      <p class="verdict-detail">${esc(v.detail)}</p>
    </div>

    ${v.fewSeats ? `<p class="box note">${icon.info}<span>Few seats are mapped in this area, so this may be incomplete.</span></p>` : ''}
    ${!v.anyFits ? `<p class="kind">No route keeps every stretch within your limit this time. That's alright: you could take a folding stick seat, or try Plan B.</p>${planBHtml(data.planB, unit, data.planB === undefined)}` : ''}

    <h2 class="section-h">${many ? `The ${analyses.length} routes` : 'The route'}</h2>
    ${stripLegendHtml(v.anyFits, limit, unit)}
    <div class="cards">${analyses.map((a) => cardHtml(a, v, pick, limit, unit, many)).join('')}</div>

    <h2 class="section-h" id="map-h">Map</h2>
    <div class="map" id="map" role="region" aria-label="Map of the routes, seats and toilets"><p class="map-loading">Loading the map…</p></div>
    <ul class="legend map-legend">
      <li><span class="lg route-on" aria-hidden="true"></span> Chosen route</li>
      ${many ? '<li><span class="lg route-off" aria-hidden="true"></span> Other routes</li>' : ''}
      <li><span class="lg seat" aria-hidden="true"></span> Seat</li>
      <li><span class="lg wc" aria-hidden="true">WC</span> Toilet</li>
      <li><span class="lg gap ${analyses[pick].fits ? 'ok' : 'long'}" aria-hidden="true"></span> Longest stretch</li>
    </ul>

    <h2 class="section-h" id="steps-h">${many ? `Route ${routeLetter(pick)}, seat by seat` : 'Seat by seat'}</h2>
    <div id="steps">${stepsHtml(analyses[pick], data.from, data.to, limit, unit)}</div>

    <h2 class="section-h noprint">Send or print</h2>
    <div class="actions noprint">
      <button class="btn primary" id="share">${icon.share}<span>Send this walk</span></button>
      <button class="btn secondary" id="print">${icon.print}<span>Print this walk</span></button>
    </div>
    <div id="share-box" class="share-box noprint" hidden>
      <p id="share-msg" role="status"></p>
      <label for="share-url">Link to this walk</label>
      <input id="share-url" type="text" readonly />
    </div>
    <p class="muted small source">Seats and toilets are from OpenStreetMap${checkedText ? `, checked on ${esc(checkedText)}` : ''}. We count benches, bus stops and shelters that have a seat, and public toilets, within 25 m of each route. Walking time is at a gentle 3 km/h.</p>
  </section>`);

  const shareState = (): AppState => ({ ...state, route: pick });

  function choose(i: number) {
    pick = i;
    $$<HTMLElement>('.card.route').forEach((c, j) => c.classList.toggle('chosen', j === i));
    $$<HTMLButtonElement>('[data-route]').forEach((b) => {
      const on = Number(b.dataset.route) === i;
      const name = `Route ${routeLetter(Number(b.dataset.route))}`;
      b.setAttribute('aria-pressed', String(on));
      b.className = `btn ${on ? 'selected' : 'secondary'}`;
      b.textContent = on ? `Showing ${name} below` : `Show ${name} on the map and list`;
    });
    $('#steps-h')!.textContent = `Route ${routeLetter(i)}, seat by seat`;
    $('#steps')!.innerHTML = stepsHtml(analyses[i], data.from, data.to, limit, unit);
    const gapLegend = $('.map-legend .lg.gap');
    if (gapLegend) gapLegend.className = `lg gap ${analyses[i].fits ? 'ok' : 'long'}`;
    mapHandle?.show(i, v.anyFits ? null : data.planB);
    history.replaceState(null, '', encodeState(shareState()));
  }
  $$<HTMLButtonElement>('[data-route]').forEach((b) =>
    b.addEventListener('click', () => {
      choose(Number(b.dataset.route));
      $('#map-h')!.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }),
  );

  $('#change-limit')!.addEventListener('click', (e) => {
    e.preventDefault();
    focusLimit = true;
    go('#/');
  });

  $('#print')!.addEventListener('click', () => window.print());
  $('#share')!.addEventListener('click', async () => {
    const url = location.origin + location.pathname + encodeState(shareState());
    const box = $('#share-box')!;
    const msg = $('#share-msg')!;
    const input = $<HTMLInputElement>('#share-url')!;
    input.value = url;
    box.hidden = false;
    const text = `A walk from ${data.from.label} to ${data.to.label}, with the seats and toilets on the way.`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Rest Stop walk', text, url });
        msg.textContent = 'Shared.';
        return;
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        msg.textContent = 'Not sent. You can copy the link below instead.';
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      msg.textContent = 'Link copied. Paste it into a message or an email. It opens this same walk.';
    } catch {
      msg.textContent = 'Copy this link and paste it into a message or an email. It opens this same walk.';
      input.focus();
      input.select();
    }
  });

  // The map loads on its own so the rest of the page appears at once.
  const mapEl = $('#map')!;
  import('./ui/map')
    .then(({ createMap }) => {
      if (!document.body.contains(mapEl)) return;
      mapEl.innerHTML = '';
      mapHandle = createMap(mapEl, data, analyses, unit);
      mapHandle.show(pick, v.anyFits ? null : data.planB);
    })
    .catch(() => {
      mapEl.innerHTML = '<p class="map-loading">The map could not load. The routes, seats and toilets are all listed on this page.</p>';
    });

  // Plan B: only needed when no route fits. Examples already include it.
  if (!v.anyFits && data.planB === undefined) {
    const signal = current?.signal;
    getPlanB(data, signal)
      .then((planB) => {
        data.planB = planB;
        const el = $('#planb');
        if (el) el.outerHTML = planBHtml(planB, unit, false);
        mapHandle?.show(pick, planB);
      })
      .catch(() => {
        const el = $('#planb');
        if (el) el.outerHTML = planBHtml(null, unit, false);
      });
  }
}

/* --------------------------------------------------------------- Router */

async function route() {
  current?.abort();
  current = new AbortController();
  const signal = current.signal;
  const state = decodeState(location.hash);
  if (!state) {
    if (location.hash && location.hash !== '#/' && location.hash !== '#') history.replaceState(null, '', '#/');
    renderHome();
    return;
  }
  try {
    if (state.view === 'example') {
      const meta = EXAMPLES.find((e) => e.id === state.id)!;
      const data = await loadExample(state.id);
      if (!data || !data.routes.length) {
        setScreen(`
        <section class="problem">
          <h1>This example isn't ready yet.</h1>
          <p class="big-msg">The saved data for ${esc(meta.city)} is missing. You can still plan your own walk.</p>
          <div class="actions"><a class="btn primary" href="#/">Plan a walk</a></div>
        </section>`);
        return;
      }
      renderResult({ data: structuredClone(data), state, title: `${meta.city}: ${meta.title}`, isExample: true });
      return;
    }
    showWorking('Finding walking routes…');
    const data = await getWalk(state.from, state.to, (m) => showWorking(m), signal);
    if (signal.aborted) return;
    renderResult({ data, state, title: `${state.from.label} to ${state.to.label}`, isExample: false });
  } catch (e) {
    if (!signal.aborted) showProblem(asAppError(e));
  }
}

window.addEventListener('hashchange', () => void route());
// Links to home must work even when the address already says home (e.g. from a problem screen).
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.('a[href="#/"]');
  if (!a || a.id === 'change-limit') return;
  const h = location.hash;
  if (h === '' || h === '#' || h === '#/') {
    e.preventDefault();
    current?.abort();
    renderHome();
    $('#main')?.focus();
  }
});
void route();
