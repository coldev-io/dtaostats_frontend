import test from 'node:test';
import assert from 'node:assert/strict';
import { fixed, f, s, d0 } from '../www/js/fmt.js';

test('fixed() prints what Python "%.Nf" prints', () => {
  // [value, precision, Python output]
  const cases = [
    [2.5, 0, '2'], [3.5, 0, '4'], [0.125, 2, '0.12'], [0.375, 2, '0.38'], [1.25, 1, '1.2'],
    [0.05, 1, '0.1'], [0.15, 1, '0.1'], [0.35, 1, '0.3'], [13.6034, 1, '13.6'],
    [-0.04, 1, '-0.0'], [-0, 1, '-0.0'], [0, 1, '0.0'], [-12.849, 1, '-12.8'],
    [4172733.26243522, 0, '4172733'], [3084337.8163579972, 0, '3084338'], [1e-9, 3, '0.000'],
  ];
  for (const [x, p, want] of cases) assert.equal(fixed(x, p), want, `${x} %.${p}f`);
});

test('f() and s() pad to the width like "%W.Pf" and "%Ws"', () => {
  assert.equal(f(1.8, 6, 1), '   1.8');
  assert.equal(f(-12.8, 5, 1), '-12.8');
  assert.equal(f(188110.3, 8, 1), '188110.3');
  assert.equal(f(1234567.8, 8, 1), '1234567.8'); // too wide: pushes, never cuts
  assert.equal(s(7, 3), '  7');
  assert.equal(s('now', 3), 'now');
  assert.equal(d0(1088395.446), '1088395');
});

test('fixed() names what is not a number', () => {
  assert.equal(fixed(NaN, 1), 'nan');
  assert.equal(fixed(Infinity, 1), 'inf');
  assert.equal(fixed(-Infinity, 1), '-inf');
});
