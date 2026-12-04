// Number formatting must equal Python's '%W.Pf' (values checked with CPython 3.12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fix, fixUnit } from '../www/js/format.js';

test('rounds like Python: exact ties half-to-even, everything else by the exact binary value', () => {
  const cases = [
    [0.65, 1, '0.7'],          // double is above the tie (found by test/live.mjs on block 9,645,769)
    [0.125, 2, '0.12'], [0.375, 2, '0.38'], [-0.125, 2, '-0.12'],
    [2.5, 0, '2'], [3.5, 0, '4'], [1.005, 2, '1.00'], [2.675, 2, '2.67'],
    [-0.04, 1, '-0.0'], [1088381.1872793585, 0, '1088381'], [0.0928, 1, '0.1'], [100, 1, '100.0'],
  ];
  for (const [x, p, want] of cases) assert.equal(fix(x, 0, p), want, `${x} %.${p}f`);
});

test('width pads on the left; missing values print "-" in the same width', () => {
  assert.equal(fix(6.1997, 9, 4), '   6.1997');
  assert.equal(fix(null, 9, 4), '        -');
  assert.equal(fix(NaN, 3, 1), '  -');
  assert.equal(fixUnit(13.655, 6, 3, ' mτ/α'), '13.655 mτ/α');
  assert.equal(fixUnit(undefined, 6, 3, ' mτ/α'), '     -     ');
});
