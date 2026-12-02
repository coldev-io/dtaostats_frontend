// Entry point: wires data loading, view state and DOM events together.

import { loadConfig } from './config.js';
import { loadSources, mergeDatasets } from './data.js';
import { buildColumns, changedCells, legacySort, prepareRows } from './columns.js';
import { deregInfo, inferredDeregRules } from './derive.js';
import { dateUtc, duration, esc } from './format.js';
import { createLogger } from './log.js';
import { applyFilter, commandLine, decodeState, encodeState, parseFilter, sortRows } from './query.js';
import { bodyHtml, headerHtml, summaryText, toCsv } from './view.js';

const log = createLogger();
const $ = (id) => document.getElementById(id);
const PIN_KEY = 'dtaostats.pinned';
const COMPACT = ['sn', 'price', 'mprice', 'dereg', 'tao_in', 'apy', 'net_yield', 'est_yield'];
const NARROW = window.matchMedia('(max-width: 760px)');

const app = {
  cfg: null,
  data: null, // { meta, rows, time, signature }
  columns: [],
  ctx: null,
  state: { sort: null, q: '', hide: [] },
  defaults: { sort: null, hide: [] },
  pinned: loadPins(),
  changed: new Set(),
  paused: false,
  nextRefreshAt: 0,
  failures: 0,
  timer: 0,
  loading: false,
  partial: false,
  lastError: '',
};

function loadPins() {
  try {
    const v = JSON.parse(localStorage.getItem(PIN_KEY) || '[]');
    return new Set(Array.isArray(v) ? v.filter(Number.isInteger) : []);
  } catch { return new Set(); }
}

function savePins() {
  try { localStorage.setItem(PIN_KEY, JSON.stringify([...app.pinned])); } catch { /* private mode */ }
}

// ---------------------------------------------------------------- data

async function refresh() {
  if (app.loading) return;
  clearTimeout(app.timer);
  app.loading = true;
  document.body.classList.add('loading');
  try {
    const { ok, failed } = await loadSources(app.cfg.sources);
    for (const f of failed) log.warn(`src:${f.url}`, `could not load ${f.url}: ${f.error}`);
    for (const o of ok) if (log.clear(`src:${o.url}`)) log.info(`src-ok:${o.url}`, `${o.url} loads again`);
    app.lastError = failed.map((f) => `${f.url}: ${f.error}`).join('; ');
    app.partial = ok.length > 0 && failed.length > 0;
    if (ok.length) {
      // keep the configured precedence order (sources[0] wins on conflicts)
      ok.sort((a, b) => app.cfg.sources.indexOf(a.url) - app.cfg.sources.indexOf(b.url));
      const merged = mergeDatasets(ok);
      for (const n of merged.notes) log[n.level](n.key, n.msg);
      if (!merged.notes.length) ok.forEach((o) => log.clear(`mismatch:${o.url}`));
      const time = typeof merged.meta.time === 'number' ? merged.meta.time : Math.max(0, ...ok.map((o) => o.lastModified || 0)) || null;
      // what was merged, and in which version: a source that recovers or
      // re-syncs within the same block must still trigger a re-render
      const signature = [merged.meta.block, time, ...ok.map((o) => `${o.url}@${o.version}`), ...merged.notes.map((n) => n.key)].join('|');
      ingest({ ...merged, time, signature });
      app.failures = 0;
    } else app.failures++;
  } catch (e) {
    // never let one bad snapshot stop the refresh loop
    app.failures++;
    app.lastError = `unexpected error: ${e.message}`;
    log.error('exception', `${e.message}\n${e.stack || ''}`);
  } finally {
    app.loading = false;
    document.body.classList.remove('loading');
    schedule();
    renderStatus();
  }
}

function schedule() {
  clearTimeout(app.timer);
  const base = app.cfg.refreshSeconds;
  if (!(base > 0) || app.paused) { app.nextRefreshAt = 0; return; }
  // back off on repeated failures: 1x, 2x, 4x ... (the backoff, not the base interval, stops at 10 minutes)
  const backoff = app.failures ? Math.min(base * 2 ** Math.min(app.failures, 6), Math.max(base, 600)) : base;
  const delay = Math.max(5, backoff) * 1000;
  app.nextRefreshAt = Date.now() + delay;
  app.timer = setTimeout(() => { if (!document.hidden) refresh(); }, delay);
}

