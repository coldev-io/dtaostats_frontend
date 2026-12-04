import test from 'node:test';
import assert from 'node:assert/strict';
import { fromJson, fromCsv, merge } from '../www/js/data.js';
import { prepare, body, rows } from '../www/js/render.js';
import { viewFromPath } from '../www/js/columns.js';
import { read, load } from './helpers/live.js';

const CAP = 'b9651298';

test('the JSON gives block, time and 132 subnets in file order', () => {
  const j = fromJson(read(CAP, 'dtaostats.json'));
  assert.equal(j.block, 9651298);
  assert.equal(j.subnets.length, 132);
  assert.deepEqual(j.subnets.slice(0, 3).map((r) => r.sn), [86, 16, 49]);
  const sn93 = j.subnets.find((r) => r.sn === 93);
  assert.equal(sn93.est_yield, JSON.parse(read(CAP, 'dtaostats.json')).sn93.yield_4wpct);
  // burnpct 0.41 is the miners' whole 41%: 100% on the page
  assert.ok(Math.abs(sn93.miner_burn - 100) < 1e-9);
});

test('the CSV gives every column but block and time', () => {
  const c = fromCsv(read(CAP, 'dtaostats.csv'));
  assert.equal(c.subnets.length, 132);
  const r = c.subnets.find((x) => x.sn === 93);
  for (const k of ['registered_at', 'eq_price', 'alpha_protocol', 'dpy', 'apy', 'drop_28d', 'net_yield', 'miner_burn', 'est_yield']) {
    assert.ok(Number.isFinite(r[k]), k);
  }
});

test('merge: the JSON wins where both have a value, the CSV fills the rest', () => {
  const j = fromJson({ block: 5, time: 1, sn1: { price: 2, tao_in: 3 } });
  const c = fromCsv('sn,price,tao_in,eq_price\n1,9,9,4\n2,1,1,1\n');
  const m = merge(j, c);
  assert.deepEqual(m.subnets.map((r) => r.sn), [1, 2]);
  assert.deepEqual(m.subnets[0], { sn: 1, price: 2, tao_in: 3, eq_price: 4 });
  assert.equal(m.block, 5);
});

test('CSV parsing copes with CRLF, quotes, blank lines and unknown columns', () => {
  const c = fromCsv('sn,"price",extra,dereg\r\n7,"0.5",x,now\r\n\r\n');
  assert.deepEqual(c.subnets, [{ sn: 7, price: 0.5, dereg: 'now' }]);
});

test('JSON alone: every line is drawn, CSV-only columns print "-"', () => {
  const snap = prepare(merge(fromJson(read(CAP, 'dtaostats.json')), null));
  const out = rows(snap, viewFromPath('/')).lines;
  assert.equal(out.length, 132);
  const line = out.find((r) => r.sn === 93).html;
  assert.match(line, /6\.1890/); // eqpr worked out from the pool
  assert.match(line, />  -%<\/u>/); // DPY unknown
  assert.match(line, /mcap: 62\.8kτ/);
  // without registration blocks there are no markers
  assert.ok(!out.some((r) => /💀|>\+</.test(r.html)));
});

test('CSV alone: every line is drawn, in CSV order of ties, with no block', () => {
  const snap = prepare(merge(null, fromCsv(read(CAP, 'dtaostats.csv'))));
  const html = body(snap, viewFromPath('/'));
  assert.equal(rows(snap, viewFromPath('/')).lines.length, 132);
  assert.match(html, /block #-: τ in pools: 1881808\.0 total/);
});

test('either file alone gives the same numbers as both for the columns it has', () => {
  const { snap } = load(CAP);
  const both = rows(prepare(snap), viewFromPath('snd.html')).lines;
  const csvOnly = rows(prepare(merge(null, fromCsv(read(CAP, 'dtaostats.csv')))), viewFromPath('snd.html')).lines;
  // without a block the markers go, the rest is the same
  const strip = (h) => h.replace(/<u title="[^"]*(immun|old)[^"]*">(💀|\+)<\/u>(&nbsp;)?/, '&nbsp;&nbsp;');
  assert.deepEqual(csvOnly.map((r) => r.html), both.map((r) => strip(r.html)));
});

test('the JSON may also list subnets under "subnets", and use the CSV column names', () => {
  const a = fromJson({ block: 1, subnets: [{ netuid: 7, price: 2, 'yield_per_day%': 0.5, dereg: 'now' }] });
  assert.deepEqual(a.subnets, [{ sn: 7, price: 2, dpy: 0.5, dereg: 'now' }]);
  const b = fromJson({ subnets: { 9: { price: 1 }, sn10: { price: 3 } }, emission: 0.5, locked_increase: '0.124' });
  assert.deepEqual(b.subnets.map((r) => r.sn), [9, 10]);
  assert.deepEqual(b.summary, { emission: 0.5, locked_increase: 0.124 });
});
