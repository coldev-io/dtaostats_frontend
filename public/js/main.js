// Entry point: owns the page state and renders it. Loading (data.js), the
// refresh loop (refresher.js), URL/pins (state.js) and DOM events (events.js)
// live in their own modules.

import { loadConfig } from './config.js';
import { loadSnapshot } from './data.js';
import { buildColumns, changedCells, legacySort, prepareRows } from './columns.js';
import { deregInfo } from './derive.js';
import { bindEvents } from './events.js';
import { dateUtc, duration, esc } from './format.js';
import { createLogger } from './log.js';
import { applyFilter, commandLine, parseFilter, sortRows } from './query.js';
import { createRefresher } from './refresher.js';
import { reportSchema } from './schema.js';
import { PIN_KEY, defaultHidden, initialState, loadPins, presetHidden, savePins, urlFor } from './state.js';
import { textBodyHtml, textHeaderHtml } from './textview.js';
import { bodyHtml, headerHtml, summaryText, toCsv } from './view.js';

const log = createLogger();
const $ = (id) => document.getElementById(id);
const NARROW = window.matchMedia('(max-width: 760px)');

const app = {
  cfg: null,
  loop: null, // refresher
  data: null, // { meta, rows, time, signature }
  columns: [],
  ctx: null, // { cfg, dereg, pinned } handed to the column formatters
  state: null, // { sort, q, hide, view }
  defaults: null, // { sort, hide }
  pinned: loadPins(),
  changed: new Set(),
  shown: [],
  visible: [],
  partial: false,
  lastError: '',
};

// ---------------------------------------------------------------- data

/** One refresh: load, log source problems, ingest. Resolves true when data loaded. */
async function loadOnce() {
  const { snapshot, failed, notes } = await loadSnapshot(app.cfg.sources);
  for (const f of failed) log.warn(`src:${f.url}`, `could not load ${f.url}: ${f.error}`);
  for (const url of snapshot?.loaded || []) if (log.clear(`src:${url}`)) log.info(`src-ok:${url}`, `${url} loads again`);
  for (const n of notes) log[n.level](n.key, n.msg);
  if (snapshot && !notes.length) snapshot.loaded.forEach((url) => log.clear(`mismatch:${url}`));
  app.lastError = failed.map((f) => `${f.url}: ${f.error}`).join('; ');
  app.partial = Boolean(snapshot) && failed.length > 0;
  if (snapshot) ingest(snapshot);
  return Boolean(snapshot);
}

/** Take a freshly loaded snapshot: derive, validate, remember changes, render. */
function ingest(ds) {
  const prev = app.data;
  if (prev && prev.signature === ds.signature) return; // unchanged (typically 304s): nothing to do
  app.ctx = { cfg: app.cfg, dereg: deregInfo(ds.rows, ds.meta, app.cfg), pinned: app.pinned };
  const built = buildColumns(ds.rows, app.ctx);
  reportSchema(log, ds, built, prepareRows(ds.rows, built.columns, app.ctx));

  const changed = prev ? changedCells(prev.rows, ds.rows, built.columns, app.columns) : new Set();
  app.changed = changed;
  if (changed.size) setTimeout(() => { if (app.changed === changed) app.changed = new Set(); }, 4000);
  app.data = ds;
  app.columns = built.columns;
  if (!app.state) openState();
  else if (app.state.hide === app.defaults.hide) {
    // untouched default column set: keep it in sync with columns that appeared
    app.defaults.hide = defaultHidden(app.columns, NARROW.matches);
    app.state.hide = app.defaults.hide;
  }
  render();
  if (!prev && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'center' });
}

// ---------------------------------------------------------------- state

function openState() {
  const { defaults, state, warnings } = initialState(app.columns, app.cfg, location, NARROW.matches);
  warnings.forEach((w) => log.warn('url', w));
  app.defaults = defaults;
  app.state = state;
  $('filter').value = state.q;
  syncUrl();
}

function syncUrl() {
  const url = urlFor(app.state, app.defaults, location);
  if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
}

/** Change part of the view state, update the URL and re-render. */
function update(patch) {
  Object.assign(app.state, patch);
  syncUrl();
  render();
}

const hrefFor = (sort) => urlFor({ ...app.state, sort }, app.defaults, { pathname: './', hash: '' });

/** Clicking a sorted column again reverses it. */
function nextSort(key) {
  const cur = app.state.sort;
  return { key, dir: cur.key === key && cur.dir === 'asc' ? 'desc' : 'asc' };
}