/** Take a freshly loaded dataset: derive, validate, remember changes, render. */
function ingest(ds) {
  const prev = app.data;
  if (prev && prev.signature === ds.signature) return; // unchanged (typically 304s): nothing to do
  const dereg = deregInfo(ds.rows, ds.meta, app.cfg);
  app.ctx = { cfg: app.cfg, dereg, pinned: app.pinned };
  const { columns, missing, unknown } = buildColumns(ds.rows, app.ctx);
  const typeIssues = prepareRows(ds.rows, columns, app.ctx);
  reportSchema(ds, missing, unknown, typeIssues);

  const changed = prev ? changedCells(prev.rows, ds.rows, columns, app.columns) : new Set();
  app.changed = changed;
  if (changed.size) setTimeout(() => { if (app.changed === changed) app.changed = new Set(); }, 4000);
  app.data = ds;
  app.columns = columns;
  if (!app.defaults.sort) initDefaults();
  else if (app.state.hide === app.defaults.hide) {
    // untouched default column set: keep it in sync with columns that appeared
    app.defaults.hide = defaultHidden();
    app.state.hide = app.defaults.hide;
  }
  render();
  if (!prev && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'center' });
}

function reportSchema(ds, missing, unknown, typeIssues) {
  if (typeof ds.meta.block !== 'number') log.warn('meta:block', 'no numeric "block" in the data; block number unknown');
  else log.clear('meta:block');
  if (missing.length) {
    log.warn('missing', `${missing.length} column(s) of dtaostats.io have no data and are hidden: ${missing.map((c) => `${c.label} (${(c.src || []).join('|') || 'derived'})`).join(', ')}`);
  }
  const inferred = inferredDeregRules(ds.rows);
  if (inferred.length) log.info('dereg', `dereg column: no backend field for ${inferred.join(', ')}; using the rules inferred from dtaostats.io (see config.js)`);
  if (unknown.length) log.info('unknown', `${unknown.length} field(s) without a column of their own, offered in the column picker: ${unknown.join(', ')}`);
  for (const [id, sns] of typeIssues) {
    log.warn(`type:${id}`, `column "${id}" has non-numeric values for ${sns.length} subnet(s) (sn ${sns.slice(0, 5).join(', ')}${sns.length > 5 ? ', ...' : ''}); shown blank`);
  }
}

// ---------------------------------------------------------------- state

function initDefaults() {
  const avail = (k) => app.columns.some((c) => c.id === k && c.available);
  app.defaults.sort = app.cfg.defaultSort.find((s) => avail(s.key)) || { key: 'sn', dir: 'asc' };
  app.defaults.hide = defaultHidden();
  const fromUrl = decodeState(location.search, legacySort(location.pathname));
  if (fromUrl.sort && !avail(fromUrl.sort.key)) {
    log.warn('url:sort', `sort column "${fromUrl.sort.key}" from the URL has no data; using the default sort`);
    fromUrl.sort = null;
  }
  app.state = {
    sort: fromUrl.sort || app.defaults.sort,
    q: fromUrl.q,
    hide: fromUrl.hide ?? app.defaults.hide,
  };
  $('filter').value = app.state.q;
  syncUrl();
}

/** Columns hidden by a preset: classic = the dtaostats.io page, compact = phones, all. */
function presetHidden(name) {
  if (name === 'all') return [];
  const keep = name === 'compact' ? (c) => COMPACT.includes(c.id) : (c) => c.group === 'classic';
  return app.columns.filter((c) => !keep(c)).map((c) => c.id);
}

/**
 * The default view is the dtaostats.io page (compact on phones); added and
 * unknown fields are one click away in the column picker.
 */
function defaultHidden() {
  return presetHidden(NARROW.matches ? 'compact' : 'classic');
}

