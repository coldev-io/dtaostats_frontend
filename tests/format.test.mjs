import test from 'node:test';
import assert from 'node:assert/strict';
import { auto, dateUtc, duration, esc, fixed, kilo, mtao, pct, ratio } from '../public/js/format.js';

test('fixed and pct handle missing values and negative zero', () => {
  assert.equal(fixed(1.25, 1), '1.3');
  assert.equal(fixed(null, 1), '');
  assert.equal(fixed(NaN, 1), '');
  assert.equal(fixed(-0.04, 1), '0.0');
  assert.equal(pct(-8.5224), '-8.5%');
  assert.equal(pct(undefined), '');
});

test('price and amount notation of the reference page', () => {
  assert.equal(mtao(0.013990394136417873), '13.990 mτ/α');
  assert.equal(mtao(0.0018364278622931447, 1), '1.8 mτ/α');
  assert.equal(kilo(1548665.728362712), '1548.7');
  assert.equal(ratio(0.5006397792313597), '1.00:2.00');
  assert.equal(ratio(3.92), '3.92:1.00');
  assert.equal(ratio(0), '');
});

test('auto picks a readable precision for unknown fields', () => {
  assert.equal(auto(3000), '3000');
  assert.equal(auto(14.41880883310245), '14.419');
  assert.equal(auto(-688.6935496879298), '-688.7');
  assert.equal(auto(0.0590977), '0.05910');
  assert.equal(auto(true), 'yes');
  assert.equal(auto(null), '');
  assert.equal(auto('x'.repeat(50)).length, 40);
});

test('dateUtc mimics `date --utc`', () => {
  assert.equal(dateUtc(1796165937.23), 'Tue Dec  1 10:58:57 PM UTC 2026');
  assert.equal(dateUtc(0), 'Thu Jan  1 12:00:00 AM UTC 1970');
  assert.equal(dateUtc(undefined), '');
});

test('duration', () => {
  assert.equal(duration(42.4), '42s');
  assert.equal(duration(185), '3m 05s');
  assert.equal(duration(7800), '2h 10m');
  assert.equal(duration(-5), '0s');
});

test('esc neutralises markup', () => {
  assert.equal(esc('<img src=x onerror="a">&\''), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
});
