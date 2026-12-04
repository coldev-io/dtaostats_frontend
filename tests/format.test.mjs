import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseCSV, parseValue } from '../public/js/data.js';
import { age, fixed, kilo, mtao, pct, ratio, utcDate } from '../public/js/format.js';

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
});

test('values are right-aligned in the width dtaostats.io gives them', () => {
  assert.equal(fixed(7852.94, 1, 9), '   7852.9');
  assert.equal(fixed(183774.61, 1, 8), '183774.6');
  assert.equal(mtao(0.0018362, 1, 5), '  1.8 mτ/α');
  assert.equal(kilo(8012.3, 4), ' 8.0');
  assert.equal(pct(2.6, 5), '  2.6%');
  assert.equal(pct(-11.3, 5), '-11.3%');
});

test('a missing value leaves blanks of the same width', () => {
  assert.equal(fixed(undefined, 1, 9), ' '.repeat(9));
  assert.equal(mtao(null, 3, 6), ' '.repeat(11));
  assert.equal(kilo(NaN, 7), ' '.repeat(7));
  assert.equal(pct(undefined, 5), ' '.repeat(6));
  assert.equal(ratio(0, 5), ' '.repeat(9));
});

test('numbers round as Python rounds them: exact ties to the even digit, -0 keeps its sign', () => {
  // the CSV's 4-decimal 0.2500 is exactly 1/4; Python prints dtaostats.io and says 0.2
  assert.equal(fixed(0.25, 1), '0.2');
  assert.equal(fixed(0.75, 1), '0.8');
  assert.equal(fixed(-0.25, 1), '-0.2');
  assert.equal(fixed(0.125, 2), '0.12');
  assert.equal(fixed(2.5, 0), '2');
  // not ties in binary: 0.45 is a little above, 0.35 a little below
  assert.equal(fixed(0.45, 1), '0.5');
  assert.equal(fixed(0.35, 1), '0.3');
  assert.equal(fixed(-0, 1), '-0.0');
  assert.equal(fixed(-0.04, 1), '-0.0');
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

test('CSV parser keeps line breaks inside quotes, bare CR line ends and a last line without one', () => {
  assert.deepEqual(parseCSV('sn,name\n1,"two\nlines"\r2,x'), [{ sn: 1, name: 'two\nlines' }, { sn: 2, name: 'x' }]);
  assert.deepEqual(parseCSV(' sn , name \n3'), [{ sn: 3, name: null }]);
  assert.deepEqual(parseCSV(''), []);
  assert.deepEqual(parseCSV('\n\n'), []);
});