/** Text view header: the original's page names, e.g. "priced" for the price column. */
const pageColumn = (page) => legacySort(`/${page}d.html`)?.key || page;

// ---------------------------------------------------------------- render

function visibleColumns() {
  const hide = new Set(app.state.hide);
  return app.columns.filter((c) => c.available && (!hide.has(c.id) || c.id === 'sn'));
}

/** innerHTML re-renders replace focused controls: remember which one had focus. */
function focusKey() {
  const el = document.activeElement;
  if (el?.dataset?.sort) return `[data-sort="${CSS.escape(el.dataset.sort)}"]`;
  if (el?.dataset?.col) return `[data-col="${CSS.escape(el.dataset.col)}"]`;
  return null;
}

function render() {
  if (!app.data) return;
  const refocus = focusKey();
  const { rows, meta } = app.data;
  const { sort, q } = app.state;
  const { predicates, errors } = parseFilter(q, app.columns);
  app.shown = sortRows(applyFilter(rows, predicates, app.ctx), sort.key, sort.dir);
  app.visible = visibleColumns();

  const text = app.state.view === 'text';
  $('grid').hidden = text;
  $('text').hidden = !text;
  $('view-toggle').textContent = text ? '[t]able' : '[t]ext';
  if (text) {
    $('text-head').innerHTML = textHeaderHtml((page) => hrefFor(nextSort(pageColumn(page))), pageColumn);
    $('text-body').innerHTML = textBodyHtml(app.shown, app.ctx);
    $('head').innerHTML = '';
    $('body').innerHTML = '';
  } else {
    $('head').innerHTML = headerHtml(app.visible, sort, hrefFor);
    $('body').innerHTML = bodyHtml(app.shown, app.visible, app.ctx, app.changed);
    $('text-head').innerHTML = '';
    $('text-body').innerHTML = '';
  }
  markTarget();
  $('summary').textContent = summaryText(meta, rows, app.shown);
  $('count').textContent = `${app.shown.length}/${rows.length} subnets`;
  $('cmd').textContent = commandLine(sort, app.defaults.sort, sort.key);
  $('filter-error').textContent = errors.length ? `grep: ${errors.join('; ')}` : '';
  $('filter').classList.toggle('problem', errors.length > 0);
  renderStatus();
  if (!$('colpicker').hidden) renderColumnPicker();
  if (refocus) document.querySelector(refocus)?.focus();
}

/**
 * Rows are rendered after the page loaded, so the browser's :target never
 * matches a #snNN link opened from outside; mirror it with a class.
 */
function markTarget() {
  document.querySelectorAll('.target').forEach((el) => el.classList.remove('target'));
  const m = /^#sn(\d+)$/.exec(location.hash);
  if (m) document.getElementById(`sn${m[1]}`)?.classList.add('target');
}

function renderStatus() {
  const t = app.data?.time;
  let clock = 'loading ...';
  if (t) clock = dateUtc(t);
  else if (app.data) clock = 'time unknown';
  else if (app.lastError) clock = 'no data';
  $('clock').textContent = clock;
  $('clock').classList.toggle('problem', !app.data && Boolean(app.lastError));
  if (!app.data) $('count').textContent = 'no subnets';

  const age = t ? Date.now() / 1000 - t : null;
  const stale = age !== null && age > app.cfg.staleSeconds;
  $('age').textContent = age !== null ? `(data ${duration(age)} old${stale ? ', stale' : ''})` : '';
  $('age').classList.toggle('problem', stale);

  const { paused, nextRefreshAt, loading } = app.loop;
  let r = 'auto-refresh off';
  if (paused) r = 'auto-refresh paused';
  else if (nextRefreshAt) r = `refresh in ${duration((nextRefreshAt - Date.now()) / 1000)}`;
  $('refresh-in').textContent = r;
  document.body.classList.toggle('loading', loading);
  $('pause').textContent = paused ? '[p]lay' : '[p]ause';

  const status = $('status');
  status.hidden = !app.lastError;
  if (!app.lastError) return;
  status.textContent = app.partial
    ? `warning: ${app.lastError} - showing the other source(s) only`
    : `error: ${app.lastError}${app.data ? ' - showing the last good data' : ''}`;
  status.classList.toggle('problem', !app.partial);
  status.classList.toggle('warn', app.partial);
}

