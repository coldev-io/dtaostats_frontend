// Page controller: state, URL handling, refresh loop and user interaction.

import config from './config.js';
import { load } from './data.js';
import {
  columnById, sortRows, matchesFilter, visibleColumns, DEFAULT_SORT,
} from './columns.js';
import {
  renderHead, renderBody, renderStatus, renderFooter,
} from './render.js';

const PIN_KEY = 'dtaostats.pinned';

const nodes = {
  date: document.getElementById('date'),
  step: document.getElementById('step'),
  status: document.getElementById('status'),
  filter: document.getElementById('filter'),
  wide: document.getElementById('wide'),
  thead: document.querySelector('#stats thead'),
  tbody: document.querySelector('#stats tbody'),
  footer: document.getElementById('footer'),
};

const state = {
  model: null,
  error: null,
  loadedAt: null,
  sort: { ...DEFAULT_SORT },
  filter: '',
  wide: false,
  pins: readPins(),
  scrolledToHash: false,
};

// ------------------------------------------------------------ pins --

function readPins() {
  try {
    const raw = JSON.parse(localStorage.getItem(PIN_KEY) || '[]');
    return new Set(raw.filter(Number.isInteger));
  } catch {
    return new Set();
  }
}

function savePins() {
  try { localStorage.setItem(PIN_KEY, JSON.stringify([...state.pins])); } catch { /* private mode */ }
}

// -------------------------------------------------------------- URL --

function readUrl() {
  const params = new URLSearchParams(window.location.search);
  const col = columnById(params.get('sort'));
  state.sort = col
    ? { id: col.id, dir: params.get('dir') === 'asc' || params.get('dir') === 'desc' ? params.get('dir') : (col.dir || 'desc') }
    : { ...DEFAULT_SORT };
  state.filter = params.get('q') || '';
  state.wide = params.get('wide') === '1';
  nodes.filter.value = state.filter;
}

function writeUrl() {
  const params = new URLSearchParams();
  if (state.sort.id !== DEFAULT_SORT.id || state.sort.dir !== DEFAULT_SORT.dir) {
    params.set('sort', state.sort.id);
    params.set('dir', state.sort.dir);
  }
  if (state.filter) params.set('q', state.filter);
  if (state.wide) params.set('wide', '1');
  const query = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
}

// ----------------------------------------------------------- render --

function render() {
  renderStatus(nodes, state, config);
  const columns = visibleColumns(state.wide, state.model ? state.model.subnets : []);
  nodes.wide.textContent = state.wide ? '--wide' : '[--wide]';
  nodes.wide.title = state.wide ? 'hide the extra columns' : 'show emission, chain buy and gamma columns (needs schema 2 data)';
  renderHead(nodes.thead, state.sort, state.filter, columns, state.wide);
  if (!state.model) return;
  const rows = sortRows(state.model.subnets, state.sort)
    .filter((row) => matchesFilter(row, state.filter, state.pins));
  renderBody(nodes.tbody, rows, state.pins, columns);
  renderFooter(nodes.footer, state.model);

  // Rows did not exist when the browser processed #snNN; scroll once now.
  if (!state.scrolledToHash && window.location.hash) {
    state.scrolledToHash = true;
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView({ block: 'center' });
  }
}

// ---------------------------------------------------------- refresh --

let inFlight = false;

async function refresh() {
  if (inFlight) return;
  inFlight = true;
  try {
    const model = await load(config);
    const changed = !state.model || model.block !== state.model.block
      || model.time?.getTime() !== state.model.time?.getTime();
    state.model = model;
    state.error = null;
    state.loadedAt = new Date();
    if (changed) console.info(`dtaostats: ${model.source}, block ${model.block}, ${model.subnets.length} subnets`);
  } catch (err) {
    state.error = err;
    console.warn('dtaostats: refresh failed:', err.message);
  } finally {
    inFlight = false;
    render();
  }
}

// ------------------------------------------------------------ input --

nodes.thead.addEventListener('click', (event) => {
  const link = event.target.closest('a[data-sort]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  state.sort = { id: link.dataset.sort, dir: link.dataset.dir };
  writeUrl();
  render();
});

nodes.tbody.addEventListener('click', (event) => {
  if (event.target.closest('a')) return; // links keep their normal behaviour
  const tr = event.target.closest('tr[data-netuid]');
  if (!tr) return;
  const netuid = Number(tr.dataset.netuid);
  if (state.pins.has(netuid)) state.pins.delete(netuid); else state.pins.add(netuid);
  savePins();
  tr.classList.toggle('highlight', state.pins.has(netuid));
});

nodes.wide.addEventListener('click', (event) => {
  event.preventDefault();
  state.wide = !state.wide;
  writeUrl();
  render();
});

nodes.filter.addEventListener('input', () => {
  state.filter = nodes.filter.value.trim();
  writeUrl();
  render();
});

document.addEventListener('keydown', (event) => {
  if (event.key === '/' && document.activeElement !== nodes.filter) {
    event.preventDefault();
    nodes.filter.focus();
  } else if (event.key === 'Escape' && document.activeElement === nodes.filter) {
    nodes.filter.value = '';
    nodes.filter.dispatchEvent(new Event('input'));
    nodes.filter.blur();
  }
});

// Catch up immediately when a background tab becomes visible again.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !state.loadedAt) return;
  if (Date.now() - state.loadedAt.getTime() > config.refreshSeconds * 1000) refresh();
});

readUrl();
render();
refresh();
setInterval(() => {
  if (document.visibilityState === 'visible') refresh();
}, config.refreshSeconds * 1000);
// Keep the "data N min old" note current between refreshes.
setInterval(() => renderStatus(nodes, state, config), 15 * 1000);
