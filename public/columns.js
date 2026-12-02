// Table header and sort orders. Each column keeps the page name the live site uses
// (priced.html, tao_ind.html, ...) so old links still work.

import { escapeHtml } from './format.js';

// [page, tooltip, label, sort key, direction, gap after the label]
// Directions match the live site: most pages ascending, a few descending.
export const COLUMNS = [
  ['snd', 'subnet number', 'SN', 'sn', 'asc', '&nbsp;&nbsp;&nbsp;&nbsp;'],
  ['priced', 'current price: alpha_sqrt', 'tr.price', 'price', 'asc', '&nbsp;&nbsp;&nbsp;&nbsp;'],
  ['mpriced', 'moving average price used for dereg order', 'm.price', 'moving_price', 'asc', '&nbsp;&nbsp;dereg&nbsp;&nbsp;'],
  ['low_priced', 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α', 'low price', 'low_price', 'asc', '&nbsp;'],
  ['low_ratiod', 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held', 'low%', 'low_ratio', 'asc', '&nbsp;&nbsp;&nbsp;'],
  ['eqpriced', 'price at equilibrium', 'eqpr', 'eq_price', 'asc', '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;'],
  ['tao_ind', 'τ in the LP', 'τ in', 'tao_in', 'desc', '&nbsp;&nbsp;&nbsp;&nbsp;'],
  ['alpha_ind', 'α in the LP, per 1000', 'kαin', 'alpha_in', 'asc', '&nbsp;&nbsp;'],
  ['alpha_heldd', 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha', 'kαheld', 'alpha_held', 'asc', '/prot&nbsp;'],
  ['alpha_burnedd', 'the amount of α burned (SubnetAlphaOut minus sum(holdings))', 'kαbrnd', 'alpha_burned', 'asc', '&nbsp;'],
  ['bratiod', 'the amount of α burned as percentage of α out', 'burn%', 'burn_ratio', 'asc', '&nbsp;'],
  ['ratiod', 'the ratio between α in and α held', 'αin:αheld', 'alpha_ratio', 'desc', '&nbsp;&nbsp;&nbsp;'],
  ['tao_lockedd', 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α', 'τlocked', 'tao_locked', 'asc', '&nbsp;&nbsp;&nbsp;&nbsp;'],
  ['dereg_excessd', 'dereg excess in τ', 'τde', 'tao_dereg_excess', 'asc', '&nbsp;&nbsp;'],
  ['liq_priced', 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved', 'liq price', 'liq_price', 'asc', '&nbsp;&nbsp;&nbsp;'],
  ['liq_ratiod', 'liquidation price : current price', 'ratio', 'liq_ratio', 'desc', '&nbsp;'],
  ['root_propd', 'root proportion for this subnet', 'prop', 'root_prop', 'asc', '&nbsp;&nbsp;'],
  ['apyd', 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!', 'DPY  WPY   FPY  APY', 'yield_week', 'asc', '&nbsp;&nbsp;&nbsp;'],
  ['price_dropd', 'simulated price drop due to root selling in 1, 7 and 28 days', 'd/w/4w pricedrop', 'drop_week', 'asc', '&nbsp;&nbsp;'],
  ['net_yieldd', 'combined result of 4 week yield and price drop, excludes other sell pressure', '4w yld', 'net_yield', 'asc', '&nbsp;&nbsp;'],
  ['miner_burnd', 'miner burn %', 'burn%', 'miner_burn', 'asc', '&nbsp;'],
  ['est_yieldd', 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)', '4w est', 'est_yield', 'asc', '&nbsp;'],
];

// The front page: best estimated 4-week yield first.
export const DEFAULT_SORT = { key: 'est_yield', dir: 'desc' };

// One header row. Each column is a columnheader for screen readers; on screen it is the
// same single line as the original. The "dereg" label sits in the m.price gap on the live
// page but is its own column here, so headers and cells pair up one to one (23 each).
export function renderHeader() {
  const th = (html) => `<span role="columnheader">${html}</span>`;
  const heads = COLUMNS.map(([page, title, label, , , gap]) => {
    const link = `<a href="${page}.html" title="${escapeHtml(title)}">${label}</a>`;
    if (page === 'mpriced') return th(link + '&nbsp;&nbsp;') + th('dereg&nbsp;&nbsp;');
    return th(link + gap);
  });
  return `<span role="row"> ${heads.join('')}</span>`;
}

// What each column means, for touch screens, which never show the header tooltips.
// Hidden on other screens by style.css, so the desktop page stays as it was.
export function renderColumnHelp() {
  const rows = COLUMNS.map(([, title, label]) => `<dt>${label.replace(/\s+/g, ' ')}</dt><dd>${escapeHtml(title)}</dd>`);
  return `<details class="colhelp"><summary>Column help</summary><dl>${rows.join('')}</dl></details>`;
}

// Words for the page title and heading, e.g. "sorted by τ in, highest first".
export function describeSort(page) {
  const c = COLUMNS.find(([p]) => p === page) ?? COLUMNS.find((c) => c[3] === DEFAULT_SORT.key);
  const { dir } = sortFor(page);
  const label = c[2].replace(/\s+/g, ' ');
  return `sorted by ${label}, ${dir === 'desc' ? 'highest' : 'lowest'} first`;
}

// Page name (from the URL path or ?sort=) to a sort order.
export function sortFor(page) {
  const c = COLUMNS.find(([p]) => p === page);
  return c ? { key: c[3], dir: c[4] } : DEFAULT_SORT;
}

const value = (r, key) => (key === 'alpha_ratio' ? r.alpha_in / r.alpha_held : r[key]);

// Rows missing the sort value (e.g. no moving price yet) are left out, as the live
// m.price page leaves out subnets it has no moving price for. If the data has the value
// for no row at all, the page falls back to the front-page order rather than going empty.
export function sortRows(rows, sort) {
  return sortWithNote(rows, sort).rows;
}

// Same, plus a note for the page when it had to fall back.
export function sortWithNote(rows, { key, dir }) {
  const sign = dir === 'desc' ? -1 : 1;
  const have = rows.filter((r) => Number.isFinite(value(r, key)));
  if (have.length === 0 && key !== DEFAULT_SORT.key) {
    const label = COLUMNS.find((c) => c[3] === key)?.[2] ?? key;
    return { rows: sortRows(rows, DEFAULT_SORT), note: `${label} is not in the data yet, showing the default order` };
  }
  return { rows: have.sort((a, b) => sign * (value(a, key) - value(b, key)) || a.sn - b.sn), note: null };
}
