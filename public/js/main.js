// Entry point: owns the page state and renders it. Loading (data.js), the
// refresh loop (refresher.js), URL/pins (state.js) and DOM events (events.js)
// live in their own modules.

import { formatCommand, parseCommand } from './cli.js';
import { loadConfig } from './config.js';
import { loadSnapshot } from './data.js';
import { buildColumns, changedCells, legacySort, prepareRows } from './columns.js';
import { deregInfo } from './derive.js';
import { bindEvents } from './events.js';
import { dateUtc, duration, esc } from './format.js';
import { createLogger } from './log.js';
import { applyFilter, parseFilter, sortRows } from './query.js';
import { createRefresher } from './refresher.js';
import { reportSchema } from './schema.js';
import { PIN_KEY, defaultHidden, initialState, loadPins, presetHidden, savePins, urlFor } from './state.js';
import { compactTextHtml, textBodyHtml, textHeaderHtml } from './textview.js';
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
  cmdError: '', // last error of an edited command line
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

/** The prompt line shows the command for the current view, unless it is being edited. */
function showCommand(force = false) {
  const cmd = $('cmd');
  if (force || document.activeElement !== cmd) cmd.value = formatCommand(app.state, app.defaults);
}

/** An edited command line: apply it if it parses; on Enter also report errors and tidy it up. */
function runCommand(text, final) {
  if (!app.state) return;
  const parsed = parseCommand(text, app.columns.filter((c) => c.available), app.defaults);
  if (parsed.error) {
    if (final) { app.cmdError = parsed.error; render(); }
    return;
  }
  app.cmdError = '';
  if (parsed.help) $('help').hidden = false;
  update(parsed.state);
  if (final) showCommand(true);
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
  const { sort, q } = app.state;
  const { predicates, errors } = parseFilter(q, app.columns);
  const then = app.columns.find((c) => c.id === sort.key)?.then;
  app.shown = sortRows(applyFilter(rows, predicates, app.ctx), sort.key, sort.dir, then);
  app.visible = visibleColumns();

  const text = app.state.view === 'text';
  $('grid').hidden = text;
  $('text').hidden = !text;
  $('view-toggle').textContent = text ? 't table' : 't text';
  if (text) {
    if (NARROW.matches) {
      // phones: the same fixed-width lines, compact column set
      const hidden = new Set(presetHidden(app.columns, 'compact'));
      const cols = app.columns.filter((c) => c.available && !hidden.has(c.id));
      const { head, body } = compactTextHtml(app.shown, cols, app.ctx, (key) => hrefFor(nextSort(key)));
      $('text-head').innerHTML = head;
      $('text-body').innerHTML = body;
    } else {
      $('text-head').innerHTML = textHeaderHtml((page) => hrefFor(nextSort(pageColumn(page))), pageColumn);
      $('text-body').innerHTML = textBodyHtml(app.shown, app.ctx);
    }
    renderScreenReaderTable(sort);
    $('head').innerHTML = '';
    $('body').innerHTML = '';
  } else {
    $('head').innerHTML = headerHtml(app.visible, sort, hrefFor);
    $('body').innerHTML = bodyHtml(app.shown, app.visible, app.ctx, app.changed);
    $('text-head').innerHTML = '';
    $('text-body').innerHTML = '';
    $('sr-head').innerHTML = '';
    $('sr-body').innerHTML = '';
  }
  markTarget();
  $('summary').textContent = summaryText(meta, rows, app.shown);
  // the count only matters while a grep hides subnets
  $('count').textContent = app.shown.length < rows.length ? `${app.shown.length}/${rows.length} subnets, ` : '';
  showCommand();
  $('cmd-error').textContent = app.cmdError || (errors.length ? `grep: ${errors.join('; ')}` : '');
  renderStatus();
  if (!$('colpicker').hidden) renderColumnPicker();
  if (refocus) document.querySelector(refocus)?.focus();
}

/**
 * Fixed-width lines read badly in a screen reader. In the text view they are
 * hidden from assistive technology, and a visually hidden table with the same
 * rows and the classic columns stands in for them. Links in the hidden table
 * stay usable from the reader's browse mode but are kept out of the tab order,
 * so sighted keyboard users never land on something invisible.
 */
