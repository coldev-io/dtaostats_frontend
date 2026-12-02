// dtaostats frontend: loads dtaostats.json (+ dtaostats.csv when present), renders
// the terminal grid, and keeps it current. No framework, no build step.

import { DEFAULT_SORT, sortSubnets, visibleColumns } from './columns.js';
import { parseCsv } from './csv.js';
import { age, utcDate } from './format.js';
import { matcher } from './filter.js';
import { DEFAULT_CHAIN, buildModel, hasField } from './model.js';
import { detailsHtml, headerHtml, parseRoute, routePath, rowHtml, summaryText } from './view.js';

const DEFAULTS = {
  jsonUrl: 'dtaostats.json',
  csvUrl: 'dtaostats.csv',
  refreshSeconds: 60,
  staleSeconds: 1800,
  chartUrl: 'https://taostats.io/subnets/{netuid}/chart',
  chain: DEFAULT_CHAIN,
};

const $ = (id) => document.getElementById(id);
const log = (message) => console.info(`[dtaostats] ${message}`);

const state = {
  config: DEFAULTS,
  model: null,
  sort: { ...DEFAULT_SORT },
  filter: '',
  open: new Set(),
  failures: 0,
  scrolledToHash: false,
};

async function loadConfig() {
  try {
    const response = await fetch('config.json', { cache: 'no-cache' });
    if (!response.ok) return DEFAULTS;
    const custom = await response.json();
    return { ...DEFAULTS, ...custom, chain: { ...DEFAULT_CHAIN, ...custom.chain } };
  } catch {
    return DEFAULTS;
  }
}

async function fetchText(url, required) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) {
    if (required) throw new Error(`${url}: HTTP ${response.status}`);
    return null;
  }
  return response.text();
}

async function loadModel(config) {
  const [jsonText, csvText] = await Promise.all([
    fetchText(config.jsonUrl, true),
    fetchText(config.csvUrl, false).catch(() => null),
  ]);
  const json = JSON.parse(jsonText);
  return buildModel(json, csvText ? parseCsv(csvText) : [], config.chain);
}

const chartUrl = (netuid) => state.config.chartUrl.replace('{netuid}', String(netuid));

function renderClock() {
  const { model } = state;
  if (!model) return;
  const stale = Date.now() / 1000 - (model.time ?? 0);
  const warning = stale > state.config.staleSeconds
    ? `<span class="problem"> (stale: data is ${age(stale)} old)</span>` : '';
  $('clock').innerHTML = `${utcDate(model.time)}${warning}`;
}

function renderCommand() {
  const { route, dir } = state.sort;
  const sortFlag = route === DEFAULT_SORT.route && dir === DEFAULT_SORT.dir
    ? '' : ` --sort ${route}${dir === 'u' ? ' --ascending' : ''}`;
  $('flags').textContent = sortFlag;
  $('grep').hidden = state.filter === '' && document.activeElement !== $('filter');
}

function renderRows() {
  const { model } = state;
  if (!model) return;
  const columns = visibleColumns(model.subnets, hasField);
  const ctx = { chartUrl };
  const keep = matcher(state.filter);
  const rows = sortSubnets(model.subnets.filter(keep), state.sort);
  $('thead').innerHTML = headerHtml(columns, state.sort);
  $('rows').innerHTML = rows.length
    ? rows.map((s) => rowHtml(s, columns, ctx) + (state.open.has(s.netuid) ? `\n${detailsHtml(s, ctx)}` : '')).join('\n')
    : `<span class="problem">grep: no subnet matches "${state.filter.replace(/[<>&"]/g, '')}"</span>`;
  $('summary').textContent = summaryText(model, rows.length);
  renderCommand();
  if (!state.scrolledToHash && location.hash) {
    state.scrolledToHash = true;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'center' });
  }
}

function setStatus(text) {
  $('status').textContent = text;
  $('status').hidden = text === '';
}

async function refresh() {
  try {
    const model = await loadModel(state.config);
    const isNew = model.block !== state.model?.block;
    const first = state.model === null;
    state.model = model;
    state.failures = 0;
    setStatus('');
    if (isNew) {
      renderRows();
      log(`block ${model.block}: ${model.subnets.length} subnets`);
      if (!first) {
        $('clock').classList.remove('fresh');
        void $('clock').offsetWidth; // restart the animation
        $('clock').classList.add('fresh');
      }
    }
    renderClock();
  } catch (error) {
    state.failures += 1;
    const message = error instanceof Error ? error.message : String(error);
    setStatus(`curl: (22) ${message} - retrying in ${state.config.refreshSeconds}s`);
    console.warn(`[dtaostats] load failed (${state.failures}x): ${message}`);
  }
}

function setSort(sort) {
  state.sort = sort;
  history.pushState(null, '', routePath(sort));
  renderRows();
}

function toggleDetails(netuid) {
  if (state.open.has(netuid)) state.open.delete(netuid);
  else state.open.add(netuid);
  renderRows();
}

function bindEvents() {
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const sortLink = target?.closest('a[data-route]');
    if (sortLink) {
      event.preventDefault();
      setSort({ route: sortLink.dataset.route, dir: sortLink.dataset.dir });
      return;
    }
    const row = target?.closest('i.row');
    if (row && !target.closest('a[target]') && !window.getSelection()?.toString()) {
      toggleDetails(Number(row.dataset.netuid));
    }
  });
  const filter = $('filter');
  filter.addEventListener('input', () => {
    state.filter = filter.value;
    renderRows();
  });
  filter.addEventListener('blur', renderCommand);
  document.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLInputElement;
    if (event.key === '/' && !typing) {
      event.preventDefault();
      $('grep').hidden = false;
      filter.focus();
    } else if (event.key === 'Escape') {
      filter.value = '';
      state.filter = '';
      state.open.clear();
      filter.blur();
      renderRows();
    }
  });
  window.addEventListener('popstate', () => {
    state.sort = parseRoute(location.pathname);
    renderRows();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
}

async function main() {
  state.sort = parseRoute(location.pathname);
  state.config = await loadConfig();
  bindEvents();
  await refresh();
  setInterval(() => {
    if (!document.hidden) refresh();
  }, state.config.refreshSeconds * 1000);
  setInterval(renderClock, 30_000);
}

if (typeof document !== 'undefined') main();
