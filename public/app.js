// Browser entry: fetch the data files, render, and refresh on a timer.
// Settings come from data-* attributes on the <script> tag in index.html.

import { normalise } from './data.js';
import { sortFor, describeSort } from './columns.js';
import { renderPage, renderError } from './page.js';

const script = document.querySelector('script[data-json]');
const JSON_URL = script.dataset.json;
const CSV_URL = script.dataset.csv;
const REFRESH_MS = Number(script.dataset.refreshMinutes || 5) * 60_000;

// /priced.html -> "priced"; ?sort=priced also works for hosts without the rewrite.
function currentPage() {
  const q = new URLSearchParams(location.search).get('sort');
  if (q) return q;
  const m = /([a-z_]+)\.html$/.exec(location.pathname);
  return m ? m[1] : 'index';
}

async function get(url, as) {
  if (!url) return { body: null, modified: null };
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const modified = Date.parse(res.headers.get('last-modified') || '') / 1000;
  return { body: as === 'json' ? await res.json() : await res.text(), modified: Number.isFinite(modified) ? modified : null };
}

// Either file may be missing; the page renders from whichever arrived.
async function load() {
  const [j, c] = await Promise.allSettled([get(JSON_URL, 'json'), get(CSV_URL, 'text')]);
  const json = j.status === 'fulfilled' ? j.value : null;
  const csv = c.status === 'fulfilled' ? c.value : null;
  if (!json?.body && !csv?.body) throw new Error(`no data: ${[j.reason?.message, c.reason?.message].filter(Boolean).join('; ')}`);
  for (const r of [j, c]) if (r.status === 'rejected') console.warn('dtaostats:', r.reason.message);
  const data = normalise(json?.body ?? null, csv?.body ?? null);
  return { data, time: data.time ?? csv?.modified ?? json?.modified ?? null };
}

let lastBlock = null;
let lastData = null;
// ?refresh=0 starts with auto-refresh paused; the button on the last line toggles it.
let paused = new URLSearchParams(location.search).get('refresh') === '0';

// CSS :target does not follow rows rebuilt by script, so the #snNN row gets the .target
// class instead. Returns true when it scrolled to that row.
function markTarget(scroll) {
  for (const el of document.querySelectorAll('i.target')) el.classList.remove('target');
  const row = location.hash ? document.getElementById(location.hash.slice(1)) : null;
  if (!row) return false;
  row.classList.add('target');
  if (scroll) row.scrollIntoView({ block: 'center' });
  return scroll;
}

// Keep the reader's place: across the 5-minute redraw, and across a browser reload
// (rows arrive after the load event, so the browser cannot restore it by itself).
const SCROLL_KEY = 'dtaostats-scroll:' + location.pathname + location.search;
window.addEventListener('pagehide', () => sessionStorage.setItem(SCROLL_KEY, String(window.scrollY)));

window.addEventListener('hashchange', () => markTarget(false));

function draw(data, time) {
  const page = currentPage();
  const title = `dtaostats: subnets ${describeSort(page)}`;
  document.title = title;
  // The whole body is rebuilt, so remember the focused link and put focus back after.
  const focusedHref = document.activeElement?.getAttribute?.('href');
  const focusedRefresh = document.activeElement?.classList?.contains('refresh');
  const y = lastBlock === null ? Number(sessionStorage.getItem(SCROLL_KEY) || 0) : window.scrollY;
  const first = lastData === null;
  document.body.innerHTML = renderPage(data, sortFor(page), time, { title, paused });
  if (!markTarget(first)) window.scrollTo(0, y);
  const again = focusedRefresh
    ? document.querySelector('button.refresh')
    : focusedHref && document.querySelector(`a[href="${CSS.escape(focusedHref)}"]`);
  again?.focus({ preventScroll: true });
  lastData = { data, time };
}

async function refresh() {
  if (paused && lastData) return;
  try {
    const { data, time } = await load();
    if (data.block !== null && data.block === lastBlock) return;
    draw(data, time);
    lastBlock = data.block;
    console.info(`dtaostats: block ${data.block ?? '?'}, ${data.rows.length} subnets`);
  } catch (e) {
    console.error('dtaostats:', e);
    if (lastBlock === null) document.body.innerHTML = renderError(`could not load data (${e.message})`);
  }
}

document.addEventListener('click', (e) => {
  // Skip link: move keyboard focus to the first subnet link, past the 22 header links.
  if (e.target.closest('a.skip')) {
    e.preventDefault();
    document.querySelector('i[role="row"] a')?.focus();
  }
  if (e.target.closest('button.refresh')) {
    paused = !paused;
    console.info(`dtaostats: auto-refresh ${paused ? 'paused' : 'resumed'}`);
    if (lastData) draw(lastData.data, lastData.time);
    document.querySelector('button.refresh')?.focus();
    if (!paused) refresh();
  }
});

// A hidden tab does not poll; it catches up as soon as it is shown again.
refresh();
setInterval(() => document.hidden || refresh(), REFRESH_MS);
document.addEventListener('visibilitychange', () => document.hidden || refresh());