function hrefFor(sort) {
  return `./${encodeState({ ...app.state, sort }, app.defaults)}`;
}

function syncUrl() {
  const url = `${location.pathname.replace(/[^/]*$/, '')}${encodeState(app.state, app.defaults)}${location.hash}`;
  if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
}

function setSort(sort) {
  app.state.sort = sort;
  syncUrl();
  render();
}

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
  const cols = visibleColumns();
  const { predicates, errors } = parseFilter(app.state.q, app.columns);
  const shown = sortRows(applyFilter(rows, predicates, app.ctx), app.state.sort.key, app.state.sort.dir);
  app.shown = shown;
  app.visible = cols;

  $('head').innerHTML = headerHtml(cols, app.state.sort, hrefFor);
  $('body').innerHTML = bodyHtml(shown, cols, app.ctx, app.changed);
  markTarget();
  $('summary').textContent = summaryText(meta, rows, shown);
  $('count').textContent = `${shown.length}/${rows.length} subnets`;
  const sortCol = app.columns.find((c) => c.id === app.state.sort.key);
  $('cmd').textContent = commandLine(app.state.sort, app.defaults.sort, sortCol ? sortCol.id : app.state.sort.key);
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
  document.querySelectorAll('#body tr.target').forEach((tr) => tr.classList.remove('target'));
  const m = /^#sn(\d+)$/.exec(location.hash);
  if (m) document.getElementById(`sn${m[1]}`)?.classList.add('target');
}

function renderStatus() {
  const now = Date.now() / 1000;
  const t = app.data?.time;
  let clock = 'loading ...';
  if (t) clock = dateUtc(t);
  else if (app.data) clock = 'time unknown';
  else if (app.lastError) clock = 'no data';
  $('clock').textContent = clock;
  $('clock').classList.toggle('problem', !app.data && Boolean(app.lastError));
  if (!app.data) $('count').textContent = 'no subnets';
  const age = t ? now - t : null;
  const stale = age !== null && age > app.cfg.staleSeconds;
  $('age').textContent = age !== null ? `(data ${duration(age)} old${stale ? ', stale' : ''})` : '';
  $('age').classList.toggle('problem', stale);
  let r = 'auto-refresh off';
  if (app.paused) r = 'auto-refresh paused';
  else if (app.nextRefreshAt) r = `refresh in ${duration((app.nextRefreshAt - Date.now()) / 1000)}`;
  $('refresh-in').textContent = r;
  $('pause').textContent = app.paused ? '[p]lay' : '[p]ause';
  const status = $('status');
  if (app.lastError) {
    status.textContent = app.partial
      ? `warning: ${app.lastError} - showing the other source(s) only`
      : `error: ${app.lastError}${app.data ? ' - showing the last good data' : ''}`;
    status.classList.toggle('problem', !app.partial);
    status.classList.toggle('warn', app.partial);
    status.hidden = false;
  } else status.hidden = true;
}

function renderColumnPicker() {
  const hide = new Set(app.state.hide);
  const groups = { classic: 'dtaostats.io columns', extra: 'added', generic: 'other fields in the data' };
  const html = Object.entries(groups).map(([g, title]) => {
    const items = app.columns.filter((c) => c.group === g && c.id !== 'sn').map((c) => {
      const dis = c.available ? '' : ' disabled';
      return `<label title="${esc(c.title)}"><input type="checkbox" data-col="${esc(c.id)}"${!hide.has(c.id) && c.available ? ' checked' : ''}${dis}> ${esc(c.label)}${c.available ? '' : ' (no data)'}</label>`;
    });
    return items.length ? `<fieldset><legend>${title}</legend>${items.join('')}</fieldset>` : '';
  }).join('');
  $('colpicker-list').innerHTML = html;
}

// ---------------------------------------------------------------- actions

function setHidden(hide) {
  app.state.hide = [...new Set(hide)];
  syncUrl();
  render();
}

function applyPreset(name) {
  setHidden(presetHidden(name));
}

