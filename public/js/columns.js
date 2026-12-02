// Column definitions. Each column has a header made of sort links (and plain
// text) and a cell renderer returning text parts, so a cell can carry several
// values with their own tooltips, exactly like the original page.
//
// Sort keys deliberately match the original page names: /priced.html sorted by
// "price", /est_yieldd.html by "est_yield", ... (see the nginx redirect).

import { fixed, isNum, kilo, mtao, pad, pct, ratio } from './format.js';

const TAOSTATS = (sn) => `https://taostats.io/subnets/${sn}/chart`;

/** Numeric value used for sorting, per sort key. Missing values sort last. */
export const SORT_VALUES = {
  sn: (r) => r.sn,
  price: (r) => r.price,
  mprice: (r) => r.mprice,
  dereg: (r) => r.dereg_rank, // ?sort=dereg&dir=asc: next in line for deregistration first
  low_price: (r) => r.low_price,
  low_ratio: (r) => r.low_ratio,
  eqprice: (r) => r.eq_price,
  tao_in: (r) => r.tao_in,
  alpha_in: (r) => r.alpha_in,
  alpha_held: (r) => r.alpha_held,
  alpha_burned: (r) => r.alpha_burned,
  bratio: (r) => r.bratio,
  ratio: (r) => r.alpha_ratio,
  tao_locked: (r) => r.tao_locked,
  dereg_excess: (r) => r.dereg_excess,
  liq_price: (r) => r.liq_price,
  liq_ratio: (r) => r.liq_ratio,
  root_prop: (r) => r.root_prop,
  dpy: (r) => r.dpy,
  wpy: (r) => r.wpy,
  fpy: (r) => r.fpy,
  apy: (r) => r.apy,
  drop_1d: (r) => r.drop_1d,
  drop_1w: (r) => r.drop_1w,
  price_drop: (r) => r.price_drop,
  net_yield: (r) => r.net_yield,
  miner_burn: (r) => r.miner_burn,
  est_yield: (r) => r.est_yield,
};

export const DEFAULT_SORT = { key: 'est_yield', dir: 'desc' };

const link = (key, text, title) => ({ key, text, title });

function deregTitle(r, blockSeconds) {
  let when = '';
  if (isNum(r.immunity_left)) {
    when = r.immunity_left > 0
      ? ` (${((r.immunity_left * blockSeconds) / 86400).toFixed(1)} days of immunity left)`
      : ' (not immune)';
  }
  return `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH${when}`;
}

function equilibriumTitle(r) {
  const t = r.eq_trade;
  if (!t) return undefined;
  return `${t.sell ? 'selling' : 'buying'} ${(t.alpha / 1000).toFixed(1)} kα for ${t.tao.toFixed(1)} τ `
    + `would lead to equilibrium between price and liquidation price at ${(r.eq_price * 1000).toFixed(2)} mτ/α`;
}

/** "value=ratio%" pair, ratio padded like the original fixed-width output. */
const pair = (value, ratioPct, width) => (isNum(ratioPct) ? `${value}=${pad(pct(ratioPct, 1), width)}` : value);

/**
 * Subnet ownership can pass to the lock-conviction leader only once the subnet is
 * this many blocks old (subtensor staking/lock.rs: ONE_YEAR = 7200 * 365 + 1800).
 */
export const TAKEOVER_AGE_BLOCKS = 7200 * 365 + 1800;

/**
 * The two characters after the subnet number, as on dtaostats.io: 💀 for the
 * unfavorable deregistration rule, else + while the subnet is too young for an
 * ownership takeover, else blank.
 */
function marker(r, ctx) {
  if (r.dereg_unfavorable) return [{ text: '💀', title: deregTitle(r, ctx.blockSeconds) }];
  if (isNum(r.age_blocks) && r.age_blocks >= 0 && r.age_blocks < TAKEOVER_AGE_BLOCKS) {
    const days = (r.age_blocks * ctx.blockSeconds) / 86400;
    return [{ text: '+', title: `${days.toFixed(1)} days old, not ready for takeover` }, ' '];
  }
  return ['  '];
}

