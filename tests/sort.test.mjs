// Sort orders, against the pre-sorted pages dtaostats.io served together with
// the fixture data (tests/fixtures/sorted_pages.json: page -> subnets in page order).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_SORT, SORTS, isMarked, nextSort, requestedSort, sortRows } from '../public/js/sort.js';
import { ORIGINAL_ROWS, fixture, load } from './original.mjs';

const PAGES = JSON.parse(fixture('sorted_pages.json'));
const { rows } = load();
const order = (sort) => sortRows(rows, sort).map((r) => r.sn);
const keyOf = (page) => page.replace(/d\.html$/, '');

test('the default order is the original index page', () => {
  assert.deepEqual(order(DEFAULT_SORT), ORIGINAL_ROWS.map((r) => r.sn));
});

for (const [page, expected] of Object.entries(PAGES).filter(([page]) => page !== 'mpriced.html')) {
  test(`the first click on a header gives the order of /${page}, ties included`, () => {
    const key = keyOf(page);
    assert.deepEqual(order(nextSort({ key: 'none' }, key)), expected);
  });
}

test('m.price lists the deregistration queue of /mpriced.html: out of immunity, lowest moving price first', () => {
  const { rows: withMoving, bySn } = load({ moving: true });
  const queue = sortRows(withMoving, nextSort({ key: 'none' }, 'mprice'));
  const page = PAGES['mpriced.html'];
  assert.equal(page.length, 112);
  assert.deepEqual(queue.map((r) => r.sn).sort(), [...page].sort());
  // the page is ordered by the full moving price; the data here has the 3 decimals it prints, so compare those
  assert.deepEqual(queue.map((r) => r.mprice), page.map((sn) => bySn.get(sn).mprice));
  assert.equal(queue[0].sn, page[0]);
  assert.deepEqual(withMoving.filter((r) => r.dereg_next), [queue[0]]);
});

test('without moving prices the queue is ordered by trading price and no subnet is marked "now"', () => {
  const queue = order({ key: 'mprice', dir: 'asc' });
  assert.deepEqual(queue, order({ key: 'price', dir: 'asc' }).filter((sn) => PAGES['mpriced.html'].includes(sn)));
  assert.ok(!rows.some((r) => r.dereg_next));
});

test('the price order highlights the rows /priced.html highlights: a liquidation ratio above every cheaper subnet\'s', () => {
  // class="highlight" on /priced.html at the fixture's block
  const highlighted = [86, 98, 72, 123, 20, 125, 33];
  assert.deepEqual(sortRows(rows, { key: 'price', dir: 'asc' }).filter((r) => isMarked(r, 'price')).map((r) => r.sn), highlighted);
  assert.ok(!rows.some((r) => isMarked(r, 'est_yield') || isMarked(r, 'no such key')));
});

test('every header sort has a pre-sorted page, except the original\'s dead link', () => {
  const pages = Object.keys(PAGES).map(keyOf).sort();
  assert.deepEqual(Object.keys(SORTS).filter((k) => k !== 'alpha_held').sort(), pages);
});

test('a second click reverses the order; the index page reversed is /est_yieldd.html', () => {
  assert.deepEqual(nextSort({ key: 'price', dir: 'asc' }, 'price'), { key: 'price', dir: 'desc' });
  assert.deepEqual(nextSort(DEFAULT_SORT, 'est_yield'), { key: 'est_yield', dir: 'asc' });
  assert.deepEqual(order({ key: 'tao_in', dir: 'asc' }), [...PAGES['tao_ind.html']].reverse());
});

test('a URL without dir gets the original page\'s order (the /priced.html redirect)', () => {
  const sort = (query) => requestedSort(new URLSearchParams(query));
  assert.deepEqual(sort('sort=price'), { key: 'price', dir: 'asc' });
  assert.deepEqual(sort('sort=tao_in'), { key: 'tao_in', dir: 'desc' });
  assert.deepEqual(sort('sort=price&dir=desc'), { key: 'price', dir: 'desc' });
  assert.deepEqual(sort('sort=toString'), DEFAULT_SORT);
  assert.deepEqual(sort(''), DEFAULT_SORT);
});

test('missing values go last in both directions and the input is left alone', () => {
  const sample = [{ sn: 1, price: 2 }, { sn: 2 }, { sn: 3, price: 10 }, { sn: 4, price: 1 }];
  assert.deepEqual(sortRows(sample, { key: 'price', dir: 'desc' }).map((r) => r.sn), [3, 1, 4, 2]);
  assert.deepEqual(sortRows(sample, { key: 'price', dir: 'asc' }).map((r) => r.sn), [4, 1, 3, 2]);
  assert.deepEqual(sample.map((r) => r.sn), [1, 2, 3, 4]);
});

test('equal values keep the order of the data; equal miner burns go by subnet number', () => {
  const sample = [{ sn: 9, dereg_excess: 0, miner_burn: 0 }, { sn: 3, dereg_excess: 0, miner_burn: 0 }];
  assert.deepEqual(sortRows(sample, { key: 'dereg_excess', dir: 'asc' }).map((r) => r.sn), [9, 3]);
  assert.deepEqual(sortRows(sample, { key: 'miner_burn', dir: 'asc' }).map((r) => r.sn), [3, 9]);
});
