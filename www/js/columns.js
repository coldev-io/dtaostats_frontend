// The header line and the sort orders of dtaostats.io.
//
// Every header is a link to a pre-sorted page: `<key>d.html` and
// `<key>u.html` are the two directions of one order. A "d" page links its
// headers to the "u" pages and the other way round; "/" is est_yieldu.html.
// `first` is the direction of the "d" page. `ties` is the order equal values
// keep: the file order (by price) for most columns, the subnet number for
// miner burn, as observed on the live site.

import { isImmune } from './derive.js';

export const COLUMNS = [
  { key: 'sn', label: 'SN', title: 'subnet number', pre: ' ', get: (r) => r.sn },
  { key: 'price', label: 'tr.price', title: 'current price: alpha_sqrt', pre: '    ', get: (r) => r.price, highlight: true },
  { key: 'mprice', label: 'm.price', title: 'moving average price used for dereg order', pre: '    ', get: (r) => r.moving_price, rows: (r, snap) => !isImmune(r, snap) },
  { key: 'low_price', label: 'low price', title: 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α', pre: '  dereg  ', get: (r) => r.low_price },
  { key: 'low_ratio', label: 'low%', title: 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held', pre: ' ', get: (r) => r.low_ratio },
  { key: 'eqprice', label: 'eqpr', title: 'price at equilibrium', pre: '   ', get: (r) => r.eq_price },
  { key: 'tao_in', label: 'τ in', title: 'τ in the LP', pre: '       ', get: (r) => r.tao_in, first: 'desc' },
  { key: 'alpha_in', label: 'kαin', title: 'α in the LP, per 1000', pre: '    ', get: (r) => r.alpha_in },
  { key: 'alpha_held', label: 'kαheld', title: 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha', pre: '  ', get: (r) => r.alpha_held },
  { key: 'alpha_burned', label: 'kαbrnd', title: 'the amount of α burned (SubnetAlphaOut minus sum(holdings))', pre: '/prot ', get: (r) => r.alpha_burned },
  { key: 'bratio', label: 'burn%', title: 'the amount of α burned as percentage of α out', pre: ' ', get: (r) => r.burn_ratio },
  { key: 'ratio', label: 'αin:αheld', title: 'the ratio between α in and α held', pre: ' ', get: (r) => r.alpha_ratio, first: 'desc' },
  { key: 'tao_locked', label: 'τlocked', title: 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α', pre: '   ', get: (r) => r.tao_locked },
  { key: 'dereg_excess', label: 'τde', title: 'dereg excess in τ', pre: '    ', get: (r) => r.tao_dereg_excess },
  { key: 'liq_price', label: 'liq price', title: 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved', pre: '  ', get: (r) => r.liq_price },
  { key: 'liq_ratio', label: 'ratio', title: 'liquidation price : current price', pre: '   ', get: (r) => r.liq_ratio, first: 'desc' },
  { key: 'root_prop', label: 'prop', title: 'root proportion for this subnet', pre: ' ', get: (r) => r.root_prop },
  { key: 'apy', label: 'DPY  WPY   FPY  APY', title: 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!', pre: '  ', get: (r) => r.apy },
  { key: 'price_drop', label: 'd/w/4w pricedrop', title: 'simulated price drop due to root selling in 1, 7 and 28 days', pre: '   ', get: (r) => r.drop_7d },
  { key: 'net_yield', label: '4w yld', title: 'combined result of 4 week yield and price drop, excludes other sell pressure', pre: '  ', get: (r) => r.net_yield },
  { key: 'miner_burn', label: 'burn%', title: 'miner burn %', pre: '  ', get: (r) => r.miner_burn, ties: 'sn' },
  { key: 'est_yield', label: '4w est', title: 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)', pre: ' ', get: (r) => r.est_yield },
];
export const HEADER_TAIL = ' ';

export const BY_KEY = new Map(COLUMNS.map((c) => [c.key, c]));

// The parts of a line, for `cols`: key, header label, the page it sorts by.
export const GROUPS = [
  ['sn', 'SN', 'sn'], ['price', 'tr.price', 'price'], ['mprice', 'm.price', 'mprice'], ['dereg', 'dereg', null],
  ['low', 'low price  low%', 'low_price'], ['eqprice', 'eqpr', 'eqprice'], ['tao_in', 'τ in', 'tao_in'],
  ['alpha_in', 'kαin', 'alpha_in'], ['alpha_held', 'kαheld/prot', 'alpha_held'], ['burned', 'kαbrnd burn%', 'alpha_burned'],
  ['ratio', 'αin:αheld', 'ratio'], ['tao_locked', 'τlocked', 'tao_locked'], ['dereg_excess', 'τde', 'dereg_excess'],
  ['liq', 'liq price   ratio', 'liq_price'], ['root_prop', 'prop', 'root_prop'], ['apy', 'DPY  WPY   FPY    APY', 'apy'],
  ['price_drop', 'd/w/4w pricedrop', 'price_drop'], ['net_yield', '4w yld', 'net_yield'], ['miner_burn', 'burn%', 'miner_burn'],
  ['est_yield', '4w est', 'est_yield'],
].map(([key, label, sort]) => ({ key, label, sort, title: sort ? BY_KEY.get(sort).title : 'dereg order' }));

/** The order dtaostats.io shows at "/". */
export const DEFAULT_VIEW = { key: 'est_yield', suffix: 'u' };

/**
 * Parse a page name such as "priced.html" or "/est_yieldu.html" into
 * {key, suffix}; anything else gives the default view.
 */
export function viewFromPath(path) {
  const m = /([a-z_]+)([du])\.html$/.exec(path || '');
  if (m && BY_KEY.has(m[1])) return { key: m[1], suffix: m[2] };
  return { ...DEFAULT_VIEW };
}

export function pageName(view) {
  return `${view.key}${view.suffix}.html`;
}

/**
 * Sort like Python's sorted(rows, key=..., reverse=...): stable, and with
 * reverse=True equal values keep their order. Rows without a value go last.
 */
export function sortRows(rows, view, snap) {
  const col = BY_KEY.get(view.key);
  const desc = (col.first === 'desc') === (view.suffix === 'd');
  let base = col.rows ? rows.filter((r) => col.rows(r, snap)) : rows.slice();
  if (col.ties === 'sn') base = base.sort((a, b) => a.sn - b.sn);
  const known = base.filter((r) => Number.isFinite(col.get(r)));
  const unknown = base.filter((r) => !Number.isFinite(col.get(r)));
  known.sort((a, b) => (desc ? col.get(b) - col.get(a) : col.get(a) - col.get(b)));
  return known.concat(unknown);
}

/**
 * Rows marked on the price pages: walking down the page, the rows where
 * α in : α held reaches a new high. Returns a Set of subnet numbers.
 */
export function highlighted(sorted, view) {
  const out = new Set();
  if (!BY_KEY.get(view.key).highlight) return out;
  let best = -Infinity;
  for (const r of sorted) {
    if (r.alpha_ratio > best) { best = r.alpha_ratio; out.add(r.sn); }
  }
  return out;
}
