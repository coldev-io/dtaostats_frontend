// Text view: the fixed-width lines of the original page (`tokenomics.py`
// output wrapped in <i> rows), rebuilt from the same prepared rows as the
// table. On the reference snapshot every row is character-identical to what
// dtaostats.io printed (tests/textview.test.mjs). Pure string functions.

import { esc, fixed, ktao, ratio } from './format.js';
import { eqTrade, marketCap } from './derive.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const NBSP = '&nbsp;';

/**
 * Python-style "%{width}.{decimals}f"; blanks keep the width when the value is missing.
 * Python keeps the sign of a negative zero (a CSV "-0.0000" prints "-0.0"), JS drops it.
 */
const num = (v, width, decimals) => {
  if (!isNum(v)) return ''.padStart(width);
  return `${Object.is(v, -0) ? '-' : ''}${v.toFixed(decimals)}`.padStart(width);
};
/** A number with a unit; when missing the whole field becomes spaces. */
const unit = (v, width, decimals, suffix) => (isNum(v) ? `${num(v, width, decimals)}${suffix}` : ' '.repeat(width + suffix.length));
/** v × factor, keeping missing values missing (null × 1000 would be 0). */
const times = (v, factor) => (isNum(v) ? v * factor : null);

// Header of the original page: [sort page name, label, title, &nbsp; after it].
const HEADER = [
  ['sn', 'SN', 'subnet number', 4],
  ['price', 'tr.price', 'current price: alpha_sqrt', 4],
  ['mprice', 'm.price', 'moving average price used for dereg order', 2, `dereg${NBSP.repeat(2)}`],
  ['low_price', 'low price', 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α', 1],
  ['low_ratio', 'low%', 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in'
    + ' - the maximum price drop on full dump of α held', 3],
  ['eqprice', 'eqpr', 'price at equilibrium', 7],
  ['tao_in', 'τ in', 'τ in the LP', 4],
  ['alpha_in', 'kαin', 'α in the LP, per 1000', 2],
  ['alpha_held', 'kαheld', 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha', 0, `/prot${NBSP}`],
  ['alpha_burned', 'kαbrnd', 'the amount of α burned (SubnetAlphaOut minus sum(holdings))', 1],
  ['bratio', 'burn%', 'the amount of α burned as percentage of α out', 1],
  ['ratio', 'αin:αheld', 'the ratio between α in and α held', 3],
  ['tao_locked', 'τlocked', 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α', 4],
  ['dereg_excess', 'τde', 'dereg excess in τ', 2],
  ['liq_price', 'liq price', 'liquidation price; τ in the pool divided by α held,'
    + ' the price holders get if the subnet would be dissolved', 3],
  ['liq_ratio', 'ratio', 'liquidation price : current price', 1],
  ['root_prop', 'prop', 'root proportion for this subnet', 2],
  ['apy', 'DPY  WPY   FPY  APY', 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!', 3],
  ['price_drop', 'd/w/4w pricedrop', 'simulated price drop due to root selling in 1, 7 and 28 days', 2],
  ['net_yield', '4w yld', 'combined result of 4 week yield and price drop, excludes other sell pressure', 2],
  ['miner_burn', 'burn%', 'miner burn %', 1],
  ['est_yield', '4w est', 'combined result of 4 week yield, price drop,'
    + ' including miner sell pressure (assuming miners sell all their earnings)', 1],
];

const YIELD_TIPS = ['DPY; daily', 'WPY; weekly', 'FPY; 4-weekly', 'APY; annual'].map((s) => `${s} percentage yield of α`);

/**
 * Header line. `hrefFor(pageName)` gives the link of a column, e.g. the
 * permalink of the sort the original's "<pageName>d.html" stood for;
 * `keyFor(pageName)`, if given, the column id put in data-sort.
 */
export function textHeaderHtml(hrefFor, keyFor = null) {
  const parts = HEADER.map(([page, label, title, gap, after = '']) => {
    const key = keyFor ? ` data-sort="${esc(keyFor(page))}"` : '';
    return `<a href="${esc(hrefFor(page))}"${key} title="${esc(title)}">${esc(label)}</a>${NBSP.repeat(gap)}${after}`;
  });
  return ` ${parts.join('')}`;
}

function tip(title, text) {
  return `<u title="${esc(title)}">${esc(text)}</u>`;
}

/** One subnet as the original printed it. `row._v` holds the column values (columns.js). */
export function textRowHtml(row, ctx) {
  const v = row._v;
  const d = ctx.dereg.get(row.sn) || {};
  const mcap = marketCap(row);
  const chart = ctx.cfg.chartUrl.replace('{sn}', String(row.sn));

  let marker = NBSP.repeat(2);
  if (d.marker === '💀') marker = tip(d.markerTitle, '💀');
  else if (d.marker === '+') marker = `${tip(d.markerTitle, '+')}${NBSP}`;

  const priceText = isNum(v.price) ? `${fixed(v.price * 1000, 3)} mτ/α` : '';
  const price = `<a href="${esc(chart)}" class="" title="${mcap === null ? '' : `mcap: ${ktao(mcap)}`}">${esc(priceText)}</a>`;

  let burned = `${num(times(v.alpha_burned, 1e-3), 6, 1)}=${num(v.burn_ratio, 4, 1)}%`;
  if (isNum(row.alpha_out) && isNum(row.alpha_held) && isNum(v.alpha_burned)) {
    burned = tip(`${row.alpha_out.toFixed(0)} α out - ${row.alpha_held.toFixed(0)} α held = ${v.alpha_burned.toFixed(0)} α burned`, burned);
  }

  const trade = eqTrade(row);
  let liqTip = '';
  if (trade && trade.action === 'equal') liqTip = 'price is (roughly) equal to liquidation price';
  else if (trade) {
    liqTip = `${trade.action} ${(trade.alpha / 1000).toFixed(1)} kα for ${trade.tao.toFixed(1)} τ`
      + ` would lead to equilibrium between price and liquidation price at ${(trade.price * 1000).toFixed(2)} mτ/α`;
  }
  const liq = `${unit(times(v.liq_price, 1000), 6, 2, ' mτ/α')}=${num(v.liq_ratio, 5, 1)}%`;

  const yields = [[v.dpy, 3], [v.wpy, 4], [v.fpy, 5], [v.apy, 6]]
    .map(([y, w], i) => tip(YIELD_TIPS[i], `${num(y, w, 1)}%`)).join('');

  const text = [
    `<a href="#sn${row.sn}">${String(row.sn).padStart(3)}</a>`,
    marker,
    price,
    ` ${unit(times(v.mprice, 1000), 6, 3, ' mτ/α')}`,
    d.now ? ' now' : '    ',
    `${unit(times(v.low_price, 1000), 7, 1, ' mτ/α')}=${num(v.low_ratio, 4, 1)}%`,
    num(times(v.eq_price, 1000), 9, 4),
    num(v.tao_in, 9, 1),
    num(times(v.alpha_in, 1e-3), 8, 1),
    num(times(v.alpha_held, 1e-3), 8, 1),
    v.alpha_protocol ? `/${num(times(v.alpha_protocol, 1e-3), 4, 1)}` : '     ',
    ` ${burned}`,
    ` ${ratio(v.alpha_ratio).padStart(9)}`,
    num(v.tao_locked, 10, 1),
    num(v.tao_dereg_excess, 7, 1),
    ` ${liqTip ? tip(liqTip, liq) : liq}`,
    ` ${num(v.root_prop, 5, 3)}`,
    ` ${yields}`,
    ...[v.drop_1d, v.drop_7d, v.drop_28d].map((x) => `${num(x, 5, 1)}%`),
    ...[v.net_yield, v.miner_burn, v.est_yield].map((x) => ` ${num(x, 5, 1)}%`),
  ].join('');
  const cls = ctx.pinned.has(row.sn) ? 'highlight' : '';
  return `<i id="sn${row.sn}" data-sn="${row.sn}" class="${cls}">${text}</i>`;
}

export const textBodyHtml = (rows, ctx) => rows.map((r) => textRowHtml(r, ctx)).join('\n');

/**
 * Narrow screens: the same kind of fixed-width lines with fewer columns,
 * each as wide as its longest value (like `column -t`). Returns { head, body }.
 * `hrefFor(key)` gives a header's sort link.
 */
export function compactTextHtml(rows, cols, ctx, hrefFor) {
  // prices without the repeated unit (the help says they are in mτ/α), so the lines fit a phone
  const cell = (r, c) => (r._t[c.id] ?? '').replace(/ mτ\/α$/, '');
  const widths = cols.map((c) => Math.max(c.label.length, ...rows.map((r) => cell(r, c).length)));
  const head = cols.map((c, i) => {
    const link = `<a href="${esc(hrefFor(c.id))}" data-sort="${esc(c.id)}" title="${esc(c.title)}">${esc(c.label)}</a>`;
    return ' '.repeat(widths[i] - c.label.length) + link;
  }).join(' ');
  const body = rows.map((r) => {
    const cells = cols.map((c, i) => {
      const t = cell(r, c);
      const href = t && c.href ? c.href(r, ctx) : '';
      const pad = ' '.repeat(widths[i] - t.length);
      return href ? `${pad}<a href="${esc(href)}">${esc(t)}</a>` : pad + esc(t);
    }).join(' ');
    const cls = ctx.pinned.has(r.sn) ? 'highlight' : '';
    return `<i id="sn${r.sn}" data-sn="${r.sn}" class="${cls}">${cells}</i>`;
  }).join('\n');
  return { head, body };
}
