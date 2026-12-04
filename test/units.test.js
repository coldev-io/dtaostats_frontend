import test from 'node:test';
import assert from 'node:assert/strict';
import { fixed, merge, view, render, date } from '../www/dtaostats.js';
import { read } from './capture.js';

test('fixed() prints what Python "%.Nf" prints', () => {
  const cases = [[2.5, 0, '2'], [3.5, 0, '4'], [0.125, 2, '0.12'], [0.375, 2, '0.38'], [0.35, 1, '0.3'],
    [-0.04, 1, '-0.0'], [-0, 1, '-0.0'], [3084337.8163579972, 0, '3084338'], [NaN, 1, 'nan']];
  for (const [x, p, want] of cases) assert.equal(fixed(x, p), want, `${x}`);
});

test('page names', () => {
  assert.deepEqual(view('/priced.html'), { key: 'price', d: true });
  assert.deepEqual(view('/tao_inu.html'), { key: 'tao_in', d: false });
  assert.deepEqual(view('/'), { key: 'est_yield', d: false });
  assert.deepEqual(view('/x.html'), { key: 'est_yield', d: false });
});

test('date --utc', () => {
  assert.equal(date(1796419552), 'Fri Dec  4 09:25:52 PM UTC 2026');
  assert.equal(date(1796342400), 'Fri Dec  4 12:00:00 AM UTC 2026');
  assert.equal(date(undefined), '-');
});

test('merge: JSON wins, CSV fills in, file order kept, burnpct as a share of the miners\' 41%', () => {
  const m = merge({ block: 7, sn2: { price: 1, burnpct: 0.205 }, sn1: { price: 3 } }, 'sn,price,eq_price\r\n1,9,4\n3,5,"6"\n');
  assert.deepEqual(m.subnets.map((r) => r.sn), [2, 1, 3]);
  assert.equal(m.subnets[0].miner_burn, 50);
  assert.deepEqual(m.subnets[1], { sn: 1, price: 3, eq_price: 4 });
  assert.equal(m.subnets[2].eq_price, 6);
  assert.equal(m.block, 7);
});

test('either file alone draws all 132 lines; what it lacks prints "-"', () => {
  const json = render(merge(JSON.parse(read('b9651298', 'dtaostats.json')), null), view('/'));
  const csv = render(merge(null, read('b9651298', 'dtaostats.csv')), view('/'));
  assert.equal(json.rows.length, 132);
  assert.equal(csv.rows.length, 132);
  assert.match(json.html, /annual percentage yield of α">     -%/);
  assert.match(csv.html, /block #-: τ in pools: 1881808\.0 total/);
});

test('stable sorting with ties, as Python sorted(reverse=...)', () => {
  const snap = merge({ sn3: { tao_dereg_excess: 0 }, sn1: { tao_dereg_excess: 5 }, sn2: { tao_dereg_excess: 0 } }, null);
  assert.deepEqual(render(snap, view('dereg_excessd.html')).rows.map((r) => r.sn), [3, 2, 1]);
  assert.deepEqual(render(snap, view('dereg_excessu.html')).rows.map((r) => r.sn), [1, 3, 2]);
});
