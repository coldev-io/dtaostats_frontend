import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseCSV, parseValue } from '../public/js/data.js';
import { age, kilo, mtao, pct, ratio, utcDate } from '../public/js/format.js';

test('dates print like `date --utc`', () => {
  assert.equal(utcDate(Date.UTC(2026, 11, 2, 2, 56, 13) / 1000), 'Wed Dec  2 02:56:13 AM UTC 2026');
  assert.equal(utcDate(Date.UTC(2026, 11, 12, 14, 5, 9) / 1000), 'Sat Dec 12 02:05:09 PM UTC 2026');
  assert.equal(utcDate(Date.UTC(2026, 0, 1, 0, 0, 0) / 1000), 'Thu Jan  1 12:00:00 AM UTC 2026');
  assert.equal(utcDate(undefined), '');
});

test('number formats', () => {
  assert.equal(mtao(0.0140374529), '14.037 mτ/α');
  assert.equal(mtao(0.0018362, 1), '1.8 mτ/α');
  assert.equal(kilo(1546245.857), '1546.2');
  assert.equal(pct(-0.3074), '-0.3%');
  assert.equal(ratio(1546245, 3097084), '1.00:2.00');
  assert.equal(ratio(4170881, 1084844), '3.84:1.00');
  assert.equal(ratio(0, 5), '');
  assert.equal(mtao(null), '');
});

test('ages', () => {
  assert.equal(age(42), '42s');
  assert.equal(age(300), '5m');
  assert.equal(age(7200), '2h');
  assert.equal(age(3 * 86400), '3d');
});

test('CSV values become numbers, booleans or null', () => {
  assert.equal(parseValue('0.05'), 0.05);
  assert.equal(parseValue('-1.5e-3'), -0.0015);
  assert.equal(parseValue('True'), true);
  assert.equal(parseValue('False'), false);
  assert.equal(parseValue(''), null);
  assert.equal(parseValue('abc'), 'abc');
});

test('CSV parser handles quotes, CRLF and trailing newlines', () => {
  const rows = parseCSV('sn,name,price\r\n1,"apex, the ""one""",0.5\r\n2,,1e-3\r\n\r\n');
  assert.deepEqual(rows, [
    { sn: 1, name: 'apex, the "one"', price: 0.5 },
    { sn: 2, name: null, price: 0.001 },
  ]);
});