export const COLUMNS = [
  {
    id: 'sn',
    fields: ['sn'],
    head: [' ', link('sn', 'SN', 'subnet number')],
    cell: (r, ctx) => [{ text: String(r.sn).padStart(3), href: `#sn${r.sn}` }, ...marker(r, ctx)],
  },
  {
    id: 'price',
    fields: ['price'],
    head: [link('price', 'tr.price', 'current price: alpha_sqrt')],
    cell: (r) => [{
      text: mtao(r.price, 3),
      href: TAOSTATS(r.sn),
      title: isNum(r.mcap) ? `mcap: ${(r.mcap / 1000).toFixed(1)}kτ` : undefined,
      external: true,
    }],
  },
  {
    id: 'mprice',
    fields: ['mprice'],
    head: [link('mprice', 'm.price', 'moving average price used for dereg order')],
    cell: (r) => [{
      text: mtao(r.mprice, 3),
      title: isNum(r.dereg_rank) ? `next in line for deregistration: #${r.dereg_rank}` : undefined,
    }],
  },
  {
    // Plain header and always shown, like the original; "now" marks the subnet
    // next in line for deregistration when the data has the order (dereg_rank).
    id: 'dereg',
    fields: ['dereg_rank'],
    always: true,
    head: ['dereg'],
    cell: (r) => (r.dereg_rank === 1 ? ['now'] : []),
  },
  {
    id: 'low',
    fields: ['low_price'],
    head: [
      link('low_price', 'low price', 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α'),
      ' ',
      link('low_ratio', 'low%', 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held'),
    ],
    cell: (r) => [pair(mtao(r.low_price, 1), r.low_ratio, 5)],
  },
  {
    id: 'eqprice',
    fields: ['eq_price'],
    head: [link('eqprice', 'eqpr', 'price at equilibrium')],
    cell: (r) => [isNum(r.eq_price) ? (r.eq_price * 1000).toFixed(4) : ''],
  },
  {
    id: 'tao_in',
    fields: ['tao_in'],
    head: [link('tao_in', 'τ in', 'τ in the LP')],
    cell: (r) => [fixed(r.tao_in, 1)],
  },
  {
    id: 'alpha_in',
    fields: ['alpha_in'],
    head: [link('alpha_in', 'kαin', 'α in the LP, per 1000')],
    cell: (r) => [kilo(r.alpha_in)],
  },
  {
    id: 'alpha_held',
    fields: ['alpha_held'],
    head: [link('alpha_held', 'kαheld', 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha'), '/prot'],
    // "held/prot" with prot right-aligned in 4 characters ("1046.9/ 8.0"), as the original
    // prints it; without protocol alpha the 5-character slot stays blank so held values line up.
    cell: (r) => [r.alpha_protocol > 0
      ? `${kilo(r.alpha_held)}/${kilo(r.alpha_protocol).padStart(4)}`
      : `${kilo(r.alpha_held)}     `],
  },
  {
    id: 'burned',
    fields: ['alpha_burned'],
    head: [
      link('alpha_burned', 'kαbrnd', 'the amount of α burned (SubnetAlphaOut minus sum(holdings))'),
      ' ',
      link('bratio', 'burn%', 'the amount of α burned as percentage of α out'),
    ],
    cell: (r) => [{
      text: pair(kilo(r.alpha_burned), r.bratio, 5),
      title: isNum(r.alpha_out) && isNum(r.alpha_held) && isNum(r.alpha_burned)
        ? `${Math.round(r.alpha_out)} α out - ${Math.round(r.alpha_held)} α held = ${Math.round(r.alpha_burned)} α burned`
        : undefined,
    }],
  },
  {
    id: 'ratio',
    fields: ['alpha_ratio'],
    head: [link('ratio', 'αin:αheld', 'the ratio between α in and α held')],
    cell: (r) => [isNum(r.alpha_in) && isNum(r.alpha_held) ? ratio(r.alpha_in, r.alpha_held) : ratio(r.alpha_ratio, 1)],
  },
  {
    id: 'tao_locked',
    fields: ['tao_locked'],
    head: [link('tao_locked', 'τlocked', 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α')],
    cell: (r) => [fixed(r.tao_locked, 1)],
  },
  {
    id: 'dereg_excess',
    fields: ['dereg_excess'],
    head: [link('dereg_excess', 'τde', 'dereg excess in τ')],
    cell: (r) => [fixed(r.dereg_excess, 1)],
  },
  {
    id: 'liq',
    fields: ['liq_price'],
    head: [
      link('liq_price', 'liq price', 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved'),
      ' ',
      link('liq_ratio', 'ratio', 'liquidation price : current price'),
    ],
    cell: (r) => [{ text: pair(mtao(r.liq_price, 2), r.liq_ratio, 6), title: equilibriumTitle(r) }],
  },
  {
    id: 'root_prop',
    fields: ['root_prop'],
    head: [link('root_prop', 'prop', 'root proportion for this subnet')],
    cell: (r) => [fixed(r.root_prop, 3)],
  },
  {
    id: 'yield',
    fields: ['dpy', 'wpy', 'fpy', 'apy'],
    head: [
      link('dpy', 'DPY', 'DPY; daily percentage yield of α'), '  ',
      link('wpy', 'WPY', 'WPY; weekly percentage yield of α'), '   ',
      link('fpy', 'FPY', 'FPY; 4-weekly percentage yield of α'), '  ',
      link('apy', 'APY', 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!'),
    ],
    cell: (r) => [
      { text: pad(pct(r.dpy), 4), title: 'DPY; daily percentage yield of α' },
      { text: pad(pct(r.wpy), 5), title: 'WPY; weekly percentage yield of α' },
      { text: pad(pct(r.fpy), 6), title: 'FPY; 4-weekly percentage yield of α' },
      { text: pad(pct(r.apy), 7), title: 'APY; annual percentage yield of α' },
    ],
  },
  {
    id: 'drop',
    fields: ['drop_1d', 'drop_1w', 'price_drop'],
    head: [
      link('drop_1d', 'd', 'simulated price drop due to root selling in 1 day'), '/',
      link('drop_1w', 'w', 'simulated price drop due to root selling in 7 days'), '/',
      link('price_drop', '4w pricedrop', 'simulated price drop due to root selling in 1, 7 and 28 days'),
    ],
    cell: (r) => [
      { text: pad(pct(r.drop_1d), 5), title: 'simulated price drop in 1 day' },
      { text: pad(pct(r.drop_1w), 6), title: 'simulated price drop in 7 days' },
      { text: pad(pct(r.price_drop), 6), title: 'simulated price drop in 28 days' },
    ],
  },
  {
    id: 'net_yield',
    fields: ['net_yield'],
    head: [link('net_yield', '4w yld', 'combined result of 4 week yield and price drop, excludes other sell pressure')],
    cell: (r) => [pct(r.net_yield)],
  },
  {
    id: 'miner_burn',
    fields: ['miner_burn'],
    head: [link('miner_burn', 'burn%', 'miner burn %')],
    cell: (r) => [pct(r.miner_burn)],
  },
  {
    id: 'est_yield',
    fields: ['est_yield'],
    head: [link('est_yield', '4w est', 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)')],
    cell: (r) => [pct(r.est_yield)],
  },
];

/** Columns that have at least one value in the data (and those always shown). */
export function visibleColumns(rows) {
  return COLUMNS.filter((c) => c.always || rows.some((r) => c.fields.some((f) => r[f] !== undefined && r[f] !== null)));
}

/** Sort rows in place; missing values always go last. */
export function sortRows(rows, { key, dir }) {
  const value = SORT_VALUES[key] ?? SORT_VALUES[DEFAULT_SORT.key];
  const sign = dir === 'asc' ? 1 : -1;
  return rows.sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    const ma = !isNum(va);
    const mb = !isNum(vb);
    if (ma || mb) return ma === mb ? a.sn - b.sn : (ma ? 1 : -1);
    return va === vb ? a.sn - b.sn : sign * (va - vb);
  });
}
