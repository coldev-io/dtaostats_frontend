import { test } from 'node:test';
import assert from 'node:assert/strict';

import { grepFilter } from '../public/js/filter.js';

const ROWS = [
  { sn: 7, line: '  7  5.271 mτ/α' },
  { sn: 40, line: ' 40💀1.388 mτ/α  1.390 mτ/α now ' },
  { sn: 72, name: 'coldev', line: ' 72  1.551 mτ/α' },
  { sn: 172, line: '172+ 0.072 mτ/α' },
];
const grep = (query) => ROWS.filter(grepFilter(query, (r) => r.line)).map((r) => r.sn);

test('an empty query keeps every subnet', () => {
  assert.deepEqual(grep(''), [7, 40, 72, 172]);
  assert.deepEqual(grep('  '), [7, 40, 72, 172]);
});

test('a number is a subnet, not any line with those digits', () => {
  assert.deepEqual(grep('72'), [72]);
  assert.deepEqual(grep('7'), [7]);
});

test('ranges and several terms, separated by blanks, commas or |', () => {
  assert.deepEqual(grep('1-40'), [7, 40]);
  assert.deepEqual(grep('7,172'), [7, 172]);
  assert.deepEqual(grep('72|100-200'), [72, 172]);
});

test('other text is looked for in the name and in the line as printed, ignoring case', () => {
  assert.deepEqual(grep('ColDev'), [72]);
  assert.deepEqual(grep('NOW'), [40]);
  assert.deepEqual(grep('💀'), [40]);
  assert.deepEqual(grep('1.5'), [72]);
  assert.deepEqual(grep('nothing'), []);
});
