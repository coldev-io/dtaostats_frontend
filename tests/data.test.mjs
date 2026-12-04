// Derived values, on records taken from dtaostats.io captures.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { combine, derive } from '../public/js/data.js';

const CONTEXT = { block: 9635272, immunityPeriod: 432000 };

/** One subnet, from the JSON record and/or the CSV row, with its derived values. */
function row(json, csv) {
  const { rows } = combine(json && { block: CONTEXT.block, sn16: json }, csv && [{ sn: 16, ...csv }]);
  return derive(rows[0], CONTEXT);
}

// Subnet 16 at block 9635272, where dtaostats.io prints "0.2 mτ/α=19.0%".
const JSON_16 = {
  price: 0.0009549187767070536,
  trading_price: 0.0009549194916153102,
  low_price: 0.000180957176099004,
  burnpct: 0.10352132448310063,
};
const CSV_16 = {
  price: 0.0009549187767070536,
  low_price: 0.000180957176099004,
  'low_price/price%': 18.95,
  w2: 0.49999981283539335,
};

test('percentages come from the full-precision parts, not the CSV column rounded to 4 decimals', () => {
  assert.equal(row(JSON_16, CSV_16).low_ratio.toFixed(1), '19.0');
  assert.equal(row(null, CSV_16).low_ratio.toFixed(1), '19.0');
  assert.equal(row(JSON_16, null).low_ratio.toFixed(1), '19.0');
});

test('a ratio the data only has ready-made is kept', () => {
  assert.equal(row(null, { 'liq_price/price%': 43.5 }).liq_ratio, 43.5);
});

test('the CSV alone gives the trading price, from the spot price and the pool weight', () => {
  const csvOnly = row(null, CSV_16);
  assert.ok(Math.abs(csvOnly.price - JSON_16.trading_price) < 1e-12 * JSON_16.trading_price);
  assert.equal(row(JSON_16, CSV_16).price, JSON_16.trading_price);
});

test('the JSON alone gives the miner burn, from burnpct', () => {
  assert.equal(row(JSON_16, null).miner_burn.toFixed(4), '25.2491');
  assert.equal(row(JSON_16, { miner_burn: 30 }).miner_burn, 30);
});
