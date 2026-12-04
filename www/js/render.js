// Builds the page body as HTML text, line for line what dtaostats.io serves.
// Pure functions: no DOM, so the tests compare the output with captured pages.

import { f, s, fixed, d0 } from './fmt.js';
import { COLUMNS, GROUPS, HEADER_TAIL, sortRows, highlighted } from './columns.js';
import { derive, marker, totals, isImmune } from './derive.js';

const PROMPT = '(.venv) root@dtaostats.io:/var/www/html# ';
const NBSP = '&nbsp;';
const MTAO = ' mτ/α';

export const esc = (t) =>
  String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const has = (...xs) => xs.every((x) => Number.isFinite(x));

/** A number in a fixed-width slot, or "-" in the same width when unknown. */
function num(x, width, prec, scale = 1) {
  return has(x) ? f(x * scale, width, prec) : s('-', width);
}

/** The text of a line as it reads on screen. */
export const plain = (html) =>
  html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const u = (title, text) => `<u title="${esc(title)}">${text}</u>`;

/** `date --utc` output for a unix time in seconds: "Fri Dec  4 09:25:52 PM UTC 2026" */
export function dateUtc(time) {
  if (!has(time)) return '-';
  const t = new Date(time * 1000);
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.getUTCDay()];
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getUTCMonth()];
  const p2 = (n) => String(n).padStart(2, '0');
  const h = t.getUTCHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${day} ${mon} ${String(t.getUTCDate()).padStart(2)} ${p2(h12)}:${p2(t.getUTCMinutes())}:${p2(t.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'} UTC ${t.getUTCFullYear()}`;
}

/** The header line. On a "d" page the headers link to the "u" pages and the other way round. */
export function headerLine(view) {
  const other = view.suffix === 'd' ? 'u' : 'd';
  const parts = COLUMNS.map(
    (c) => (c.key === 'sn' ? c.pre : c.pre.replace(/ /g, NBSP)) +
      `<a href="${c.key}${other}.html" title="${esc(c.title)}">${esc(c.label)}</a>`,
  );
  return parts.join('') + HEADER_TAIL.replace(/ /g, NBSP);
}

/** The block of four yields: DPY WPY FPY APY. */
function yields(r) {
  const y = (name, text, x, w) => u(`${name}; ${text} percentage yield of α`, num(x, w, 1) + '%');
  return (
    y('DPY', 'daily', r.dpy, 3) +
    y('WPY', 'weekly', r.wpy, 4) +
    y('FPY', '4-weekly', r.fpy, 5) +
    y('APY', 'annual', r.apy, 6)
  );
}

/** The tooltip of the liquidation price. */
function equilibriumText(eq) {
  if (eq.close) return 'price is (roughly) equal to liquidation price';
  return `${eq.buying ? 'buying' : 'selling'} ${fixed(eq.alpha / 1000, 1)} kα for ${fixed(eq.tao, 1)} τ ` +
    `would lead to equilibrium between price and liquidation price at ${fixed(eq.price * 1000, 2)} mτ/α`;
}

/**
 * One subnet line in parts: [[group, html], ...]. Joined, the parts are the
 * live page's line; apart, `cols` can lay out a subset (see GROUPS).
 */
export function rowParts(r, snap) {
  const sn = r.sn;
  const mk = marker(r, snap);
  let first = `<a href="#sn${sn}">${s(sn, 3)}</a>`;
  if (!mk) first += NBSP + NBSP;
  else if (mk.sign === '+') first += u(mk.title, '+') + NBSP;
  else first += u(mk.title, mk.sign);

  const mcap = has(r.mcap) ? `mcap: ${fixed(r.mcap / 1000, 1)}kτ` : 'mcap: -';
  const burned = num(r.alpha_burned, 6, 1, 1e-3) + '=' + num(r.burn_ratio, 4, 1) + '%';
  const liq = num(r.liq_price, 6, 2, 1000) + MTAO + '=' + num(r.liq_ratio, 5, 1) + '%';
  return [
    ['sn', first],
    ['price', `<a href="https://taostats.io/subnets/${sn}/chart" class="" title="${mcap}">${num(r.trading_price ?? r.price, 0, 3, 1000)}${MTAO}</a>`],
    ['mprice', ' ' + num(r.moving_price, 6, 3, 1000) + MTAO],
    ['dereg', ' ' + (r.dereg ?? '').padEnd(4)], // "now", "16H", "9.3H"
    ['low', num(r.low_price, 6, 1, 1000) + MTAO + '=' + num(r.low_ratio, 4, 1) + '%'],
    ['eqprice', ' ' + num(r.eq_price, 8, 4, 1000)],
    ['tao_in', ' ' + num(r.tao_in, 8, 1)],
    ['alpha_in', ' ' + num(r.alpha_in, 7, 1, 1e-3)],
    ['alpha_held', ' ' + num(r.alpha_held, 7, 1, 1e-3) +
      (r.alpha_protocol ? '/' + f(r.alpha_protocol / 1000, 4, 1) : '     ')], // blank when 0 (or unknown)
    ['burned', ' ' + (has(r.alpha_out, r.alpha_held, r.alpha_burned)
      ? u(`${d0(r.alpha_out)} α out - ${d0(r.alpha_held)} α held = ${d0(r.alpha_burned)} α burned`, burned)
      : burned)],
    ['ratio', ' ' + (has(r.alpha_ratio)
      ? r.alpha_ratio >= 1 ? `${f(r.alpha_ratio, 4, 2)}:1.00` : `1.00:${f(1 / r.alpha_ratio, 4, 2)}`
      : s('-', 9))],
    ['tao_locked', ' ' + num(r.tao_locked, 9, 1)],
    ['dereg_excess', ' ' + num(r.tao_dereg_excess, 6, 1)],
    ['liq', ' ' + (r.equilibrium ? u(equilibriumText(r.equilibrium), liq) : liq)],
    ['root_prop', ' ' + num(r.root_prop, 5, 3)],
    ['apy', ' ' + yields(r)],
    ['price_drop', num(r.drop_1d, 5, 1) + '%' + num(r.drop_7d, 5, 1) + '%' + num(r.drop_28d, 5, 1) + '%'],
    ['net_yield', num(r.net_yield, 6, 1) + '%'],
    ['miner_burn', num(r.miner_burn, 6, 1) + '%'],
    ['est_yield', num(r.est_yield, 6, 1) + '%'],
  ];
}

/** One subnet line, without the surrounding <i> element. */
export function rowText(r, snap) {
  return rowParts(r, snap).map(([, html]) => html).join('');
}

/** Width on screen: 💀 takes two cells, as the live page assumes. */
export const cells = (text) => [...text].reduce((n, ch) => n + (/\p{Extended_Pictographic}/u.test(ch) ? 2 : 1), 0);

/**
 * Lay out a subset of the groups as columns: each part loses its leading
 * blanks and is right-aligned to the widest value or label of its group.
 * Returns {header, lines} (lines in the order of `parts`).
 */
export function layout(parts, groups, view) {
  const other = view.suffix === 'd' ? 'u' : 'd';
  const trim = (html) => html.replace(/^(?: |&nbsp;)+/, '');
  const widths = groups.map((g) => Math.max(cells(g.label), ...parts.map((p) => cells(plain(trim(p.get(g.key)))))));
  const pad = (html, w, left) => {
    const fill = ' '.repeat(Math.max(0, w - cells(plain(html))));
    return left ? html + fill : fill + html;
  };
  // the subnet number stays at the left edge, the rest is right-aligned
  const header = groups.map((g, i) => {
    const label = g.sort ? `<a href="${g.sort}${other}.html" title="${esc(g.title)}">${esc(g.label)}</a>` : esc(g.label);
    return g.key === 'sn' ? pad(' ' + label, widths[i], true) : pad(label, widths[i]);
  }).join(' ');
  const lines = parts.map((p) => groups.map((g, i) => pad(trim(p.get(g.key)), widths[i], g.key === 'sn')).join(' '));
  return { header, lines };
}

/** The line under the table. */
export function totalsLine(rows, snap) {
  const t = totals(rows, snap);
  const n = (x, prec) => (has(x) ? fixed(x, prec) : '-');
  return (
    `block #${snap.block ?? '-'}: τ in pools: ${n(t.taoIn, 1)} total, ${n(t.locked, 1)} locked (${n(t.lockedPct, 1)}%), ` +
    `emission ${n(t.emission, 3)} τ/block, root selling ${n(t.rootSelling, 3)} τ/block, ` +
    `${n(t.burned, 3)} τ/block burned (as alpha), ${n(t.lockedIncrease, 3)} τ/block increase of locked τ`
  );
}

/**
 * Prepare a snapshot for rendering: derived fields, and the dereg column's
 * "now" for the lowest moving price outside immunity when the files give
 * moving prices but no dereg text.
 */
export function prepare(snap) {
  const rows = snap.subnets.map(derive);
  if (!rows.some((r) => r.dereg !== undefined)) {
    const cand = rows.filter((r) => !isImmune(r, snap));
    if (cand.length && cand.every((r) => has(r.moving_price))) {
      cand.reduce((a, b) => (b.moving_price < a.moving_price ? b : a)).dereg = 'now';
    }
  }
  return { ...snap, rows };
}

/**
 * The subnet lines of one view: {header, lines: [{sn, cls, html}]} in
 * display order. Options:
 *   filter(record, text)  keep the lines it returns true for
 *   pins: [sn]            these first, in this order
 *   cols: [group key]     lay out only these groups (null: the live line)
 */
export function rows(prepared, view, opts = {}) {
  let sorted = sortRows(prepared.rows, view, prepared);
  const marked = highlighted(sorted, view);
  const pins = (opts.pins ?? []).filter((sn) => sorted.some((r) => r.sn === sn));
  if (pins.length) {
    const bySn = new Map(sorted.map((r) => [r.sn, r]));
    sorted = pins.map((sn) => bySn.get(sn)).concat(sorted.filter((r) => !pins.includes(r.sn)));
  }
  const kept = [];
  for (const r of sorted) {
    const parts = rowParts(r, prepared);
    const text = parts.map(([, h]) => h).join('');
    if (!opts.filter || opts.filter(r, plain(text))) kept.push({ r, parts: new Map(parts), text });
  }
  const groups = opts.cols ? GROUPS.filter((g) => opts.cols.includes(g.key)) : null;
  const custom = groups && groups.length < GROUPS.length ? layout(kept.map((k) => k.parts), groups, view) : null;
  const lines = kept.map(({ r, text }, i) => {
    const cls = [marked.has(r.sn) && 'highlight', pins.includes(r.sn) && 'pinned'].filter(Boolean).join(' ');
    return { sn: r.sn, cls, html: `<i id="sn${r.sn}" class="${cls}">${custom ? custom.lines[i] : text}</i>` };
  });
  return { header: custom ? custom.header : headerLine(view), lines };
}

/**
 * The whole body of the page, as dtaostats.io serves it for this view.
 * opts.origin: where the data files are linked from in the disclaimer.
 * opts.filter, opts.grep: keep only some lines, and show the pattern on the
 * command line as a pipe into grep; opts.pins, opts.cols: see rows().
 */
export function body(prepared, view, opts = {}) {
  const origin = opts.origin ?? 'https://dtaostats.io';
  const shown = rows(prepared, view, opts);
  const lines = [
    `<span>${PROMPT}date --utc</span>`,
    `<b>${dateUtc(prepared.time)}</b>`,
    `<span>${PROMPT}python tokenomics.py --step 20${opts.grep ? esc(` | grep -iE '${opts.grep}'`) : ''}</span>`,
    shown.header,
    ...shown.lines.map((r) => r.html),
    `<b>${totalsLine(prepared.rows, prepared)}</b>`,
    `<span>${PROMPT}echo "$DISCLAIMER"</span>`,
    `<i style="width:100%;white-space:pre-line;">The information presented here does not constitute financial advice, and may contain errors. Use at your own risk, do your own research. For detailed calculations please use the numbers in the CSV at <a href="${origin}/dtaostats.csv">${origin}/dtaostats.csv</a> or the JSON at <a href="${origin}/dtaostats.json">${origin}/dtaostats.json</a>, as they have more decimals than those presented here.</i>`,
    `<span>${PROMPT}</span>`,
  ];
  return lines.join('\n') + '\n';
}
