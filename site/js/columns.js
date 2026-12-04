// Column specification: one entry per column of the grid. Header labels, tooltips,
// widths, cell formatting and sort routes all come from here, so header and rows
// cannot drift apart. Route names are the legacy page names (`priced.html`, ...).

import { compactTao, esc, fixed, kilo, mtao, pct, ratio } from './format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Sort routes: legacy page key -> value getter. */
export const ROUTES = {
  sn: (s) => s.netuid,
  price: (s) => s.price,
  mprice: (s) => s.moving_price,
  dereg: (s) => (isNum(s.dereg_rank) ? -s.dereg_rank : undefined),
  low_price: (s) => s.low_price,
  low_ratio: (s) => s.low_pct,
  eqprice: (s) => s.eq_price,
  tao_in: (s) => s.tao_in,
  alpha_in: (s) => s.alpha_in,
  alpha_held: (s) => s.alpha_held,
  alpha_burned: (s) => s.alpha_burned,
  bratio: (s) => s.burned_pct,
  ratio: (s) => s.alpha_ratio,
  tao_locked: (s) => s.tao_locked,
  dereg_excess: (s) => s.tao_dereg_excess,
  liq_price: (s) => s.liq_price,
  liq_ratio: (s) => s.liq_pct,
  root_prop: (s) => s.root_prop,
  apy: (s) => s.yield_year,
  price_drop: (s) => s.drop_4w,
  net_yield: (s) => s.net_yield_4w,
  miner_burn: (s) => s.miner_burn,
  est_yield: (s) => s.est_yield_4w,
};

export const DEFAULT_SORT = { route: 'est_yield', dir: 'd' };

/** Wrap already-padded `text` in a tooltip element when `title` is given. */
const tip = (text, title) => (title ? `<u title="${esc(title)}">${esc(text)}</u>` : esc(text));

const DAY = 7200;

function deregTitle(s) {
  const dereg = s.dereg;
  if (!dereg?.unfavorable) return '';
  const left = dereg.immunity_left_blocks;
  const immunity = isNum(left) && left > 0 ? `${(left / DAY).toFixed(1)} days of immunity left` : 'not immune';
  return `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${immunity})`;
}

function burnedTitle(s) {
  if (![s.alpha_out, s.alpha_held, s.alpha_burned].every(isNum)) return '';
  const r = (v) => Math.round(v);
  return `${r(s.alpha_out)} α out - ${r(s.alpha_held)} α held = ${r(s.alpha_burned)} α burned`;
}

function equilibriumTitle(s) {
  const eq = s.eq_trade;
  if (!eq || !isNum(eq.alpha) || !isNum(eq.tao) || !isNum(eq.price)) return '';
  const verb = eq.alpha >= 0 ? 'selling' : 'buying';
  return `${verb} ${(Math.abs(eq.alpha) / 1000).toFixed(1)} kα for ${Math.abs(eq.tao).toFixed(1)} τ `
    + `would lead to equilibrium between price and liquidation price at ${(eq.price * 1000).toFixed(2)} mτ/α`;
}

/**
 * Columns in display order. `labels` are the header links (text, route, title);
 * `needs` lists fields of which at least one must exist for the column to show;
 * `cell(s)` returns HTML whose visible text is exactly `width` characters.
 */
