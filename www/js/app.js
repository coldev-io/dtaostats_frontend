// The page: view from the URL, data on a timer, the prompt and keys. Rendering is in render.js.
import { run } from './commands.js';
import { load } from './data.js';
import { esc } from './format.js';
import { PROMPT, screen } from './render.js';
import { queryOf, urlOf, viewFromUrl } from './view.js';

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 700px)').matches;
const STALE_S = 600;                                    // 50 blocks without a new file
const params = new URLSearchParams(location.search);

let view = viewFromUrl(location, phone);
let every = params.has('watch') ? Number(params.get('watch')) || 0 : 60;
let data = null, error = null, loadedAt = 0;
const log = [], history = [];
let recall = 0;

const age = (s) => (s < 120 ? `${s} s` : s < 7200 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h`);

function status() {
  const t = data?.meta.time ?? data?.fetched;
  const old = Number.isFinite(t) ? Math.max(0, Math.round(Date.now() / 1000 - t)) : null;
  const stale = old !== null && old > STALE_S;
  const parts = [`block #${data?.meta.block ?? '-'}`, old === null ? 'data age -' : `data ${age(old)} old`,
    `source ${data?.source ?? '-'}`, every ? `refresh ${every} s` : 'refresh off'];
  if (stale) parts.push('STALE: no new data for over 10 min');
  if (error) parts.push(`error: ${error}`);
  $('status').className = stale || error ? 'problem' : '';
  $('status').textContent = `# ${parts.join(' · ')}`;
}

function draw() {
  if (data) $('screen').innerHTML = screen(data, view, { sticky: true, query: queryOf(view, phone) });
  $('log').innerHTML = log.join('');
  status();
}

async function refresh() {
  loadedAt = Date.now();
  try {
    data = await load('.');
    error = null;
  } catch (e) {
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
  const res = run(view, line);
  log.push(`<span>${PROMPT}</span>${esc(line)}\n`, ...(res.out ?? []).map((o) => `${esc(o)}\n`));
  log.splice(0, Math.max(0, log.length - 12));
  if (res.clear) log.length = 0;
  if (res.watch !== undefined) every = res.watch;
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
  if (e.target === $('cmd') || e.ctrlKey || e.metaKey || e.altKey) return;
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
