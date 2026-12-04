import test from 'node:test';
import assert from 'node:assert/strict';
import { detail } from '../www/js/detail.js';
import { prepare } from '../www/js/render.js';
import { load } from './helpers/live.js';

const snap = prepare(load('b9651298').snap);

test('show: registration, marker, every field at full precision, the equilibrium trade', () => {
  const out = detail(snap, 132);
  assert.match(out[0], /^sn132: registered at block 9633939, 2\.4 days ago, immune for 57\.6 more days$/);
  assert.match(out[1], /💀 UNFAVORABLE DEREG LOGIC/);
  const price = out.find((l) => l.startsWith('  price '));
  assert.match(price, /0\.0111\d{10,} τ\/α current price/);
  assert.ok(out.some((l) => /^ {2}moving_price +- τ\/α/.test(l)));
  assert.ok(out.some((l) => /^ {2}equilibrium: (buy|sell) /.test(l)));
  assert.equal(out.at(-1), '  https://taostats.io/subnets/132/chart');
});

test('show: an unknown subnet', () => {
  assert.deepEqual(detail(snap, 999), ['show: sn999: no such subnet']);
});
