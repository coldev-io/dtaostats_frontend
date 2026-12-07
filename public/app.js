import {columns, normalize, sorted, csv, format} from './data.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const requested = params.get('data') || 'data/dtaostats.json';
const source = new URL(requested, location.href);
if (!['http:','https:'].includes(source.protocol)) throw new Error('Unsupported data URL');
let rows = [], data, field = 'sn', direction = 1, uploaded = false, inFlight = false, generation = 0;
const validViews = new Set(['overview','liquidity','forecast','all']);
try { const view = localStorage.getItem('dtaostats-view'); if (validViews.has(view)) $('view').value = view; } catch {}
$('search').value = params.get('sn') || '';
$('json-link').href = source.href;

function visibleColumns() { return columns.filter(c => $('view').value === 'all' || c[4].includes($('view').value)); }
function render() {
  const visible = visibleColumns();
  if (!visible.some(c => c[0] === field)) field = 'sn';
  const head = document.createElement('tr');
  for (const [key, label, description] of visible) {
    const th = document.createElement('th');
    th.scope = 'col'; th.setAttribute('aria-sort', key === field ? (direction === 1 ? 'ascending':'descending') : 'none');
    const button = document.createElement('button'); button.type = 'button'; button.title = description;
    button.textContent = label + (key === field ? (direction === 1 ? ' ↑':' ↓') : '');
    button.onclick = () => { direction = key === field ? -direction : 1; field = key; render(); };
    th.append(button); head.append(th);
  }
  $('head').replaceChildren(head);
  const search = $('search').value.trim().toLowerCase().replace(/^sn/, '');
  const filtered = sorted(rows.filter(r => String(r.sn).includes(search)), field, direction);
  const fragment = document.createDocumentFragment();
  for (const row of filtered) {
    const tr = document.createElement('tr'); tr.id = `sn${row.sn}`;
    for (const [key,,description,kind] of visible) {
      const td = document.createElement('td'); td.title = description;
      if (key === 'sn') {
        const link = document.createElement('a'); link.href = `https://taostats.io/subnets/${row.sn}/chart`; link.textContent = String(row.sn); link.rel = 'noopener noreferrer'; td.append(link);
      } else {
        td.textContent = format(row[key], kind);
        if (kind === 'percent' && row[key] != null) td.classList.add(row[key] >= 0 ? 'positive':'negative');
      }
      tr.append(td);
    }
    fragment.append(tr);
  }
  $('rows').replaceChildren(fragment); $('empty').hidden = filtered.length !== 0;
  $('row-count').textContent = `${filtered.length} of ${rows.length} subnets`;
  $('download').disabled = rows.length === 0;
}

function accept(value, isUpload = false) {
  const parsed = normalize(value); // Validate before replacing a previous valid snapshot.
  data = value; rows = parsed; uploaded = isUpload;
  const block = Number(value.block), timestamp = Number(value.time);
  $('block').textContent = Number.isSafeInteger(block) && block >= 0 ? `Block ${block.toLocaleString('en-US')}` : 'Block unavailable';
  const validTime = Number.isFinite(timestamp) && timestamp > 0 && timestamp < 8e12;
  const date = validTime ? new Date(timestamp * 1000) : null;
  $('timestamp').textContent = date && !Number.isNaN(date.valueOf()) ? `${date.toLocaleString()} · ${Intl.DateTimeFormat().resolvedOptions().timeZone}` : 'Timestamp unavailable';
  if (date && !Number.isNaN(date.valueOf())) $('timestamp').dateTime = date.toISOString();
  const age = validTime ? Date.now()/1000 - timestamp : Infinity;
  $('status').textContent = `${isUpload ? 'Local file' : 'Snapshot'} · ${age > 600 ? 'stale (>10 min)' : age < -60 ? 'timestamp is in the future' : 'up to date'}`;
  $('status').className = age > 600 || age < -60 ? 'stale' : 'fresh';
  $('subnets').textContent = String(rows.length);
  for (const [id, key] of [['pool-tao','tao_in'],['locked-tao','tao_locked']]) {
    const known = rows.filter(r => r[key] != null);
    $(id).textContent = known.length ? format(known.reduce((sum,r) => sum + r[key], 0), 'number') + ' τ' : '—';
  }
  const meta = value._meta || {};
  $('engine').textContent = meta.engine === 'python-aggregate' ? 'Python forecast' : meta.engine === 'wasm-runtime' ? 'Chain runtime' : 'Legacy dataset';
  const assumptions = Array.isArray(meta.assumptions) ? meta.assumptions.filter(x => typeof x === 'string').join(' · ') : '';
  $('assumptions').textContent = `${meta.accuracy || 'Forecasts depend on the data producer’s assumptions.'}${assumptions ? ' '+assumptions : ''}${meta.simulation_blocks != null ? ' Horizon: '+Number(meta.simulation_blocks).toLocaleString('en-US')+' blocks.' : ''}`;
  $('notice').hidden = true;
  render();
}

async function load() {
  if (inFlight) return;
  const requestGeneration = ++generation;
  inFlight = true; $('refresh').disabled = true;
  try {
    const response = await fetch(source.href, {cache:'no-store', signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error(`Data server returned HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > 10 * 1024 * 1024) throw new Error('JSON exceeds the 10 MiB size limit.');
    if (requestGeneration === generation) accept(JSON.parse(text));
  } catch (error) {
    if (requestGeneration !== generation) return;
    $('notice').textContent = `${error.message}. ${rows.length ? 'Showing the previous valid snapshot.' : 'Load a JSON file or try refreshing.'}`;
    $('notice').hidden = false;
    $('status').textContent = rows.length ? 'Update failed · previous snapshot' : 'Data unavailable';
    $('status').className = 'stale';
  } finally { inFlight = false; $('refresh').disabled = false; }
}

$('search').addEventListener('input', render);
$('view').addEventListener('change', () => { try { localStorage.setItem('dtaostats-view', $('view').value); } catch {} render(); });
$('refresh').onclick = load;
$('upload').onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  try { if (file.size > 10*1024*1024) throw new Error('File exceeds 10 MiB'); const value=JSON.parse(await file.text()); normalize(value); ++generation; accept(value, true); }
  catch (error) { $('notice').textContent = `Could not load file: ${error.message}`; $('notice').hidden = false; }
  event.target.value = '';
};
$('download').onclick = () => {
  const url = URL.createObjectURL(new Blob([csv(rows)], {type:'text/csv;charset=utf-8'}));
  const a = document.createElement('a'); a.href = url; a.download = `dtaostats-${data.block || 'snapshot'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
for (const [,label,description] of columns) {
  const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = label; dd.textContent = description; $('definitions').append(dt,dd);
}
setInterval(() => { if ($('auto').checked && !uploaded && !document.hidden) load(); }, 60000);
await load();
