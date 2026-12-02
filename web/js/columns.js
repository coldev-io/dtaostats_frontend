// Column registry: one entry per sortable column of the table.
//
//   id     - sort id used in the URL (?sort=<id>). Ids match the sorted page
//            names of the original site (priced.html -> "price"), so old
//            links can be redirected (see nginx/templates/default.conf.template).
//   label  - header text, title - header tooltip (verbatim from the original
//            page where the column existed there).
//   value  - numeric sort key for a row (null/undefined sorts last).
//   cell   - row -> { text, title?, href?, cls? }.
//   join   - render flush against the previous cell (e.g. "=13.1%" after
//            "1.8 mτ/α"), reproducing the combined fields of the original.
//   dir    - first-click sort direction.

import {
  fixed, milli, pct, kilo, ratio, ktao, isNum, MISSING, pad,
} from './format.js';

const MTA = ' mτ/α';

function priceCell(r) {
  return {
    text: milli(r.price, 6, 3) + MTA,
    href: `https://taostats.io/subnets/${r.netuid}/chart`,
    title: `mcap: ${ktao(r.mcap)}`,
  };
}

function burnedTitle(r) {
  if (![r.alpha_out, r.alpha_held, r.alpha_burned].every(isNum)) return undefined;
  const n = (v) => Math.round(v);
  return `${n(r.alpha_out)} α out - ${n(r.alpha_held)} α held = ${n(r.alpha_burned)} α burned`;
}

// Below this trade size (in alpha) the original page reports price and
// liquidation price as equal instead of quoting a trade (sn129 at block
// 9630639: 0.94 kα -> "roughly equal"; sn70: 1.15 kα -> quoted).
const EQUILIBRIUM_MIN_ALPHA = 1000;

export function equilibriumTitle(r) {
  const e = r.equilibrium;
  if (!e) return undefined;
  if (e.alpha < EQUILIBRIUM_MIN_ALPHA) return 'price is (roughly) equal to liquidation price';
  const verb = e.action === 'sell' ? 'selling' : 'buying';
  return `${verb} ${(e.alpha / 1000).toFixed(1)} kα for ${e.tao.toFixed(1)} τ would lead to `
    + `equilibrium between price and liquidation price at ${(e.price * 1000).toFixed(2)} mτ/α`;
}

// Dereg marker shown between the subnet number and the price, as on the
// original page: a skull for subnets whose deregistration would hurt
// holders, "+" for subnets too young to be taken over.
export function deregMarker(r) {
  const d = r.dereg;
  if (!d || !d.status) return { text: '  ' };
  if (d.status === 'unfavorable') {
    const left = isNum(d.immune_days_left) && d.immune_days_left > 0
      ? `${d.immune_days_left.toFixed(1)} days of immunity left` : 'not immune';
    return { text: '💀', title: `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${left})` };
  }
  if (d.status === 'young') {
    const days = isNum(d.age_days) ? `${d.age_days.toFixed(1)} days old` : 'too young';
    return { text: '+ ', title: `${days}, not ready for takeover` };
  }
  return { text: '  ' };
}

const yieldTitles = {
  day: 'DPY; daily percentage yield of α',
  week: 'WPY; weekly percentage yield of α',
  four_weeks: 'FPY; 4-weekly percentage yield of α',
  year: 'APY; annual percentage yield of α',
};