function exportCsv() {
  if (!app.shown) return;
  const blob = new Blob([toCsv(app.shown, app.visible)], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dtaostats-${app.data.meta.block ?? 'view'}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Pin/unpin the subnet of a table row (kept in localStorage). */
function togglePin(tr) {
  const sn = Number(tr.dataset.sn);
  if (app.pinned.has(sn)) app.pinned.delete(sn); else app.pinned.add(sn);
  tr.classList.toggle('highlight', app.pinned.has(sn));
  savePins();
  if (/\bpinned\b/.test(app.state.q)) render();
}

/** Keyboard pinning: the row holding the focus (e.g. a tabbed-to link), else the #snNN row. */
function pinFocusedRow() {
  const tr = document.activeElement?.closest?.('#body tr') || document.querySelector('#body tr.target');
  if (tr) togglePin(tr);
}

function togglePause() {
  app.paused = !app.paused;
  if (app.paused) { clearTimeout(app.timer); app.nextRefreshAt = 0; } else refresh();
  renderStatus();
}

function togglePanel(id) {
  const el = $(id);
  el.hidden = !el.hidden;
  if (id === 'colpicker' && !el.hidden) renderColumnPicker();
}

const ACTIONS = {
  refresh: () => refresh(),
  pause: togglePause,
  columns: () => togglePanel('colpicker'),
  help: () => togglePanel('help'),
  export: exportCsv,
};

function bindEvents() {
  document.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) { e.preventDefault(); ACTIONS[act.dataset.act]?.(); return; }
    const preset = e.target.closest('[data-preset]');
    if (preset) { applyPreset(preset.dataset.preset); return; }
    const sortLink = e.target.closest('th a[data-sort]');
    if (sortLink && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
      e.preventDefault();
      const key = sortLink.dataset.sort;
      const cur = app.state.sort;
      setSort({ key, dir: cur.key === key && cur.dir === 'asc' ? 'desc' : 'asc' });
      return;
    }
    // click on a row (outside links, not while selecting text) pins it
    const tr = e.target.closest('#body tr');
    if (tr && !e.target.closest('a') && !String(window.getSelection())) togglePin(tr);
  });

  $('colpicker-list').addEventListener('change', (e) => {
    const id = e.target.dataset.col;
    if (!id) return;
    const hide = new Set(app.state.hide);
    if (e.target.checked) hide.delete(id); else hide.add(id);
    setHidden([...hide]);
  });

  let debounce = 0;
  $('filter').addEventListener('input', (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      app.state.q = e.target.value.trim();
      syncUrl();
      render();
    }, 120);
  });

  document.addEventListener('keydown', (e) => {
    const typing = e.target.matches('input, textarea, select');
    if (e.key === 'Escape') {
      if (typing && e.target.id === 'filter') { e.target.value = ''; e.target.dispatchEvent(new Event('input')); e.target.blur(); }
      $('help').hidden = true;
      $('colpicker').hidden = true;
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const keys = { '/': () => $('filter').focus(), r: ACTIONS.refresh, p: ACTIONS.pause, c: ACTIONS.columns, e: ACTIONS.export, '?': ACTIONS.help, '*': pinFocusedRow };
    if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !app.paused && app.cfg.refreshSeconds && Date.now() >= app.nextRefreshAt) refresh();
  });

  window.addEventListener('hashchange', markTarget);

  window.addEventListener('storage', (e) => {
    if (e.key !== PIN_KEY) return;
    app.pinned = loadPins();
    if (app.ctx) app.ctx.pinned = app.pinned;
    render();
  });
}

// ---------------------------------------------------------------- boot

async function main() {
  app.cfg = await loadConfig((msg) => log.warn('config', msg));
  const host = app.cfg.promptHost || location.hostname || 'localhost';
  document.querySelectorAll('.host').forEach((el) => { el.textContent = host; });
  for (const a of document.querySelectorAll('a[data-source]')) {
    const url = app.cfg.sources.find((s) => s.endsWith(a.dataset.source));
    if (url) { a.href = url; a.textContent = new URL(url, location.href).href; }
  }
  bindEvents();
  setInterval(renderStatus, 1000);
  await refresh();
}

main();
