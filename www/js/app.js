// Browser glue: fetch the data, draw the page, keep it fresh, and run the
// command line. Everything that decides what is printed lives in render.js.

import { fromJson, fromCsv, merge } from './data.js';
import { prepare, body, esc, dateUtc } from './render.js';
import { viewFromPath, pageName, DEFAULT_VIEW } from './columns.js';
import { makeFilter } from './filter.js';
import { run } from './tty.js';
import { detail } from './detail.js';

const params = new URLSearchParams(location.search);
const FILES = { json: 'dtaostats.json', csv: 'dtaostats.csv' };
const STALE_AFTER = 15 * 60; // seconds; older data turns the date red
const PROMPT_LINE = '<span>(.venv) root@dtaostats.io:/var/www/html# </span>';

// Saved in the browser: pins and columns survive a reload; the address
// carries them too, so a view can be shared.
const saved = (() => {
  try { return JSON.parse(localStorage.getItem('dtaostats') || '{}'); } catch { return {}; }
})();
const list = (p, fn) => (p === null ? undefined : p.split(',').filter(Boolean).map(fn));
const state = {
  view: viewFromPath(location.pathname),
  grep: params.get('grep') ?? '',
  watch: watchSeconds(params.get('watch')),
  cols: list(params.get('cols'), String) ?? saved.cols ?? null,
  pins: list(params.get('pin'), Number) ?? saved.pins ?? [],
};
let sel = null; // subnet under the keyboard cursor
let order = []; // subnets in the order on screen
let snap = null; // prepared snapshot on screen
let meta = {}; // per file: {ok, status, source, modified}
let checkedAt = 0; // ms
let error = ''; // why the last check gave no data
let notes = []; // what was wrong with a file the last check could do without
let session = []; // html of the commands typed and their output
let typed = '';
const typedLines = [];
let typedPos = 0;
let timer = 0;
let drawn = false;

/** ?watch=N: seconds between checks, 0 = off, at least 10; 60 by default. */
function watchSeconds(p) {
  if (p === null || p === '' || !Number.isFinite(Number(p))) return 60;
  return Number(p) <= 0 ? 0 : Math.max(10, Math.round(Number(p)));
}

// ---- data -----------------------------------------------------------------

async function fetchText(url) {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    const info = {
      ok: res.ok,
      status: res.status,
      source: res.headers.get('X-Data-Source') || '',
      modified: Date.parse(res.headers.get('Last-Modified') || '') / 1000,
    };
    return { info, text: res.ok ? await res.text() : '' };
  } catch (e) {
    return { info: { ok: false, status: e.message }, text: '' };
  }
}

async function load() {
  const [j, c] = await Promise.all([fetchText(FILES.json), fetchText(FILES.csv)]);
  checkedAt = Date.now();
  meta = { json: j.info, csv: c.info };
  let json = null;
  let csv = null;
  const problems = [];
  try { if (j.info.ok) json = fromJson(j.text); } catch (e) { problems.push(`${FILES.json}: ${e.message}`); }
  try { if (c.info.ok) csv = fromCsv(c.text); } catch (e) { problems.push(`${FILES.csv}: ${e.message}`); }
  // Never mix a local file with an upstream one: they are different snapshots.
  const where = (info) => info.source.split(' ')[0];
  if (json && csv && where(j.info) !== where(c.info)) {
    if (where(j.info) === 'local') csv = null;
    else if (where(c.info) === 'local') json = null;
  }
  if (!j.info.ok) problems.push(`${FILES.json}: ${j.info.status}`);
  if (!c.info.ok) problems.push(`${FILES.csv}: ${c.info.status}`);
  if (!json && !csv) {
    error = problems.join(', ');
    return false;
  }
  let next;
  try {
    next = merge(json, csv);
    if (next.time === undefined) next.time = c.info.modified; // CSV alone: its file time
    // only ever move forward: an older answer to an overlapping check is dropped
    if (snap && next.block < snap.block) return false;
    if (snap && next.block === snap.block && next.time === snap.time) return false;
    snap = prepare(next);
  } catch (e) {
    error = `bad data: ${e.message}`;
    return false;
  }
  error = '';
  notes = problems;
  return true;
}

// ---- drawing --------------------------------------------------------------

function dataAge() {
  return snap && Number.isFinite(snap.time) ? Date.now() / 1000 - snap.time : undefined;
}

