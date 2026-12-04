// HTML for the terminal grid: header line, rows, row details and the summary
// line. Every function returns a string; app.js decides where it goes.

import { DEFAULT_SORT, ROUTES } from './columns.js';
import { esc, fixed } from './format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** `/priced.html` -> {route: 'price', dir: 'd'}; anything else -> the default sort. */
export function parseRoute(pathname) {
  const page = pathname.split('/').pop() ?? '';
  const match = /^([a-z_]+)([du])\.html$/.exec(page);
  return match && match[1] in ROUTES ? { route: match[1], dir: match[2] } : { ...DEFAULT_SORT };
}

/** Path of a sorted view, in the legacy page naming (`priced.html`). */
export function routePath({ route, dir }) {
  return route === DEFAULT_SORT.route && dir === DEFAULT_SORT.dir ? './' : `${route}${dir}.html`;
}

/** Header line: each column's labels as sort links, right-aligned to its width. */
export function headerHtml(columns, sort) {
  return columns.map((col, i) => {
    const gap = i === 0 ? '' : (col.gap ?? ' ');
    const text = col.labels.map((l) => l.text).join(' ');
    const links = col.labels.map((l) => {
      const active = l.route === sort.route;
      const next = { route: l.route, dir: active && sort.dir === 'd' ? 'u' : 'd' };
      const state = active ? ` class="sorted" aria-sort="${sort.dir === 'd' ? 'descending' : 'ascending'}"` : '';
      return `<a href="${routePath(next)}" data-route="${l.route}" data-dir="${next.dir}" title="${esc(l.title)}"${state}>${esc(l.text)}</a>`;
    }).join(' ');
    return gap + ' '.repeat(Math.max(col.width - [...text].length, 0)) + links;
  }).join('');
}

/** One subnet row. */
export function rowHtml(subnet, columns, ctx) {
  const cells = columns.map((col, i) => (i === 0 ? '' : (col.gap ?? ' ')) + col.cell(subnet, ctx)).join('');
  return `<i id="sn${subnet.netuid}" class="row" data-netuid="${subnet.netuid}">${cells}</i>`;
}

function show(value) {
  if (isNum(value)) {
    if (Number.isInteger(value)) return String(value);
    return Math.abs(value) >= 1 ? value.toFixed(6).replace(/\.?0+$/, '') : value.toPrecision(8);
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([k, v]) => `${k}=${show(v)}`).join(' ');
  }
  return String(value);
}

/** Every field of a subnet, `key ..... value`, two to a line. */
export function detailsHtml(subnet, ctx) {
  const entries = Object.entries(subnet)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k.padEnd(24, '.')} ${show(v)}`.slice(0, 70).padEnd(72));
  const lines = [];
  for (let i = 0; i < entries.length; i += 2) lines.push(`    ${entries[i]}${entries[i + 1] ?? ''}`.trimEnd());
  const head = `  └ sn${subnet.netuid}${subnet.name ? ` ${subnet.name}` : ''} · all fields of this subnet · `
    + `<a href="${esc(ctx.chartUrl(subnet.netuid))}" target="_blank" rel="noopener">taostats chart</a>`;
  return `<i class="details" id="sn${subnet.netuid}-details">${head.replace(/^[^<]*/, (t) => esc(t))}\n${esc(lines.join('\n'))}</i>`;
}

/** Summary line under the grid, like the original `block #...` line. */
export function summaryText(model, shown) {
  const subnets = model.subnets;
  const sum = (field) => subnets.reduce((acc, s) => acc + (isNum(s[field]) ? s[field] : 0), 0);
  const total = sum('tao_in');
  const locked = sum('tao_locked');
  const parts = [`τ in pools: ${fixed(total, 1)} total, ${fixed(locked, 1)} locked (${fixed(total ? (100 * locked) / total : NaN, 1)}%)`];
  const s = model.summary ?? {};
  const perBlock = (value, text) => {
    if (isNum(value)) parts.push(`${fixed(value, 3)} τ/block ${text}`);
  };
  if (isNum(s.block_emission)) parts.push(`emission ${fixed(s.block_emission, 3)} τ/block`);
  perBlock(s.chain_buy_tao_per_block, 'chain buys');
  perBlock(s.root_sell_tao_per_block, 'root selling');
  perBlock(s.burned_tao_per_block, 'burned (as alpha)');
  perBlock(s.locked_increase_tao_per_block, 'increase of locked τ');
  const filtered = shown < subnets.length ? `; grep: ${shown} of ${subnets.length} subnets` : '';
  return `block #${model.block ?? '?'}: ${parts.join(', ')}${filtered}`;
}
