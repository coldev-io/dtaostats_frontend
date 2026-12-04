// The column table. Each entry renders its exact text segment (separator included), so the
// full row is the concatenation and the phone layout is a subset. Header labels, gaps and
// tooltips are copied from the live page; `formula` is shown by `help <column>`.
// `<key>d.html` sorts ascending, except for columns marked `d: 'desc'` (measured on the live pages).
// Ties go by SN, except where marked `tie: 'price'`.
import { esc, fix, fixUnit, isNum } from './format.js';

const m = (v) => (isNum(v) ? v * 1000 : null);            // τ/α → mτ/α
const k = (v) => (isNum(v) ? v / 1000 : null);            // α → kα
const u = (title, body) => `<u title="${esc(title)}">${body}</u>`;
// Live page: "40H" beside a subnet whose falling moving price will make it the dereg candidate.
// The forecast needs EMAPriceHalvingBlocks and SubnetMovingAlpha (stake_utils.rs::update_moving_price),
// which the data files lack: a backend exports it as dereg_eta_hours.
// It has 3 characters, so 100 h and more (never seen live) print nothing rather than shift the row.
const eta = (h) => (isNum(h) && h >= 0 && h < 99.5 ? `${fix(h, 0, 0)}H`.padStart(3) : '   ');

function burnTitle(r) {
  return `${fix(r.alpha_out, 0, 0)} α out - ${fix(r.alpha_held, 0, 0)} α held = ${fix(r.alpha_burned, 0, 0)} α burned`;
}

function liqTitle(r) {
  // Fits every tooltip in three live snapshots (390 rows): the move is measured from the
  // trading price (old JSON trading_price) to eq_price along constant product, with τ and α
  // scaled from the pool: Δα = alpha_in·|√(tp/eq) − 1|, Δτ = tao_in·|1 − √(eq/tp)|.
  const tp = r.trading_price;
  if (![tp, r.tao_in, r.alpha_in, r.eq_price].every(isNum) || tp <= 0 || r.eq_price <= 0) return null;
  const da = r.alpha_in * Math.abs(Math.sqrt(tp / r.eq_price) - 1);
  const dt = r.tao_in * Math.abs(1 - Math.sqrt(r.eq_price / tp));
  // Seen on the live page: Δα of 75.8 and 356.2 α say "roughly equal", 1000.1 and 1004.7 α print
  // numbers. 1 kα is our assumption within that range.
  if (da < 1000) return 'price is (roughly) equal to liquidation price';
  return `${tp > r.eq_price ? 'selling' : 'buying'} ${fix(da / 1000, 0, 1)} kα for ${fix(dt, 0, 1)} τ ` +
    `would lead to equilibrium between price and liquidation price at ${fix(m(r.eq_price), 0, 2)} mτ/α`;
}

function ratio(v) {
  if (!isNum(v) || v <= 0) return '-'.padStart(9);
  return v >= 1 ? `${fix(v, 4, 2)}:1.00` : `1.00:${fix(1 / v, 4, 2)}`;
}

