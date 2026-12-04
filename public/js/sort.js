// Sorting. Each key is named after one of dtaostats.io's pre-sorted pages
// (/priced.html -> "price", /est_yieldd.html -> "est_yield"; see the nginx
// redirect) and starts in that page's order. Despite the "d" in the names,
// most of those pages list the smallest value first and three the largest.

import { isNum } from './format.js';

const asc = (value) => ({ value, first: 'asc' });
const desc = (value) => ({ value, first: 'desc' });

/** Subnets still in network immunity cannot be deregistered; unknown counts as not immune. */
const outOfImmunity = (r) => !(r.immunity_left > 0);

/**
 * Sort key -> {value(row), first: the original page's direction, ties: optional
 * tie-break, only: optional filter for the rows that page lists, marks: optional
 * test for the rows that page highlights}.
 */
export const SORTS = {
  sn: asc((r) => r.sn),
  // /priced.html highlights the subnets with a better liquidation ratio than every cheaper one
  price: { ...asc((r) => r.price), marks: (r) => r.liq_record === true },
  // /mpriced.html is the deregistration queue: the subnets out of immunity, lowest moving
  // price first. Data without a moving price is ordered by the trading price it averages.
  mprice: { ...asc((r) => r.mprice ?? r.price), only: outOfImmunity },
  low_price: asc((r) => r.low_price),
  low_ratio: asc((r) => r.low_ratio),
  eqprice: asc((r) => r.eq_price),
  tao_in: desc((r) => r.tao_in),
  alpha_in: asc((r) => r.alpha_in),
  alpha_held: asc((r) => r.alpha_held), // the original's alpha_heldd.html is a dead link
  alpha_burned: asc((r) => r.alpha_burned),
  bratio: asc((r) => r.bratio),
  ratio: desc((r) => r.alpha_ratio),
  tao_locked: asc((r) => r.tao_locked),
  dereg_excess: asc((r) => r.dereg_excess),
  liq_price: asc((r) => r.liq_price),
  liq_ratio: desc((r) => r.liq_ratio),
  root_prop: asc((r) => r.root_prop),
  apy: asc((r) => r.apy),
  price_drop: asc((r) => r.drop_1w), // "d/w/4w pricedrop" is ordered by the 1-week drop
  net_yield: asc((r) => r.net_yield),
  miner_burn: { ...asc((r) => r.miner_burn), ties: (a, b) => a.sn - b.sn },
  est_yield: asc((r) => r.est_yield),
};

/** The original's index page: 4w est, best first. */
export const DEFAULT_SORT = { key: 'est_yield', dir: 'desc' };

/** The order a URL asks for: ?sort=<key>&dir=asc|desc; without dir, the original page's order. */
export function requestedSort(params) {
  const key = params.get('sort');
  if (!Object.hasOwn(SORTS, key)) return DEFAULT_SORT;
  const dir = params.get('dir');
  return { key, dir: dir === 'asc' || dir === 'desc' ? dir : SORTS[key].first };
}

/** The order a click on a header gives: the original page's order, or the reverse of the current one. */
export function nextSort(current, key) {
  if (current.key !== key) return { key, dir: SORTS[key].first };
  return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
}

/** Does the page of this sort key highlight the row? */
export const isMarked = (row, key) => Boolean(SORTS[key]?.marks?.(row));

/**
 * The rows a sort order lists, in that order, as a new array. As on the original's
 * pages, equal values stay in the order of the data (in dtaostats.io's files:
 * price, lowest first). A missing value goes last in either direction.
 */
export function sortRows(rows, { key, dir }) {
  const { value, ties, only } = SORTS[key] ?? SORTS[DEFAULT_SORT.key];
  const sign = dir === 'asc' ? 1 : -1;
  return (only ? rows.filter(only) : [...rows]).sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (!isNum(va) || !isNum(vb)) return isNum(vb) - isNum(va);
    return sign * (va - vb) || (ties ? ties(a, b) : 0);
  });
}