export const COLUMNS = [
  {
    id: 'sn', width: 3, needs: ['netuid'],
    labels: [{ text: 'SN', route: 'sn', title: 'subnet number' }],
    cell: (s) => `<a href="#sn${s.netuid}" class="sn"${s.name ? ` title="${esc(s.name)}"` : ''}>${String(s.netuid).padStart(3)}</a>`,
  },
  {
    id: 'mark', width: 2, needs: [], gap: '',
    labels: [],
    cell: (s) => (s.dereg?.unfavorable ? `<u title="${esc(deregTitle(s))}">💀</u>` : '  '),
  },
  {
    id: 'price', width: 11, needs: ['price'],
    labels: [{ text: 'tr.price', route: 'price', title: 'current price: alpha_sqrt' }],
    cell: (s, ctx) => `<a href="${esc(ctx.chartUrl(s.netuid))}" target="_blank" rel="noopener" title="mcap: ${esc(compactTao(s.mcap))}">${esc(mtao(s.price, 3, 6))}</a>`,
  },
  {
    id: 'mprice', width: 11, needs: ['moving_price'],
    labels: [{ text: 'm.price', route: 'mprice', title: 'moving average price used for dereg order' }],
    cell: (s) => esc(mtao(s.moving_price, 3, 6)),
  },
  {
    id: 'dereg', width: 5, needs: ['dereg_rank'],
    labels: [{ text: 'dereg', route: 'dereg', title: 'position in the deregistration queue: #1 is pruned when the next subnet registers' }],
    cell: (s) => (isNum(s.dereg_rank) && s.dereg_rank <= 9
      ? tip(`#${s.dereg_rank}`.padStart(5), 'lowest moving prices among subnets that are not immune go first')
      : '     '),
  },
  {
    id: 'low', width: 16, needs: ['low_price'],
    labels: [
      { text: 'low price', route: 'low_price', title: 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α' },
      { text: 'low%', route: 'low_ratio', title: 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held' },
    ],
    cell: (s) => esc(`${fixed(s.low_price * 1000, 1, 5)} mτ/α=${pct(s.low_pct, 1, 5)}`),
  },
  {
    id: 'eqpr', width: 8, needs: ['eq_price'],
    labels: [{ text: 'eqpr', route: 'eqprice', title: 'price at equilibrium' }],
    cell: (s) => esc(fixed(s.eq_price * 1000, 4, 8)),
  },
  {
    id: 'tao_in', width: 9, needs: ['tao_in'],
    labels: [{ text: 'τ in', route: 'tao_in', title: 'τ in the LP' }],
    cell: (s) => esc(fixed(s.tao_in, 1, 9)),
  },
  {
    id: 'alpha_in', width: 7, needs: ['alpha_in'],
    labels: [{ text: 'kαin', route: 'alpha_in', title: 'α in the LP, per 1000' }],
    cell: (s) => esc(kilo(s.alpha_in, 1, 7)),
  },
  {
    id: 'held', width: 13, needs: ['alpha_held'],
    labels: [{ text: 'kαheld/prot', route: 'alpha_held', title: 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha' }],
    cell: (s) => {
      const prot = isNum(s.alpha_protocol) && s.alpha_protocol > 0 ? `/${kilo(s.alpha_protocol, 1)}` : '';
      return esc(`${kilo(s.alpha_held, 1, 7)}${prot.padEnd(6)}`);
    },
  },
  {
    id: 'burned', width: 12, needs: ['alpha_burned'],
    labels: [
      { text: 'kαbrnd', route: 'alpha_burned', title: 'the amount of α burned (SubnetAlphaOut minus sum(holdings))' },
      { text: 'burn%', route: 'bratio', title: 'the amount of α burned as percentage of α out' },
    ],
    cell: (s) => tip(`${kilo(s.alpha_burned, 1, 6)}=${pct(s.burned_pct, 1, 5)}`, burnedTitle(s)),
  },
  {
    id: 'ratio', width: 9, needs: ['alpha_ratio'],
    labels: [{ text: 'αin:αheld', route: 'ratio', title: 'the ratio between α in and α held' }],
    cell: (s) => esc(ratio(s.alpha_in, s.alpha_held).padStart(9)),
  },
  {
    id: 'locked', width: 9, needs: ['tao_locked'],
    labels: [{ text: 'τlocked', route: 'tao_locked', title: 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α' }],
    cell: (s) => esc(fixed(s.tao_locked, 1, 9)),
  },
  {
    id: 'tde', width: 6, needs: ['tao_dereg_excess'],
    labels: [{ text: 'τde', route: 'dereg_excess', title: 'dereg excess in τ' }],
    cell: (s) => esc(fixed(s.tao_dereg_excess, 1, 6)),
  },
  {
    id: 'liq', width: 18, needs: ['liq_price'],
    labels: [
      { text: 'liq price', route: 'liq_price', title: 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved' },
      { text: '  ratio', route: 'liq_ratio', title: 'liquidation price : current price' },
    ],
    cell: (s) => tip(`${fixed(s.liq_price * 1000, 2, 6)} mτ/α=${pct(s.liq_pct, 1, 6)}`, equilibriumTitle(s)),
  },
  {
    id: 'prop', width: 5, needs: ['root_prop'],
    labels: [{ text: 'prop', route: 'root_prop', title: 'root proportion for this subnet' }],
    cell: (s) => esc(fixed(s.root_prop, 3, 5)),
  },
  {
    id: 'apy', width: 25, needs: ['yield_day', 'yield_year'],
    labels: [{ text: 'DPY   WPY    FPY     APY', route: 'apy', title: 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!' }],
    cell: (s) => [
      tip(pct(s.yield_day, 1, 4), 'DPY; daily percentage yield of α'),
      tip(pct(s.yield_week, 1, 5), 'WPY; weekly percentage yield of α'),
      tip(pct(s.yield_4w, 1, 6), 'FPY; 4-weekly percentage yield of α'),
      tip(pct(s.yield_year, 1, 7), 'APY; annual percentage yield of α'),
    ].join(' '),
  },
  {
    id: 'drop', width: 20, needs: ['drop_day', 'drop_4w'],
    labels: [{ text: 'd/w/4w pricedrop', route: 'price_drop', title: 'simulated price drop in 1, 7 and 28 days (negative: the price rises)' }],
    cell: (s) => esc([pct(s.drop_day, 1, 6), pct(s.drop_week, 1, 6), pct(s.drop_4w, 1, 6)].join(' ')),
  },
  {
    id: 'net', width: 7, needs: ['net_yield_4w'],
    labels: [{ text: '4w yld', route: 'net_yield', title: 'combined result of 4 week yield and price drop, excludes other sell pressure' }],
    cell: (s) => esc(pct(s.net_yield_4w, 1, 7)),
  },
  {
    id: 'mburn', width: 6, needs: ['miner_burn'],
    labels: [{ text: 'burn%', route: 'miner_burn', title: 'miner burn %' }],
    cell: (s) => esc(pct(s.miner_burn, 1, 6)),
  },
  {
    id: 'est', width: 7, needs: ['est_yield_4w'],
    labels: [{ text: '4w est', route: 'est_yield', title: 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)' }],
    cell: (s) => esc(pct(s.est_yield_4w, 1, 7)),
  },
];

/** Columns for which the data has at least one of the needed fields. */
export function visibleColumns(subnets, hasField) {
  return COLUMNS.filter((c) => c.needs.length === 0 || c.needs.some((f) => hasField(subnets, f)));
}

/** Sort subnets by a route; missing values always go last. */
export function sortSubnets(subnets, { route, dir }) {
  const value = ROUTES[route] ?? ROUTES[DEFAULT_SORT.route];
  const sign = dir === 'u' ? 1 : -1;
  return [...subnets].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    const ma = !isNum(va);
    const mb = !isNum(vb);
    if (ma || mb) return ma === mb ? a.netuid - b.netuid : ma ? 1 : -1;
    return va === vb ? a.netuid - b.netuid : sign * (va - vb);
  });
}