export const COLUMNS = [
  {
    id: 'sn', sort: 'sn', head: ['SN', '____'], title: 'subnet number', narrow: true,
    value: (r) => r.sn, formula: 'netuid',
    cell: (r, x) => `<a href="#sn${r.sn}">${String(r.sn).padStart(3)}</a>${x.marker}`,
  },
  {
    id: 'price', sort: 'price', head: ['tr.price', '____'], title: 'current price: alpha_sqrt', narrow: true,
    value: (r) => r.trading_price, formula: 'trading_price: what a trade pays now (old JSON trading_price), mτ/α',
    cell: (r, x) => `<a href="https://taostats.io/subnets/${r.sn}/chart" class="" title="mcap: ${x.mcap}">` +
      `${fixUnit(m(r.trading_price), 0, 3, ' mτ/α')}</a>`,
  },
  {
    id: 'mprice', sort: 'mprice', head: ['m.price', '__dereg__'], title: 'moving average price used for dereg order',
    value: (r) => r.moving_price,
    formula: 'moving_price = staking/stake_utils.rs::get_moving_alpha_price; dereg: now = lowest among ' +
      'non-immune subnets, NH = backend forecast dereg_eta_hours',
    cell: (r, x) => ` ${fixUnit(m(r.moving_price), 6, 3, ' mτ/α')} ${x.dereg ? 'now' : eta(r.dereg_eta_hours)}`,
  },
  {
    id: 'low_price', sort: 'low_price', head: ['low price', '_'],
    title: 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α',
    value: (r) => r.low_price, formula: 'low_price = tao_locked / (alpha_in + alpha_held - alpha_protocol): price once all held α is sold',
    cell: (r) => fixUnit(m(r.low_price), 7, 1, ' mτ/α'),
  },
  {
    id: 'low_ratio', sort: 'low_ratio', head: ['low%', '___'],
    title: 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held',
    value: (r) => r.low_pct, formula: 'low% = low_price / price × 100',
    cell: (r) => `=${fixUnit(r.low_pct, 4, 1, '%')}`,
  },
  {
    id: 'eqprice', sort: 'eqprice', head: ['eqpr', '_______'], title: 'price at equilibrium',
    value: (r) => r.eq_price, formula: 'eq_price = tao_in × alpha_in / ((alpha_in + alpha_held) / 2)²',
    cell: (r) => fix(m(r.eq_price), 9, 4),
  },
  {
    id: 'tao_in', sort: 'tao_in', head: ['τ in', '____'], title: 'τ in the LP', narrow: true, d: 'desc',
    value: (r) => r.tao_in, formula: 'tao_in = SubnetTAO, τ', cell: (r) => fix(r.tao_in, 9, 1),
  },
  {
    id: 'alpha_in', sort: 'alpha_in', head: ['kαin', '__'], title: 'α in the LP, per 1000',
    value: (r) => r.alpha_in, formula: 'alpha_in = SubnetAlphaIn, kα', cell: (r) => fix(k(r.alpha_in), 8, 1),
  },
  {
    id: 'alpha_held', sort: 'alpha_held', head: ['kαheld', '/prot_'],
    title: 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha',
    value: (r) => r.alpha_held, formula: 'alpha_held: α held by stakers; prot = SubnetProtocolAlpha, kα',
    cell: (r) => fix(k(r.alpha_held), 8, 1) + (r.alpha_protocol > 0 ? `/${fix(k(r.alpha_protocol), 4, 1)}` : '     '),
  },
  {
    id: 'alpha_burned', sort: 'alpha_burned', head: ['kαbrnd', '_'],
    title: 'the amount of α burned (SubnetAlphaOut minus sum(holdings))',
    value: (r) => r.alpha_burned, formula: 'alpha_burned = alpha_out - alpha_held, alpha_out = SubnetAlphaOut, kα',
    cell: (r) => ` ${u(burnTitle(r), `${fix(k(r.alpha_burned), 6, 1)}=${fixUnit(r.burned_pct, 4, 1, '%')}`)}`,
  },
  {
    id: 'bratio', sort: 'bratio', head: ['burn%', '_'], title: 'the amount of α burned as percentage of α out',
    value: (r) => r.burned_pct, formula: 'burn% = alpha_burned / alpha_out × 100', cell: () => '',
  },
  {
    id: 'ratio', sort: 'ratio', head: ['αin:αheld', '___'], title: 'the ratio between α in and α held', d: 'desc',
    value: (r) => r.alpha_ratio, formula: 'alpha_in / alpha_held', cell: (r) => ` ${ratio(r.alpha_ratio)}`,
  },
  {
    id: 'tao_locked', sort: 'tao_locked', head: ['τlocked', '____'],
    title: 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α',
    value: (r) => r.tao_locked, formula: 'tao_locked = tao_in × alpha_in / (alpha_in + alpha_held - alpha_protocol): τ left after all held α is sold',
    cell: (r) => fix(r.tao_locked, 10, 1),
  },
  {
    id: 'dereg_excess', sort: 'dereg_excess', head: ['τde', '__'], title: 'dereg excess in τ',
    value: (r) => r.tao_dereg_excess, formula: 'tao_dereg_excess, τ', cell: (r) => fix(r.tao_dereg_excess, 7, 1),
    tie: 'price',                                          // most are 0.0; the live page keeps price order
  },
  {
    id: 'liq_price', sort: 'liq_price', head: ['liq price', '___'],
    title: 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved',
    value: (r) => r.liq_price, formula: 'liq_price: from the backend (old files carry it; not derivable from the other fields)',
    cell: (r) => {
      const body = `${fixUnit(m(r.liq_price), 6, 2, ' mτ/α')}=${fixUnit(r.liq_pct, 5, 1, '%')}`;
      const t = liqTitle(r);
      return ` ${t ? u(t, body) : body}`;
    },
  },
  {
    id: 'liq_ratio', sort: 'liq_ratio', head: ['ratio', '_'], title: 'liquidation price : current price', d: 'desc',
    value: (r) => r.liq_pct, formula: 'liq_price / price × 100', cell: () => '',
  },
  {
    id: 'root_prop', sort: 'root_prop', head: ['prop', '__'], title: 'root proportion for this subnet', narrow: true,
    value: (r) => r.root_prop, formula: 'root_proportion = root_tao × tao_weight / (root_tao × tao_weight + alpha_issuance)',
    cell: (r) => ` ${fix(r.root_prop, 5, 3)}`,
  },
  {
    id: 'apy', sort: 'apy', head: ['DPY  WPY   FPY  APY', '___'],
    title: 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!',
    value: (r) => r.yield_365d, formula: 'α yield over 1, 7, 28 and 365 days, %',
    cell: (r) => ' ' +
      u('DPY; daily percentage yield of α', fixUnit(r.yield_1d, 3, 1, '%')) +
      u('WPY; weekly percentage yield of α', fixUnit(r.yield_7d, 4, 1, '%')) +
      u('FPY; 4-weekly percentage yield of α', fixUnit(r.yield_28d, 5, 1, '%')) +
      u('APY; annual percentage yield of α', fixUnit(r.yield_365d, 6, 1, '%')),
  },
  {
    id: 'price_drop', sort: 'price_drop', head: ['d/w/4w pricedrop', '__'],
    title: 'simulated price drop due to root selling in 1, 7 and 28 days', narrow: true,
    value: (r) => r.drop_7d, formula: 'simulated price change after 1, 7 and 28 days, %; sorts by 7 days',
    cell: (r) => [r.drop_1d, r.drop_7d, r.drop_28d].map((v) => fixUnit(v, 5, 1, '%')).join(''),
  },
  {
    id: 'net_yield', sort: 'net_yield', head: ['4w yld', '__'],
    title: 'combined result of 4 week yield and price drop, excludes other sell pressure',
    value: (r) => r.net_yield_28d, formula: '4-week yield combined with the 4-week price drop, %',
    cell: (r) => fixUnit(r.net_yield_28d, 6, 1, '%'),
  },
  {
    id: 'miner_burn', sort: 'miner_burn', head: ['burn%', '_'], title: 'miner burn %',
    value: (r) => r.miner_burn, formula: 'share of miner emission burned or recycled, %',
    cell: (r) => fixUnit(r.miner_burn, 6, 1, '%'),
  },
  {
    id: 'est_yield', sort: 'est_yield', head: ['4w est', '_'],
    title: 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)',
    narrow: true, value: (r) => r.est_yield_28d, formula: '4w yld including miner sell pressure, %',
    cell: (r) => fixUnit(r.est_yield_28d, 6, 1, '%'),
  },
];

export const BY_SORT = new Map(COLUMNS.map((c) => [c.sort, c]));

/** Whether a view sorts ascending: `d` pages use the column's own direction, `u` the reverse. */
export const ascending = (col, dir) => (dir === 'd') === (col?.d !== 'desc');