export const COLUMNS = [
  {
    id: 'sn', label: 'SN', title: 'subnet number', dir: 'asc',
    value: (r) => r.netuid,
    cell: (r) => ({ text: pad(r.netuid, 3), href: `#sn${r.netuid}`, title: r.name || undefined }),
  },
  {
    id: 'marker', label: '', sortable: false, join: true,
    value: () => null,
    cell: deregMarker,
  },
  {
    id: 'price', label: 'tr.price', title: 'current price: alpha_sqrt', join: true,
    value: (r) => r.price,
    cell: priceCell,
  },
  {
    id: 'mprice', label: 'm.price', title: 'moving average price used for dereg order',
    value: (r) => r.moving_price,
    cell: (r) => ({ text: milli(r.moving_price, 6, 3) + MTA }),
  },
  {
    id: 'dereg', label: 'dereg', sortable: false,
    title: 'next subnet to be deregistered when a new subnet registers',
    value: () => null,
    cell: (r) => ({ text: r.dereg && r.dereg.next ? 'now' : '   ' }),
  },
  {
    id: 'low_price', label: 'low price',
    title: 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α',
    value: (r) => r.low_price,
    cell: (r) => ({ text: milli(r.low_price, 5, 1) + MTA }),
  },
  {
    id: 'low_ratio', label: 'low%', join: true,
    title: 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held',
    value: (r) => r.low_pct,
    cell: (r) => ({ text: `=${pct(r.low_pct, 5)}` }),
  },
  {
    id: 'eqprice', label: 'eqpr', title: 'price at equilibrium (mτ/α)',
    value: (r) => r.eq_price,
    cell: (r) => ({ text: milli(r.eq_price, 8, 4) }),
  },
  {
    id: 'tao_in', label: 'τ in', title: 'τ in the LP',
    value: (r) => r.tao_in,
    cell: (r) => ({ text: fixed(r.tao_in, 9, 1) }),
  },
  {
    id: 'alpha_in', label: 'kαin', title: 'α in the LP, per 1000',
    value: (r) => r.alpha_in,
    cell: (r) => ({ text: kilo(r.alpha_in, 7) }),
  },
  {
    id: 'alpha_held', label: 'kαheld',
    title: 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha',
    value: (r) => r.alpha_held,
    cell: (r) => ({ text: kilo(r.alpha_held, 7) }),
  },
  {
    id: 'alpha_protocol', label: '/prot', join: true,
    title: 'α owned by the protocol (bought with excess τ), per 1000; part of α held',
    value: (r) => r.alpha_protocol,
    // Blank when the protocol holds no alpha, as on the original page.
    cell: (r) => ({
      text: isNum(r.alpha_protocol) && r.alpha_protocol > 0
        ? `/${kilo(r.alpha_protocol, 4)}` : ' '.repeat(5),
    }),
  },
  {
    id: 'alpha_burned', label: 'kαbrnd',
    title: 'the amount of α burned (SubnetAlphaOut minus sum(holdings))',
    value: (r) => r.alpha_burned,
    cell: (r) => ({ text: kilo(r.alpha_burned, 6), title: burnedTitle(r) }),
  },
  {
    id: 'bratio', label: 'burn%', join: true, title: 'the amount of α burned as percentage of α out',
    value: (r) => r.burn_pct,
    cell: (r) => ({ text: `=${pct(r.burn_pct, 5)}`, title: burnedTitle(r) }),
  },
  {
    id: 'ratio', label: 'αin:αheld', title: 'the ratio between α in and α held',
    value: (r) => r.alpha_ratio,
    cell: (r) => ({ text: ratio(r.alpha_in, r.alpha_held) }),
  },
  {
    id: 'tao_locked', label: 'τlocked',
    title: 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α',
    value: (r) => r.tao_locked,
    cell: (r) => ({ text: fixed(r.tao_locked, 9, 1) }),
  },
  {
    id: 'dereg_excess', label: 'τde', title: 'dereg excess in τ',
    value: (r) => r.tao_dereg_excess,
    cell: (r) => ({ text: fixed(r.tao_dereg_excess, 6, 1) }),
  },
  {
    id: 'liq_price', label: 'liq price',
    title: 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved',
    value: (r) => r.liq_price,
    cell: (r) => ({ text: milli(r.liq_price, 6, 2) + MTA, title: equilibriumTitle(r) }),
  },
  {
    id: 'liq_ratio', label: 'ratio', join: true, title: 'liquidation price : current price',
    value: (r) => r.liq_pct,
    cell: (r) => ({ text: `=${pct(r.liq_pct, 6)}`, title: equilibriumTitle(r) }),
  },
  {
    id: 'root_prop', label: 'prop', title: 'root proportion for this subnet',
    value: (r) => r.root_prop,
    cell: (r) => ({ text: fixed(r.root_prop, 5, 3) }),
  },
  ...['day', 'week', 'four_weeks', 'year'].map((period, idx) => ({
    id: idx === 3 ? 'apy' : `apy_${period}`,
    label: ['DPY', 'WPY', 'FPY', 'APY'][idx],
    title: `${yieldTitles[period]}; ignores α depreciation due to root sell pressure!`,
    value: (r) => r.yield[period],
    cell: (r) => ({ text: pct(r.yield[period], [4, 5, 6, 7][idx]), title: yieldTitles[period] }),
  })),
  ...['day', 'week', 'four_weeks'].map((period, idx) => ({
    id: idx === 2 ? 'price_drop' : `price_drop_${period}`,
    label: ['d drop', 'w drop', '4w drop'][idx],
    title: `simulated price drop in ${['1 day', '7 days', '28 days'][idx]}; negative: the price rises`,
    value: (r) => r.price_drop[period],
    cell: (r) => ({ text: pct(r.price_drop[period], 6) }),
  })),
  {
    id: 'net_yield', label: '4w yld',
    title: 'combined result of 4 week yield and price drop, excludes other sell pressure',
    value: (r) => r.net_yield_4w,
    cell: (r) => ({ text: pct(r.net_yield_4w, 6) }),
  },
  {
    id: 'miner_burn', label: 'burn%', title: 'miner burn %',
    value: (r) => r.miner_burn,
    cell: (r) => ({ text: pct(r.miner_burn, 6) }),
  },
  {
    id: 'est_yield', label: '4w est',
    title: 'combined result of 4 week yield and price drop under sell pressure (assuming miners, and with schema 2 data root dividend claimants, sell all their earnings)',
    value: (r) => r.est_yield_4w,
    cell: (r) => ({ text: pct(r.est_yield_4w, 6) }),
  },
];

