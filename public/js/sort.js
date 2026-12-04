// Sorting. The keys deliberately match the names of the original's pre-sorted
// pages: /priced.html is sorted by "price", /est_yieldd.html by "est_yield", ...
// (see the nginx redirect).

import { isNum } from './format.js';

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