function statLines() {
  const lines = [];
  for (const [k, file] of Object.entries(FILES)) {
    const m = meta[k] || {};
    const from = m.source ? ` (${m.source})` : '';
    lines.push(`  File: ${file}  ${m.ok ? 'ok' : 'missing: ' + m.status}${from}`);
  }
  if (snap) {
    const age = dataAge();
    lines.push(` Block: ${snap.block ?? '-'}`);
    lines.push(`Modify: ${dateUtc(snap.time)}${age !== undefined ? ` (${Math.round(age)} s ago${age > STALE_AFTER ? ', STALE' : ''})` : ''}`);
  }
  lines.push(`Change: checked ${Math.round((Date.now() - checkedAt) / 1000)} s ago, ${state.watch ? `every ${state.watch} s` : 'watch off'}`);
  if (error) lines.push(` Error: ${error}`);
  for (const n of notes) lines.push(`  Note: ${n}`);
  return lines;
}

function draw() {
  const y = window.scrollY;
  let html;
  if (snap) {
    let filter = null;
    try { filter = makeFilter(state.grep); } catch { /* checked when typed */ }
    html = body(snap, state.view, { origin: location.origin, filter, grep: state.grep, cols: state.cols, pins: state.pins });
    order = [...html.matchAll(/<i id="sn(\d+)"/g)].map((m) => Number(m[1]));
  } else {
    html = `<span>(.venv) root@dtaostats.io:/var/www/html# date --utc</span>\n` +
      `<b>${dateUtc(Date.now() / 1000)}</b>\n` +
      `<span>(.venv) root@dtaostats.io:/var/www/html# python tokenomics.py --step 20</span>\n` +
      (error ? `<b class="problem">${esc(error)}</b>\n` : '') + PROMPT_LINE + '\n';
  }
  const at = html.lastIndexOf(PROMPT_LINE);
  html = html.slice(0, at) + session.join('') + PROMPT_LINE +
    `<kbd id="tty">${esc(typed)}</kbd><s class="cursor"> </s>` + html.slice(at + PROMPT_LINE.length);
  document.body.innerHTML = html;
  markDate();
  markSelection(false);
  markTarget(!drawn);
  if (drawn) window.scrollTo(0, y);
  drawn = true;
}

/**
 * The #snN row is a new element after each draw, which :target does not
 * follow: mark it with the class "target" (styled like :target), and bring
 * it into view on the first draw.
 */
function markTarget(scroll) {
  document.querySelector('i.target')?.classList.remove('target');
  const el = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  el?.classList.add('target');
  if (scroll) el?.scrollIntoView();
}

window.addEventListener('hashchange', () => markTarget(false));

/** The date line tells the age of the data on hover, and turns red when old or failing. */
function markDate() {
  const b = document.querySelector('body > b');
  if (!b || !snap) return;
  const age = dataAge();
  b.title = `block #${snap.block ?? '-'}, data written ${age !== undefined ? Math.round(age) + ' s ago' : 'at an unknown time'}` +
    (error ? `; last check failed: ${error}` : '') + ' (type stat)';
  b.className = error || age > STALE_AFTER ? 'problem' : '';
}

/** The keyboard cursor: the selected line looks hovered. */
function markSelection(scroll) {
  if (sel !== null && !order.includes(sel)) sel = null;
  if (sel === null) return;
  const el = document.getElementById('sn' + sel);
  el?.classList.add('sel');
  if (scroll) el?.scrollIntoView({ block: 'nearest' });
}

function select(sn) {
  if (sel !== null) document.getElementById('sn' + sel)?.classList.remove('sel');
  sel = sn;
  markSelection(true);
}

/** Pins, columns and grep go into the address and the browser's storage. */
function remember() {
  const q = new URLSearchParams(location.search);
  const set = (k, v) => (v ? q.set(k, v) : q.delete(k));
  set('grep', state.grep);
  set('cols', state.cols?.join(','));
  set('pin', state.pins.join(','));
  const s = q.toString();
  history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
  try { localStorage.setItem('dtaostats', JSON.stringify({ cols: state.cols, pins: state.pins })); } catch { /* private mode */ }
}

function drawTyped() {
  const k = document.getElementById('tty');
  if (k) k.textContent = typed;
}

// ---- refresh --------------------------------------------------------------

function schedule() {
  clearTimeout(timer);
  if (state.watch > 0) timer = setTimeout(tick, state.watch * 1000);
}

let checking = false;

async function tick() {
  if (document.hidden || checking) return schedule();
  checking = true;
  try {
    const changed = await load();
    if (changed || error) draw();
    else markDate();
  } finally {
    checking = false;
    schedule();
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.watch && Date.now() - checkedAt > state.watch * 1000) tick();
});