// Extra columns for data the original page never had (schema 2 only),
// shown with --wide.
const BLOCKS_PER_DAY = 7200;
export const WIDE_COLUMNS = [
  {
    id: 'tao_day', label: 'τ/day', wide: true,
    title: 'TAO emission to this subnet per day (injected plus chain buys), at the current share',
    value: (r) => (isNum(r.tao_emission) ? r.tao_emission * BLOCKS_PER_DAY : null),
    cell: (r) => ({ text: fixed(isNum(r.tao_emission) ? r.tao_emission * BLOCKS_PER_DAY : null, 7, 1) }),
  },
  {
    id: 'buy_day', label: 'buy/day', wide: true,
    title: 'part of the daily TAO emission that the chain uses to buy alpha (protocol-owned, never sold)',
    value: (r) => (isNum(r.chain_buy) ? r.chain_buy * BLOCKS_PER_DAY : null),
    cell: (r) => ({ text: fixed(isNum(r.chain_buy) ? r.chain_buy * BLOCKS_PER_DAY : null, 7, 1) }),
  },
  {
    id: 'gamma', label: 'γ%', wide: true,
    title: 'share of the alpha emission converted to gamma (sold to buy and burn other subnets\' alpha)',
    value: (r) => (isNum(r.gamma_share) ? r.gamma_share * 100 : null),
    cell: (r) => ({ text: pct(isNum(r.gamma_share) ? r.gamma_share * 100 : null, 6) }),
  },
];

// Columns to show: the original set, plus the wide set when asked for and
// when the data carries those fields.
export function visibleColumns(wide, rows = []) {
  if (!wide) return COLUMNS;
  const present = WIDE_COLUMNS.filter((c) => rows.some((r) => isNum(c.value(r))));
  return [...COLUMNS, ...present];
}

export const DEFAULT_SORT = { id: 'est_yield', dir: 'desc' };

export function columnById(id) {
  return [...COLUMNS, ...WIDE_COLUMNS].find((c) => c.id === id && c.sortable !== false);
}

// Stable sort; rows without a value go last whatever the direction.
export function sortRows(rows, sort) {
  const col = columnById(sort.id) || columnById(DEFAULT_SORT.id);
  const sign = sort.dir === 'asc' ? 1 : -1;
  return rows
    .map((row, idx) => ({ row, idx, v: col.value(row) }))
    .sort((a, b) => {
      const av = isNum(a.v); const bv = isNum(b.v);
      if (av && bv && a.v !== b.v) return (a.v - b.v) * sign;
      if (av !== bv) return av ? -1 : 1;
      return a.row.netuid - b.row.netuid || a.idx - b.idx;
    })
    .map((x) => x.row);
}

// Space/comma separated terms; a row matches when any term equals its netuid
// or occurs in its name. "pinned" matches pinned rows.
export function matchesFilter(row, filter, pins) {
  const terms = filter.toLowerCase().split(/[\s,|]+/).filter(Boolean);
  if (!terms.length) return true;
  return terms.some((term) => {
    if (term === 'pinned') return pins.has(row.netuid);
    const sn = term.replace(/^sn/, '');
    if (/^\d+$/.test(sn)) return Number(sn) === row.netuid;
    return Boolean(row.name) && row.name.toLowerCase().includes(term);
  });
}

export { MISSING };
