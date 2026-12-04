// dtaostats frontend: fetch the stats, print them as the terminal-style page,
// keep the lines sorted and filtered, and refresh them in the background.

import { HEADER, lineText, rowParts, totalsLine } from './columns.js';
import { combine, deriveAll, parseCSV } from './data.js';
import { grepFilter } from './filter.js';
import { age, utcDate } from './format.js';
import { isMarked, nextSort, requestedSort, sortRows } from './sort.js';

const params = new URLSearchParams(window.location.search);

const CONFIG = {
  // Data sources. Override with ?json=...&csv=... (empty value = don't load).
  jsonUrl: params.has('json') ? params.get('json') : 'data/dtaostats.json',
  csvUrl: params.has('csv') ? params.get('csv') : 'data/dtaostats.csv',
  refreshSeconds: Number(params.get('refresh')) || 60,
  // Chain constants used when the data does not carry them.
  blockSeconds: 12,
  immunityPeriod: 432000, // network (subnet) immunity in blocks, 60 days
};

const log = (...args) => console.info('[dtaostats]', ...args);

const state = {
  sort: requestedSort(params),
  grep: params.get('grep') ?? '',
  rows: [],
  meta: {},
  block: null,
  scrolledToTarget: false,
  highlight: loadHighlight(),
};

const $ = (id) => document.getElementById(id);

function loadHighlight() {
  try {
    return new Set(JSON.parse(localStorage.getItem('dtaostats.highlight') ?? '[]'));
  } catch {
    return new Set();
  }
}

function saveHighlight() {
  try {
    localStorage.setItem('dtaostats.highlight', JSON.stringify([...state.highlight]));
  } catch {
    // Storage may be unavailable (private mode); highlighting still works for this visit.
  }
}

// ---------------------------------------------------------------- loading

/** Fetch and parse one data file: {data, modified (unix seconds)}; null when that source is switched off. */
async function fetchData(url, parse) {
  if (!url) return null;
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return { data: parse(await response.text()), modified: Date.parse(response.headers.get('last-modified')) / 1000 };
}

async function load() {
  const started = performance.now();
  const [json, csv] = await Promise.allSettled([fetchData(CONFIG.jsonUrl, JSON.parse), fetchData(CONFIG.csvUrl, parseCSV)]);
  const failures = [json, csv].filter((r) => r.status === 'rejected').map((r) => r.reason.message);
  if (failures.length === 2) throw new Error(failures.join('; '));
  failures.forEach((f) => console.warn('[dtaostats] partial data:', f));

  const { meta, rows } = combine(json.value?.data, csv.value?.data);
  if (rows.length === 0) throw new Error(failures.join('; ') || 'no subnets in the data');
  // Only the JSON says when the data was computed; without it the CSV file's own date stands in.
  meta.time ??= csv.value?.modified;
  deriveAll(rows, { block: meta.block, immunityPeriod: meta.network_immunity_period ?? CONFIG.immunityPeriod });
  log(`loaded block ${meta.block ?? '?'}: ${rows.length} subnets in ${Math.round(performance.now() - started)} ms`
    + (failures.length ? ` (missing: ${failures.join('; ')})` : ''));
  return { meta, rows, failures };
}

async function refresh() {
  try {
    const { meta, rows, failures } = await load();
    if (state.block !== null && meta.block === state.block && rows.length === state.rows.length) {
      log(`no new data (block ${meta.block})`);
    } else {
      state.meta = meta;
      state.rows = rows;
      state.block = meta.block ?? null;
      render();
    }
    showError(failures.length ? `warning: ${failures.join('; ')}` : '');
  } catch (err) {
    console.error('[dtaostats]', err);
    showError(`curl: (22) ${err.message}`);
  }
  renderAge();
}

// ---------------------------------------------------------------- rendering

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value);
  }
  for (const child of children) node.append(child);
  return node;
}

/** A part of a line is plain text or {text, title, href, external}. */
function part(p) {
  if (typeof p === 'string') return p;
  if (p.href) {
    return el('a', {
      href: p.href,
      title: p.title,
      target: p.external ? '_blank' : undefined,
      rel: p.external ? 'noopener' : undefined,
    }, [p.text]);
  }
  return p.title ? el('u', { title: p.title }, [p.text]) : p.text;
}

function sortHref({ key, dir }) {
  const q = new URLSearchParams(window.location.search);
  q.set('sort', key);
  q.set('dir', dir);
  return `?${q}`;
}

/** A header link: the first click gives the original's order for that column, the next one reverses it. */
function headLink(h) {
  return el('a', {
    href: sortHref(nextSort(state.sort, h.key)),
    title: h.title,
    'data-sort': h.key,
    'aria-current': state.sort.key === h.key ? 'true' : undefined,
  }, [h.text]);
}

/** Header text with its first blank replaced by the sort arrow. */
function withArrow(text, arrow) {
  const blank = text.indexOf(' ');
  return [text.slice(0, blank), el('span', { class: 'arrow' }, [arrow]), text.slice(blank + 1)];
}

