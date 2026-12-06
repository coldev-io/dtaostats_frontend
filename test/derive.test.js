import test from 'node:test';
import assert from 'node:assert/strict';
import { marker, equilibrium, derive, totals, isImmune } from '../www/js/derive.js';
import { load } from './helpers/live.js';

const snap = { block: 9651270 };

test('💀 for subnets under the newer dereg rules, with their immunity left', () => {
  assert.deepEqual(marker({ registered_at: 9633939 }, snap), {
    sign: '💀',
    title: 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (57.6 days of immunity left)',
  });
  assert.equal(marker({ registered_at: 8409860 }, snap).title, 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (not immune)');
});

test('+ for older subnets in their first year, none after', () => {
  assert.deepEqual(marker({ registered_at: 8138182 }, snap), { sign: '+', title: '210.2 days old, not ready for takeover' });
  assert.equal(marker({ registered_at: 4920350 }, snap), null);
  assert.equal(marker({}, snap), null);
  assert.equal(marker({ registered_at: 1 }, {}), null);
});

test('immunity: the first 60 days', () => {
  assert.equal(isImmune({ registered_at: snap.block - 7200 * 59.9 }, snap), true);
  assert.equal(isImmune({ registered_at: snap.block - 7200 * 60 }, snap), false);
  assert.equal(isImmune({}, snap), false);
});

test('equilibrium: the trade that leaves as much α in the pool as is held (sn93 at block 9651270)', () => {
  const eq = equilibrium({ tao_in: 21296.694161925, alpha_in: 1581936.043027417, alpha_held: 3084337.8163579972 });
  assert.equal(eq.buying, false);
  assert.equal((eq.alpha / 1000).toFixed(1), '751.2');
  assert.equal(eq.tao.toFixed(1), '6856.9');
  assert.equal((eq.price * 1000).toFixed(4), '6.1890');
  assert.equal(eq.close, false);
  assert.equal(equilibrium({ tao_in: 1, alpha_in: 2 }), undefined);
});

test('derive: ratios from full-precision inputs; yields from the annual figure', () => {
  const d = derive({ price: 2, low_price: 1, liq_price: 3, alpha_burned: 1, alpha_out: 4, alpha_in: 1, alpha_held: 2, dpy: 0.35, wpy: 2.4502, fpy: 9.8009, apy: 127.8521 });
  assert.equal(d.low_ratio, 50);
  assert.equal(d.liq_ratio, 150);
  assert.equal(d.burn_ratio, 25);
  assert.equal(d.alpha_ratio, 0.5);
  assert.equal(d.mcap, 6);
  assert.ok(d.dpy > 0.35); // 0.350040..., prints 0.4 like the live page
  // a yield that does not fit the annual one is left alone
  assert.equal(derive({ dpy: 1, apy: 100 }).dpy, 1);
});

test('totals of block 9651298 match the line under the live table', () => {
  const s = load('b9651298').snap;
  const t = totals(s.subnets.map(derive), s);
  assert.equal(t.taoIn.toFixed(1), '1881808.0');
  assert.equal(t.locked.toFixed(1), '916566.1');
  assert.equal(t.lockedPct.toFixed(1), '48.7');
  assert.equal(t.rootSelling.toFixed(3), '0.132');
  assert.equal(t.burned.toFixed(3), '0.078');
  assert.equal(t.emission, undefined);
  // a backend's own figures win
  assert.equal(totals([], { summary: { root_selling: 1, emission: 0.5 } }).rootSelling, 1);
});
