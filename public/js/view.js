// HTML builders for the table and the summary line. Pure string functions
// (every data-derived string goes through esc), so they are unit-testable and
// a full re-render of ~130 rows × ~50 columns stays a single innerHTML write.

import { esc, fixed } from './format.js';

const ARIA = { asc: 'ascending', desc: 'descending' };

/** Ids of columns that start a new group (drawn with a separator). */
const groupStarts = (cols) => new Set(cols.filter((c, i) => i > 0 && c.group !== cols[i - 1].group).map((c) => c.id));

/** Header row. `hrefFor(sortState)` builds the permalink of a header link. */
export function headerHtml(cols, sort, hrefFor) {
  const starts = groupStarts(cols);
  const cells = cols.map((c) => {
    const active = sort && sort.key === c.id;
    const next = active && sort.dir === 'asc' ? 'desc' : 'asc';
    const cls = [`c-${c.group}`, c.glue ? 'glue' : '', starts.has(c.id) ? 'sep' : '', active ? `sorted ${sort.dir}` : '']
      .filter(Boolean).join(' ');
    return `<th scope="col" class="${cls}"${active ? ` aria-sort="${ARIA[sort.dir]}"` : ''}>`
      + `<a href="${esc(hrefFor({ key: c.id, dir: next }))}" data-sort="${esc(c.id)}" title="${esc(c.title)}">${esc(c.label)}</a></th>`;
  });
  return `<tr>${cells.join('')}</tr>`;
}

function cellHtml(col, row, ctx, changed, starts) {
  const text = row._t[col.id] ?? '';
  const shown = text && col.glue ? `${col.glue}${text}` : text;
  const classes = [];
  if (col.glue) classes.push('glue');
  if (starts.has(col.id)) classes.push('sep');
  if (col.cls) { const c = col.cls(row, ctx); if (c) classes.push(c); }
  if (changed && changed.has(`${row.sn}:${col.id}`)) classes.push('chg');
  const tip = shown && col.tip ? col.tip(row, row._v[col.id], ctx) : '';
  const href = shown && col.href ? col.href(row, ctx) : '';
  let inner = esc(shown);
  if (href) {
    const external = href.startsWith('#') ? '' : ' rel="noopener" target="_blank"';
    inner = `<a href="${esc(href)}"${tip ? ` title="${esc(tip)}"` : ''}${external}>${inner}</a>`;
  }
  else if (tip) inner = `<u title="${esc(tip)}">${inner}</u>`;
  return `<td${classes.length ? ` class="${classes.join(' ')}"` : ''}>${inner}</td>`;
}

export function rowHtml(row, cols, ctx, changed, starts = groupStarts(cols)) {
  const d = ctx.dereg.get(row.sn);
  const cls = [
    ctx.pinned.has(row.sn) ? 'highlight' : '',
    row._v.underwater === true ? 'uw' : '',
    d && d.now ? 'now' : '',
  ].filter(Boolean).join(' ');
  const cells = cols.map((c) => cellHtml(c, row, ctx, changed, starts)).join('');
  return `<tr id="sn${row.sn}" data-sn="${row.sn}"${cls ? ` class="${cls}"` : ''}>${cells}</tr>`;
}

export function bodyHtml(rows, cols, ctx, changed) {
  const starts = groupStarts(cols);
  return rows.map((r) => rowHtml(r, cols, ctx, changed, starts)).join('');
}

// Top-level numbers a backend may provide, in the wording (and order) of the
// original summary line; the last ones are additions of newer backends.
const SUMMARY_FIELDS = [
  ['emission_per_block', (v) => `emission ${fixed(v, 3)} τ/block`],
  ['root_selling_per_block', (v) => `root selling ${fixed(v, 3)} τ/block`],
  ['burned_per_block', (v) => `${fixed(v, 3)} τ/block burned (as alpha)`],
  ['locked_increase_per_block', (v) => `${fixed(v, 3)} τ/block increase of locked τ`],
  ['chain_buy_per_block', (v) => `${fixed(v, 3)} τ/block chain buys`],
  ['tao_injected_per_block', (v) => `${fixed(v, 3)} τ/block injected`],
  ['root_claims_sold_last_block', (v) => (v ? `${fixed(v, 3)} τ root claims sold last block` : '')],
  ['alpha_burned_total', (v) => `${fixed(v / 1e6, 2)} Mα burned in total`],
  ['dereg_next', (v) => `next dereg: SN ${v}`],
];
const SUMMARY_KNOWN = new Set(['block', 'time', 'emission_per_day', ...SUMMARY_FIELDS.map(([k]) => k)]);

/**
 * The bold summary line under the table, as on dtaostats.io:
 * "block #9630140: τ in pools: 1895061.0 total, 916130.3 locked (48.3%),
 *  emission 0.500 τ/block, root selling 0.117 τ/block, ...".
 * Top-level scalars without a wording are appended as "key value".
 */
export function summaryText(meta, rows, shownRows) {
  const sum = (rs, k) => rs.reduce((a, r) => a + (typeof r[k] === 'number' && Number.isFinite(r[k]) ? r[k] : 0), 0);
  const taoIn = sum(rows, 'tao_in');
  const locked = sum(rows, 'tao_locked');
  const parts = [];
  parts.push(`${typeof meta.block === 'number' ? `block #${meta.block}` : 'block ?'}: τ in pools: ${fixed(taoIn, 1)} total`);
  if (locked) parts.push(`${fixed(locked, 1)} locked (${fixed((locked / taoIn) * 100, 1)}%)`);
  for (const [k, say] of SUMMARY_FIELDS) {
    if (typeof meta[k] === 'number' && Number.isFinite(meta[k])) { const t = say(meta[k]); if (t) parts.push(t); }
  }
  const extra = Object.entries(meta).filter(([k, v]) => !SUMMARY_KNOWN.has(k) && (typeof v === 'number' || typeof v === 'string'));
  for (const [k, v] of extra) parts.push(`${k} ${typeof v === 'number' ? +v.toPrecision(6) : String(v).slice(0, 60)}`);
  let text = parts.join(', ');
  if (shownRows.length !== rows.length) text += ` | shown: ${shownRows.length} subnets, ${fixed(sum(shownRows, 'tao_in'), 1)} τ in`;
  return text;
}

/**
 * Visible rows/columns as CSV with full precision (raw values, not display
 * text). Text that a spreadsheet would run as a formula is prefixed with '.
 */
export function toCsv(rows, cols) {
  const q = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = cols.map((c) => q(c.id)).join(',');
  return [head, ...rows.map((r) => cols.map((c) => q(r._v[c.id])).join(','))].join('\n') + '\n';
}