/**
 * The header line. The arrow of the current sort order takes the place of the
 * first blank after its label ("kαheld/prot▾"), so the line keeps the original's width.
 */
function renderHead() {
  let arrow = '';
  const nodes = HEADER.flatMap((h) => {
    if (typeof h !== 'string') {
      if (h.key === state.sort.key) arrow = state.sort.dir === 'desc' ? '▾' : '▴';
      return [headLink(h)];
    }
    const parts = arrow ? withArrow(h, arrow) : [h];
    arrow = '';
    return parts;
  });
  $('head').replaceChildren(...nodes);
}

/** One subnet's line: an <i id="snN"> like the original's, so #snN links and user styles keep working. */
function rowElement(r, ctx) {
  const highlight = state.highlight.has(r.sn) || isMarked(r, state.sort.key);
  const classes = [highlight && 'highlight', window.location.hash === `#sn${r.sn}` && 'target'];
  return el('i', {
    id: `sn${r.sn}`,
    class: classes.filter(Boolean).join(' ') || undefined,
    title: r.name ? `${r.sn}: ${r.name}` : undefined,
  }, rowParts(r, ctx).map(part));
}

function renderRows() {
  const ctx = { blockSeconds: CONFIG.blockSeconds };
  const grep = grepFilter(state.grep, (r) => lineText(rowParts(r, ctx)));
  const rows = sortRows(state.rows.filter(grep), state.sort);
  $('rows').replaceChildren(...rows.map((r) => rowElement(r, ctx)));
  // the grep filter and the m.price order (the deregistration queue) list fewer subnets than the data has
  $('count').textContent = rows.length < state.rows.length ? ` # ${rows.length} of ${state.rows.length} subnets` : '';
}

/** :target does not apply to rows created after the page loaded, so mark it ourselves. */
function markTarget() {
  for (const row of document.querySelectorAll('#rows > i.target')) row.classList.remove('target');
  document.getElementById(window.location.hash.slice(1))?.classList.add('target');
}

const STALE_SECONDS = 900;

/** The date line: when the data was computed, then its block and age as a shell comment. */
function renderAge() {
  const { time, block } = state.meta;
  const seconds = Date.now() / 1000 - time;
  const stale = seconds > STALE_SECONDS;
  $('date').textContent = utcDate(time) || (state.rows.length ? 'time of the data unknown' : 'no data');
  $('age').textContent = Number.isFinite(time)
    ? ` # ${block === undefined ? '' : `block ${block}, `}data ${age(seconds)} old${stale ? ' (stale)' : ''}`
    : '';
  $('age').classList.toggle('problem', stale);
}

function render() {
  renderHead();
  renderRows();
  $('summary').textContent = `${totalsLine(state.meta, state.rows)}\n`;
  renderAge();
  if (!state.scrolledToTarget && window.location.hash) {
    state.scrolledToTarget = true;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'center' });
  }
}

/** A line of its own above the header, or nothing. */
function showError(message) {
  const node = $('error');
  node.textContent = message && `${message}\n`;
  node.hidden = !message;
}

// ---------------------------------------------------------------- interaction

function updateUrl() {
  const q = new URLSearchParams(window.location.search);
  q.set('sort', state.sort.key);
  q.set('dir', state.sort.dir);
  if (state.grep) q.set('grep', state.grep); else q.delete('grep');
  window.history.replaceState(null, '', `?${q}${window.location.hash}`);
}

/** The disclaimer names the data files by their full address, as the original does. */
function linkDataFiles() {
  for (const [selector, url] of [['a.data-json', CONFIG.jsonUrl], ['a.data-csv', CONFIG.csvUrl]]) {
    const a = document.querySelector(selector);
    if (!url) continue;
    a.href = url;
    a.textContent = a.href;
  }
}

function setup() {
  linkDataFiles();

  $('head').addEventListener('click', (event) => {
    const a = event.target.closest('a[data-sort]');
    if (!a) return;
    event.preventDefault();
    state.sort = nextSort(state.sort, a.dataset.sort);
    updateUrl();
    renderHead();
    renderRows();
  });

  $('rows').addEventListener('click', (event) => {
    if (event.target.closest('a')) return;
    const row = event.target.closest('#rows > i');
    if (!row) return;
    const sn = Number(row.id.slice(2));
    if (state.highlight.has(sn)) state.highlight.delete(sn); else state.highlight.add(sn);
    saveHighlight();
    renderRows();
  });

  const grep = $('grep');
  grep.value = state.grep;
  grep.addEventListener('input', () => {
    state.grep = grep.value.trim();
    updateUrl();
    renderRows();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && document.activeElement !== grep) {
      event.preventDefault();
      grep.focus();
    } else if (event.key === 'Escape' && document.activeElement === grep) {
      grep.value = '';
      grep.dispatchEvent(new Event('input'));
      grep.blur();
    }
  });

  window.addEventListener('hashchange', markTarget);

  refresh();
  window.setInterval(refresh, CONFIG.refreshSeconds * 1000);
  window.setInterval(renderAge, 10000);
}

setup();
