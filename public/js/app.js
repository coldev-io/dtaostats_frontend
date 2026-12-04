// dtaostats frontend: fetch the stats, print them as the terminal-style page,
// keep the lines sorted and filtered, and refresh them in the background.

import { HEADER, rowParts } from './columns.js';
import { combine, derive, parseCSV, totals } from './data.js';
import { age, fixed, utcDate } from './format.js';
import { DEFAULT_SORT, SORT_VALUES, sortRows } from './sort.js';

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
  sort: {
    key: SORT_VALUES[params.get('sort')] ? params.get('sort') : DEFAULT_SORT.key,
    dir: params.get('dir') === 'asc' ? 'asc' : 'desc',
  },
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

async function fetchText(url) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

async function load() {
  const started = performance.now();
  const [json, csv] = await Promise.allSettled([
    CONFIG.jsonUrl ? fetchText(CONFIG.jsonUrl).then(JSON.parse) : Promise.resolve(null),
    CONFIG.csvUrl ? fetchText(CONFIG.csvUrl).then(parseCSV) : Promise.resolve(null),
  ]);
  const failures = [json, csv].filter((r) => r.status === 'rejected').map((r) => r.reason.message);
  if (json.status === 'rejected' && csv.status === 'rejected') throw new Error(failures.join('; '));
  failures.forEach((f) => console.warn('[dtaostats] partial data:', f));

  const { meta, rows } = combine(json.value, csv.value);
  if (rows.length === 0) throw new Error(failures.join('; ') || 'no subnets in the data');
  const context = {
    block: meta.block,
    immunityPeriod: meta.network_immunity_period ?? CONFIG.immunityPeriod,
  };
  rows.forEach((row) => derive(row, context));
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

function sortHref(key, dir) {
  const q = new URLSearchParams(window.location.search);
  q.set('sort', key);
  q.set('dir', dir);
  return `?${q}`;
}

/** A header link; clicking the current sort key reverses the order. */
function headLink(h) {
  const active = state.sort.key === h.key;
  return el('a', {
    href: sortHref(h.key, active && state.sort.dir === 'desc' ? 'asc' : 'desc'),
    title: h.title,
    'data-sort': h.key,
    'aria-current': active ? 'true' : undefined,
  }, [h.text]);
}

/**
 * The header line. The arrow of the current sort order takes the place of the
 * first blank after its label ("kαheld/prot▾"), so the line keeps the original's width.
 */
function renderHead() {
  let arrow = '';
  const nodes = HEADER.map((h) => {
    if (typeof h !== 'string') {
      if (h.key === state.sort.key) arrow = state.sort.dir === 'desc' ? '▾' : '▴';
      return headLink(h);
    }
    const text = arrow ? h.replace(' ', arrow) : h;
    arrow = '';
    return text;
  });
  $('head').replaceChildren(...nodes);
}

/** grep: subnet numbers, ranges (1-10) and/or text matched against names. */
function matcher(query) {
  const tokens = query.split(/[\s,|]+/).filter(Boolean);
  if (tokens.length === 0) return () => true;
  const tests = tokens.map((t) => {
    const range = /^(\d+)-(\d+)$/.exec(t);
    if (range) return (r) => r.sn >= Number(range[1]) && r.sn <= Number(range[2]);
    if (/^\d+$/.test(t)) return (r) => r.sn === Number(t);
    const text = t.toLowerCase();
    return (r) => typeof r.name === 'string' && r.name.toLowerCase().includes(text);
  });
  return (r) => tests.some((test) => test(r));
}

/** One subnet's line: an <i id="snN"> like the original's, so #snN links and user styles keep working. */
function rowElement(r, ctx) {
  const classes = [state.highlight.has(r.sn) && 'highlight', window.location.hash === `#sn${r.sn}` && 'target'];
  return el('i', {
    id: `sn${r.sn}`,
    class: classes.filter(Boolean).join(' ') || undefined,
    title: r.name ? `${r.sn}: ${r.name}` : undefined,
  }, rowParts(r, ctx).map(part));
}

function renderRows() {
  const ctx = { blockSeconds: CONFIG.blockSeconds };
  const rows = sortRows(state.rows.filter(matcher(state.grep)), state.sort);
  $('rows').replaceChildren(...rows.map((r) => rowElement(r, ctx)));
  $('count').textContent = state.grep ? ` # ${rows.length} of ${state.rows.length} subnets` : '';
}

/** :target does not apply to rows created after the page loaded, so mark it ourselves. */
function markTarget() {
  for (const row of document.querySelectorAll('#rows > i.target')) row.classList.remove('target');
  document.getElementById(window.location.hash.slice(1))?.classList.add('target');
}

function renderSummary() {
  const { taoIn, taoLocked } = totals(state.rows);
  const s = state.meta.summary ?? {};
  const parts = [`block #${state.meta.block ?? '?'}: τ in pools: ${fixed(taoIn, 1)} total`];
  if (taoIn > 0) parts[0] += `, ${fixed(taoLocked, 1)} locked (${fixed((100 * taoLocked) / taoIn, 1)}%)`;
  // Per-block network totals, shown when the data has them.
  const add = (key, text) => {
    if (Number.isFinite(s[key])) parts.push(text(fixed(s[key], 3)));
  };
  add('emission_per_block', (v) => `emission ${v} τ/block`);
  add('injected_per_block', (v) => `${v} τ/block injected`);
  add('chain_buys_per_block', (v) => `${v} τ/block chain buys`);
  if (s.root_selling_per_block > 0) parts.push(`root selling ${fixed(s.root_selling_per_block, 3)} τ/block`);
  add('burned_per_block', (v) => `${v} τ/block burned (as alpha)`);
  add('locked_increase_per_block', (v) => `${v} τ/block increase of locked τ`);
  $('summary').textContent = `${parts.join(', ')}\n`;
}

const STALE_SECONDS = 900;

function renderAge() {
  const time = state.meta.time;
  const seconds = Date.now() / 1000 - time;
  $('date').textContent = utcDate(time) || 'no data';
  $('age').textContent = Number.isFinite(time)
    ? ` # block ${state.meta.block ?? '?'}, data ${age(seconds)} old${seconds > STALE_SECONDS ? ' (stale)' : ''}`
    : '';
  $('age').classList.toggle('problem', seconds > STALE_SECONDS);
}

function render() {
  renderHead();
  renderRows();
  renderSummary();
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

function setup() {
  for (const a of document.querySelectorAll('a.data-json')) a.href = CONFIG.jsonUrl;
  for (const a of document.querySelectorAll('a.data-csv')) a.href = CONFIG.csvUrl;

  $('head').addEventListener('click', (event) => {
    const a = event.target.closest('a[data-sort]');
    if (!a) return;
    event.preventDefault();
    const key = a.dataset.sort;
    state.sort = { key, dir: state.sort.key === key && state.sort.dir === 'desc' ? 'asc' : 'desc' };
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
    row.classList.toggle('highlight');
    saveHighlight();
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