// ---- navigation -----------------------------------------------------------

function go(view, push = true) {
  state.view = view;
  const path = pageName(view) === pageName(DEFAULT_VIEW) ? '/' : '/' + pageName(view);
  if (push) history.pushState(null, '', path + location.search);
  draw();
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href$=".html"]');
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.origin !== location.origin) return;
  e.preventDefault();
  go(viewFromPath(a.pathname));
});

window.addEventListener('popstate', () => {
  const q = new URLSearchParams(location.search);
  const next = {
    view: viewFromPath(location.pathname),
    grep: q.get('grep') ?? '',
    cols: list(q.get('cols'), String) ?? null,
    pins: list(q.get('pin'), Number) ?? [],
  };
  if (JSON.stringify(next) === JSON.stringify({ view: state.view, grep: state.grep, cols: state.cols, pins: state.pins })) return; // only the #snN changed
  Object.assign(state, next);
  draw();
});

// ---- the command line -----------------------------------------------------

async function submit(line) {
  commanding = false;
  if (line.trim()) typedLines.push(line);
  typedPos = typedLines.length;
  const res = run(line, state, { stat: statLines, show: (sn) => (snap ? detail(snap, sn) : ['show: no data yet']) });
  const echo = `${PROMPT_LINE}${esc(line)}\n` + res.out.map((l) => esc(l) + '\n').join('');
  session = res.clear ? [] : [...session, echo].slice(-20);
  const viewChanged = pageName(res.state.view) !== pageName(state.view);
  Object.assign(state, res.state);
  typed = '';
  if (viewChanged) go(state.view);
  else draw();
  remember();
  if (res.refresh) {
    await load();
    draw();
  }
  schedule();
  document.getElementById('tty')?.scrollIntoView({ block: 'nearest' });
}

// With an empty prompt some keys move around the lines, as in less or vi;
// ":" or any other key starts a command, after which every key types.
let commanding = false;
const NAV = {
  j: () => step(1), ArrowDown: () => step(1),
  k: () => step(-1), ArrowUp: () => step(-1),
  g: () => select(order[0] ?? null),
  G: () => select(order.at(-1) ?? null),
  o: () => sel !== null && submit(`show ${sel}`),
  Enter: () => sel !== null && submit(`show ${sel}`),
  p: () => sel !== null && submit(`${state.pins.includes(sel) ? 'unpin' : 'pin'} ${sel}`),
  '?': () => submit('help'),
  ':': () => { commanding = true; },
  '/': () => { typed = 'grep '; },
  Escape: () => {
    select(null);
    if (state.grep) { state.grep = ''; draw(); remember(); }
  },
};

function step(d) {
  if (!order.length) return;
  const i = order.indexOf(sel);
  select(order[i < 0 ? (d > 0 ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, i + d))]);
}

document.addEventListener('keydown', (e) => {
  // leave browser shortcuts alone, but let AltGr (ctrl+alt on Windows) type @ | [ ] { }
  if ((e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState?.('AltGraph')) return;
  const editing = typed !== '' || commanding;
  if (!editing && e.target.closest?.('a') && e.key === 'Enter') return; // a focused link follows
  if (!editing && NAV[e.key]) NAV[e.key]();
  else if (e.key === 'Enter') submit(typed);
  else if (e.key === 'Backspace') typed = typed.slice(0, -1);
  else if (e.key === 'Escape') { typed = ''; commanding = false; }
  else if (e.key === 'ArrowUp' && typedLines.length) typed = typedLines[(typedPos = Math.max(0, typedPos - 1))];
  else if (e.key === 'ArrowDown' && typedLines.length) typed = typedLines[(typedPos = Math.min(typedLines.length, typedPos + 1))] ?? '';
  else if (e.key === ' ' && !editing) return; // let the space bar scroll
  else if (e.key.length === 1) typed += e.key;
  else return;
  e.preventDefault();
  drawTyped();
});

document.addEventListener('paste', (e) => {
  typed += (e.clipboardData?.getData('text') || '').replace(/\s+/g, ' ');
  drawTyped();
});

// Touch screens have no keys: a tap on the prompt asks for the command.
document.addEventListener('click', (e) => {
  if (!matchMedia('(hover: none)').matches) return;
  if (!e.target.closest('#tty, .cursor, body > span:last-of-type')) return;
  const line = window.prompt('(.venv) root@dtaostats.io:/var/www/html#', typed);
  if (line !== null) submit(line);
});

// ---- start ----------------------------------------------------------------

await load();
draw();
schedule();
