// DOM rendering. All text goes through textContent / setAttribute, never
// innerHTML, so nothing in the data files can inject markup.

import { COLUMNS } from './columns.js';
import { dateUtc, age, isNum } from './format.js';

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null && value !== '') node.setAttribute(key, value);
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

export function sortHref(id, dir, filter, wide = false) {
  const params = new URLSearchParams({ sort: id, dir });
  if (filter) params.set('q', filter);
  if (wide) params.set('wide', '1');
  return `?${params}`;
}

export function renderHead(thead, sort, filter, columns = COLUMNS, wide = false) {
  const tr = el('tr');
  for (const col of columns) {
    const th = el('th', { class: col.join ? 'join' : undefined, scope: 'col' });
    if (col.sortable === false) {
      th.textContent = col.label;
      if (col.title) th.title = col.title;
    } else {
      const active = sort.id === col.id;
      const nextDir = active ? (sort.dir === 'asc' ? 'desc' : 'asc') : (col.dir || 'desc');
      const a = el('a', {
        href: sortHref(col.id, nextDir, filter, wide),
        title: col.title,
        'data-sort': col.id,
        'data-dir': nextDir,
      }, col.label);
      th.append(a);
      if (active) {
        th.classList.add('sorted');
        th.setAttribute('aria-sort', sort.dir === 'asc' ? 'ascending' : 'descending');
        a.dataset.arrow = sort.dir === 'asc' ? '↑' : '↓';
      }
    }
    tr.append(th);
  }
  thead.replaceChildren(tr);
}

function renderCell(col, row) {
  const spec = col.cell(row);
  const td = el('td', { class: [col.join ? 'join' : '', spec.cls || ''].join(' ').trim() });
  if (spec.href) {
    td.append(el('a', { href: spec.href, title: spec.title }, spec.text));
  } else {
    td.textContent = spec.text;
    if (spec.title) td.title = spec.title;
  }
  if (row.problems && row.problems.includes(col.id)) td.classList.add('problem');
  return td;
}

export function renderBody(tbody, rows, pins, columns = COLUMNS) {
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const tr = el('tr', { id: `sn${row.netuid}`, 'data-netuid': row.netuid });
    if (pins.has(row.netuid)) tr.classList.add('highlight');
    for (const col of columns) tr.append(renderCell(col, row));
    fragment.append(tr);
  }
  tbody.replaceChildren(fragment);
}

// "block #9630639: τ in pools: 1895492.6 total, 916132.2 locked (48.3%), ..."
export function footerText(model) {
  const t = model.totals || {};
  const parts = [];
  if (isNum(t.tao_in)) {
    let s = `τ in pools: ${t.tao_in.toFixed(1)} total`;
    if (isNum(t.tao_locked)) {
      s += `, ${t.tao_locked.toFixed(1)} locked (${((t.tao_locked / t.tao_in) * 100).toFixed(1)}%)`;
    }
    parts.push(s);
  }
  const perBlock = (v) => `${v.toFixed(3)} τ/block`;
  const flows = [
    ['emission_per_block', (v) => `emission ${perBlock(v)}`],
    ['chain_buys_per_block', (v) => `chain buys ${perBlock(v)}`],
    ['root_sell_per_block', (v) => `root selling ${perBlock(v)}`],
    ['root_dividends_per_block', (v) => `root dividends ${perBlock(v)}`],
    ['burned_per_block', (v) => `${perBlock(v)} burned (as alpha)`],
    ['locked_increase_per_block', (v) => `${perBlock(v)} increase of locked τ`],
  ];
  for (const [key, text] of flows) if (isNum(t[key])) parts.push(text(t[key]));
  const block = isNum(model.block) ? `block #${model.block}` : 'block #?';
  return `${block}: ${parts.join(', ')}`;
}

// Prompt lines above the table: generation time, data freshness, errors.
export function renderStatus(nodes, state, config) {
  const { model, error, loadedAt } = state;
  nodes.date.textContent = model && model.time ? dateUtc(model.time) : dateUtc(new Date());
  const step = model && model.simulation && isNum(model.simulation.step_blocks)
    ? model.simulation.step_blocks : 20;
  nodes.step.textContent = String(step);

  let note = '';
  let bad = false;
  if (error) {
    note = `# fetch failed: ${error.message}${model ? ' - showing last good data' : ''}`;
    bad = true;
  } else if (model) {
    const ageSeconds = model.time ? (Date.now() - model.time.getTime()) / 1000 : null;
    const stale = isNum(ageSeconds) && ageSeconds > config.staleAfterSeconds;
    note = `# ${model.subnets.length} subnets, ${model.source}`
      + (isNum(ageSeconds) ? `, data ${age(ageSeconds)} old` : '')
      + (stale ? ' (STALE)' : '')
      + `, refresh every ${config.refreshSeconds} s`;
    bad = stale;
  } else {
    note = '# loading ...';
  }
  if (loadedAt && !error) nodes.status.title = `last checked ${loadedAt.toISOString()}`;
  nodes.status.textContent = note;
  nodes.status.classList.toggle('problem', bad);
}

export function renderFooter(node, model) {
  node.textContent = model ? footerText(model) : '';
}
