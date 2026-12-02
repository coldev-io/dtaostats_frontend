import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fixed, milli, pct, kilo, ratio, dateUtc, age, MISSING,
} from '../web/js/format.js';

test('fixed-width numbers pad like printf', () => {
  assert.equal(fixed(21668.61, 9, 1), '  21668.6');
  assert.equal(milli(0.013992, 6, 3), '13.992');
  assert.equal(milli(0.002659, 6, 3), ' 2.659');
  assert.equal(pct(13.08, 5), '13.1%');
  assert.equal(pct(1.3, 5), ' 1.3%');
  assert.equal(kilo(1548712.3, 7), ' 1548.7');
});

test('missing values keep the column width', () => {
  assert.equal(fixed(null, 6, 1), `     ${MISSING}`);
  assert.equal(pct(undefined, 6), `     ${MISSING}`);
  assert.equal(milli(NaN, 6, 3).length, 6);
});

test('alpha ratio is printed against 1.00 on the smaller side', () => {
  assert.equal(ratio(1548.7, 3093.8), '1.00:2.00');
  assert.equal(ratio(4170.8, 1084.4), '3.85:1.00');
  assert.equal(ratio(0, 5).trim(), MISSING);
});

test('date --utc format', () => {
  assert.equal(dateUtc(new Date('2026-12-02T00:37:41Z')), 'Wed Dec  2 12:37:41 AM UTC 2026');
  assert.equal(dateUtc(new Date('2026-12-12T15:04:05Z')), 'Sat Dec 12 03:04:05 PM UTC 2026');
});

test('age is human readable', () => {
  assert.equal(age(30), '30 s');
  assert.equal(age(600), '10 min');
  assert.equal(age(7200), '2.0 h');
});