function renderScreenReaderTable(sort) {
  const label = app.columns.find((c) => c.id === sort.key)?.label || sort.key;
  $('sr-caption').textContent = `${app.shown.length} subnets, sorted by ${label}, `
    + `${sort.dir === 'asc' ? 'ascending' : 'descending'}. Edit the command line to sort and filter.`;
  $('sr-head').innerHTML = headerHtml(app.visible, sort, hrefFor);
  // the visible lines own the #snNN ids
  $('sr-body').innerHTML = bodyHtml(app.shown, app.visible, app.ctx, null).replace(/<tr id="sn\d+"/g, '<tr');
  for (const a of document.querySelectorAll('#sr-table a, #text a')) a.tabIndex = -1;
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
  if (!app.data) $('count').textContent = 'no subnets, ';

  const age = t ? Date.now() / 1000 - t : null;
  const stale = age !== null && age > app.cfg.staleSeconds;
  $('age').textContent = age !== null ? `data ${duration(age)} old${stale ? ' (STALE)' : ''}, ` : '';
  $('age').classList.toggle('problem', stale);

  const { paused, nextRefreshAt, loading } = app.loop;
  let r = 'auto-refresh off';
  if (paused) r = 'auto-refresh paused';
  else if (nextRefreshAt) r = `refresh in ${duration((nextRefreshAt - Date.now()) / 1000)}`;
  $('refresh-in').textContent = r;
  document.body.classList.toggle('loading', loading);
  $('pause').textContent = paused ? '[p]lay' : '[p]ause';
  $('pause').setAttribute('aria-label', paused ? 'resume auto-refresh' : 'pause auto-refresh');

  const status = $('status');
  status.hidden = !app.lastError;
  if (!app.lastError) return;
  status.textContent = app.partial
    ? `tokenomics.py: warning: ${app.lastError}; showing the other source(s) only`
    : `tokenomics.py: error: ${app.lastError}${app.data ? '; showing the last good data' : ''}`;
  status.classList.toggle('problem', !app.partial);
  status.classList.toggle('warn', app.partial);
}

/** `--columns` output: one [x]/[ ] toggle per column, as clickable text. */
function renderColumnPicker() {
  const list = $('colpicker-list');
  if (app.state.view === 'text') {
    list.innerHTML = '<span class="dim"># the text view prints the original fixed columns;</span> '
      + '<button type="button" data-act="view">t table</button> <span class="dim">lets you choose them</span>';
    return;
  }
  const hide = new Set(app.state.hide);
  const groups = { classic: 'dtaostats.io columns', extra: 'added', generic: 'other fields in the data' };
  const toggle = (c) => {
    const mark = !c.available ? '-' : hide.has(c.id) ? ' ' : 'x';
    const off = c.available ? '' : ' aria-disabled="true"';
    return `<button type="button" data-col="${esc(c.id)}" title="${esc(c.title)}${c.available ? '' : ' (no data)'}"`
      + ` aria-pressed="${mark === 'x'}"${off}>[${mark}] ${esc(c.label)}</button>`;
  };
  const presets = ['classic', 'compact', 'all'].map((p) => `<button type="button" data-preset="${p}">${p}</button>`);
  list.innerHTML = `<div class="dim"># presets: ${presets.join('  ')}   <button type="button" data-act="columns">close</button></div>`
    + Object.entries(groups).map(([g, title]) => {
      const items = app.columns.filter((c) => c.group === g && c.id !== 'sn').map(toggle);
      return items.length ? `<div><span class="dim"># ${title}:</span> ${items.join(' ')}</div>` : '';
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
  grep: focusGrep,
};

/** `/`: edit the command line, with the cursor after "| grep ". */
function focusGrep() {
  const cmd = $('cmd');
  if (!cmd.value.includes('|')) cmd.value += ' | grep ';
  cmd.focus();
  cmd.setSelectionRange(cmd.value.length, cmd.value.length);
}

const KEYS = {
  '/': focusGrep,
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
  command: runCommand,
  commandReset: () => {
    app.cmdError = '';
    showCommand(true);
    render();
  },
  column: (id) => {
    const hide = new Set(app.state.hide);
    if (hide.has(id)) hide.delete(id); else hide.add(id);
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
  NARROW.addEventListener('change', render); // phone layout on rotation / resize
  setInterval(renderStatus, 1000);
  await app.loop.refresh();
}

main();
