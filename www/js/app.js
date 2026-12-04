// The page: view from the URL, data on a timer, the prompt and keys. Rendering is in render.js.
import { BY_SORT } from './columns.js';
import { MIN_WATCH, run } from './commands.js';
import { load } from './data.js';
import { esc, isNum } from './format.js';
import { DEFAULT_VIEW, extraColumns, PROMPT, screen, strip, table } from './render.js';
import { queryOf, urlOf, viewFromUrl } from './view.js';

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 700px)').matches;
const STALE_S = 600;                                    // 50 blocks without a new file
const params = new URLSearchParams(location.search);

let view = viewFromUrl(location, phone);
const watch = params.get('watch') === 'off' ? 0 : Number(params.get('watch') ?? 60);
let every = watch === 0 ? 0 : Math.max(MIN_WATCH, watch || 60);
let data = null, error = null, loadedAt = 0, loads = 0;
const log = [], history = [];
let recall = 0, keys = true;

const age = (s) => (s < 120 ? `${s} s` : s < 7200 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h`);

function status() {
  const t = isNum(data?.meta.time) ? data.meta.time : data?.modified;
  const old = Number.isFinite(t) ? Math.max(0, Math.round(Date.now() / 1000 - t)) : null;
  const stale = old !== null && old > STALE_S;
  const parts = [`block #${data?.meta.block ?? '-'}`, old === null ? 'data age -' : `data ${age(old)} old`,
    `source ${data?.source ?? '-'}`, every ? `refresh ${every} s` : 'refresh off'];
  if (stale) parts.push('STALE: no new data for over 10 min');
  if (error) parts.push(`error: ${error}`);
  $('status').className = stale || error ? 'problem' : '';
  $('status').textContent = `# ${parts.join(' · ')}`;
  // Screen readers hear changes of source, staleness or error, not each new block or the age.
  const say = [parts[2], stale ? 'stale' : '', error ? `error: ${error}` : ''].filter(Boolean).join(', ');
  if ($('announce').textContent !== say) $('announce').textContent = say;
}

/** The same table for screen readers and keyboards: real headers, sort and chart links, all columns. */
function a11y() {
  const t = table(data, { ...view, narrow: false });
  const dir = view.dir === 'd' ? 'u' : 'd', query = queryOf(view, phone);
  // burn% and the liquidation ratio print inside their neighbours' cells: skip their empty columns.
  const cols = t.columns.filter((_, i) => t.lines.some((l) => l.cells[i] !== ''));
  const th = cols.map((c) => `<th scope="col" title="${esc(c.title)}">` +
    `<a href="${c.sort}${dir}.html${query}">${esc(c.head[0])}</a></th>`).join('');
  const cell = (l, c) => {
    const text = esc(strip(l.cells[t.columns.indexOf(c)]).trim());
    if (c.id === 'sn') return `<th scope="row">${text}</th>`;
    return `<td>${c.id === 'price' ? `<a href="https://taostats.io/subnets/${l.sn}/chart">${text}</a>` : text}</td>`;
  };
  const rows = t.lines.map((l) => `<tr>${cols.map((c) => cell(l, c)).join('')}</tr>`);
  const caption = `Subnets at block ${t.block ?? 'unknown'}, sorted by ${view.sort}`;
  // Rebuilding drops focus: put it back on the link in the same place (a sort keeps its header).
  const links = () => [...$('a11y').querySelectorAll('a')];
  const focused = links().indexOf(document.activeElement);
  $('a11y').innerHTML = `<caption>${esc(caption)}</caption>` +
    `<thead><tr>${th}</tr></thead><tbody>${rows.join('')}</tbody>`;
  if (focused >= 0) links()[focused]?.focus();
}

/** A sort the data does not have (old link, removed backend column) falls back to the default. */
function known(v) {
  const keys = new Set([...BY_SORT.keys(), ...extraColumns(data.meta).map((c) => c.sort)]);
  return keys.has(v.sort) ? v : { ...v, sort: DEFAULT_VIEW.sort, dir: DEFAULT_VIEW.dir };
}

function draw() {
  if (data) {
    if (known(view) !== view) {
      view = known(view);
      window.history.replaceState(null, '', urlOf(view, phone));
    }
    try {
      $('screen').innerHTML = screen(data, view, { sticky: true, query: queryOf(view, phone) });
      for (const a of $('screen').querySelectorAll('a')) a.tabIndex = -1;   // keyboards use the table
      a11y();
    } catch (e) {
      error = `render: ${e.message}`;
    }
  }
  const out = log.join('');
  if ($('log').innerHTML !== out) $('log').innerHTML = out;   // a live region: write only news
  status();
}

async function refresh() {
  loadedAt = Date.now();
  const seq = ++loads;                                  // a slow load must not overwrite a newer one
  try {
    // nginx already falls back to the sample; a plain static server (bare metal) may not.
    const next = await load('.').catch((e) => load('./sample')
      .then((d) => ({ ...d, source: 'sample', problems: [...d.problems, e.message] })));
    if (seq !== loads) return;
    data = next;
    error = next.problems.join('; ') || null;
  } catch (e) {
    if (seq !== loads) return;
    error = e.message;
  }
  draw();
}

function setView(next, push = true) {
  view = next;
  const url = urlOf(view, phone);
  if (push && url !== location.pathname + location.search) window.history.pushState(null, '', url);
  draw();
}

function execute(line) {
  const res = run(view, line, data ? extraColumns(data.meta) : []);
  log.push(`<span>${PROMPT}</span>${esc(line)}\n`, ...(res.out ?? []).map((o) => `${esc(o)}\n`));
  log.splice(0, Math.max(0, log.length - 12));
  if (res.clear) log.length = 0;
  if (res.watch !== undefined) every = res.watch;
  if (res.keys !== undefined) keys = res.keys;
  if (res.refresh) refresh();
  if (res.view !== view) setView(res.view);
  else draw();
}

// The prompt: Enter runs, arrows recall, Esc leaves.
$('cmd').addEventListener('keydown', (e) => {
  const input = e.target;
  if (e.key === 'Enter') {
    if (input.value.trim()) history.push(input.value);
    recall = history.length;
    execute(input.value);
    input.value = '';
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    recall = Math.max(0, Math.min(history.length, recall + (e.key === 'ArrowUp' ? -1 : 1)));
    input.value = history[recall] ?? '';
    e.preventDefault();
  } else if (e.key === 'Escape') {
    input.value = '';
    input.blur();
  }
});

// Keys outside the prompt.
document.addEventListener('keydown', (e) => {
  if (!keys || e.target === $('cmd') || e.ctrlKey || e.metaKey || e.altKey) return;
  const focus = (text) => { $('cmd').value = text; $('cmd').focus(); e.preventDefault(); };
  if (e.key === '/') focus('grep ');
  else if (e.key === ':') focus('');
  else if (e.key === 'r') refresh();
  else if (e.key === '?') execute('help');
  else if (e.key === 'p' && /^#sn\d+$/.test(location.hash)) execute(`pin ${location.hash.slice(3)}`);
  else if (e.key === 'Escape' && view.grep) setView({ ...view, grep: '' });
});

// Header links change the sort in place; back and forward work.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href$=".html"], a[href*=".html?"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  setView(viewFromUrl(new URL(a.href), phone));
});
window.addEventListener('popstate', () => setView(viewFromUrl(location, phone), false));

// One timer: the age counter every second, a reload when due and the tab is visible.
setInterval(() => {
  if (every && !document.hidden && Date.now() - loadedAt >= every * 1000) refresh();
  else status();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && every && Date.now() - loadedAt >= every * 1000) refresh();
});

refresh();