function renderColumnPicker() {
  const hide = new Set(app.state.hide);
  const groups = { classic: 'dtaostats.io columns', extra: 'added', generic: 'other fields in the data' };
  const checkbox = (c) => {
    const on = !hide.has(c.id) && c.available ? ' checked' : '';
    const off = c.available ? '' : ' disabled';
    return `<label title="${esc(c.title)}"><input type="checkbox" data-col="${esc(c.id)}"${on}${off}> `
      + `${esc(c.label)}${c.available ? '' : ' (no data)'}</label>`;
  };
  $('colpicker-list').innerHTML = Object.entries(groups).map(([g, title]) => {
    const items = app.columns.filter((c) => c.group === g && c.id !== 'sn').map(checkbox);
    return items.length ? `<fieldset><legend>${title}</legend>${items.join('')}</fieldset>` : '';
  }).join('');
}

// ---------------------------------------------------------------- actions

function exportCsv() {
  if (!app.data) return;
  const blob = new Blob([toCsv(app.shown, app.visible)], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dtaostats-${app.data.meta.block ?? 'view'}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Pin/unpin the subnet of a row (kept in localStorage). */
function togglePin(row) {
  const sn = Number(row.dataset.sn);
  if (app.pinned.has(sn)) app.pinned.delete(sn); else app.pinned.add(sn);
  row.classList.toggle('highlight', app.pinned.has(sn));
  savePins(app.pinned);
  if (/\bpinned\b/.test(app.state.q)) render();
}

/** Keyboard pinning: the row holding the focus (e.g. a tabbed-to link), else the #snNN row. */
function pinFocusedRow() {
  const row = document.activeElement?.closest?.('[data-sn]') || document.querySelector('[data-sn].target');
  if (row) togglePin(row);
}

function togglePanel(id) {
  const el = $(id);
  el.hidden = !el.hidden;
  if (id === 'colpicker' && !el.hidden) renderColumnPicker();
}

const ACTIONS = {
  refresh: () => app.loop.refresh(),
  pause: () => { app.loop.togglePause(); renderStatus(); },
  columns: () => togglePanel('colpicker'),
  help: () => togglePanel('help'),
  export: exportCsv,
  view: () => update({ view: app.state.view === 'text' ? 'table' : 'text' }),
};

const KEYS = {
  '/': () => $('filter').focus(),
  r: ACTIONS.refresh,
  p: ACTIONS.pause,
  c: ACTIONS.columns,
  e: ACTIONS.export,
  '?': ACTIONS.help,
  t: ACTIONS.view,
  '*': pinFocusedRow,
  Escape: () => { $('help').hidden = true; $('colpicker').hidden = true; },
};

const HANDLERS = {
  action: (name) => ACTIONS[name]?.(),
  preset: (name) => update({ hide: presetHidden(app.columns, name) }),
  sort: (key) => update({ sort: nextSort(key) }),
  pin: togglePin,
  filter: (q) => update({ q }),
  column: (id, checked) => {
    const hide = new Set(app.state.hide);
    if (checked) hide.delete(id); else hide.add(id);
    update({ hide: [...hide] });
  },
  key: (name) => (KEYS[name] ? (KEYS[name](), true) : false),
  hashchange: markTarget,
  storage: (e) => {
    if (e.key !== PIN_KEY) return;
    app.pinned = loadPins();
    if (app.ctx) app.ctx.pinned = app.pinned;
    render();
  },
};

// ---------------------------------------------------------------- boot

async function main() {
  app.cfg = await loadConfig((msg) => log.warn('config', msg));
  const host = app.cfg.promptHost || location.hostname || 'localhost';
  document.querySelectorAll('.host').forEach((el) => { el.textContent = host; });
  for (const a of document.querySelectorAll('a[data-source]')) {
    const url = app.cfg.sources.find((s) => s.endsWith(a.dataset.source));
    if (url) { a.href = url; a.textContent = new URL(url, location.href).href; }
  }
  app.loop = createRefresher({
    intervalSeconds: app.cfg.refreshSeconds,
    run: loadOnce,
    onError: (e) => {
      app.lastError = `unexpected error: ${e.message}`;
      log.error('exception', `${e.message}\n${e.stack || ''}`);
    },
    onSettled: renderStatus,
  });
  bindEvents(HANDLERS);
  setInterval(renderStatus, 1000);
  await app.loop.refresh();
}

main();
