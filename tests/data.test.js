import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseCsv, parseRows } from '../site/js/csv.js';
import { age, esc, fixed, kilo, mtao, pct, ratio, utcDate } from '../site/js/format.js';
import { buildModel, deregStatus, equilibriumTrade } from '../site/js/model.js';

test('csv: quotes, CRLF and value types', () => {
  assert.deepEqual(parseRows('a,b\r\n"x,""y""",2\n'), [['a', 'b'], ['x,"y"', '2']]);
  assert.deepEqual(parseCsv('sn,ok,name\n93,True,"Bit, cast"\n'), [{ sn: 93, ok: true, name: 'Bit, cast' }]);
});

test('format: fixed-width numbers like the original printf output', () => {
  assert.equal(fixed(21714.391, 1, 9), '  21714.4');
  assert.equal(fixed(-0.04, 1, 5), '  0.0');
  assert.equal(pct(-2.1446, 1, 6), ' -2.1%');
  assert.equal(mtao(0.0140456, 3, 6), '14.046 mτ/α');
  assert.equal(kilo(1545991.3, 1, 7), ' 1546.0');
  assert.equal(ratio(1545991, 3098920), '1.00:2.00');
  assert.equal(ratio(4171700, 1085000), '3.84:1.00');
  assert.equal(fixed(undefined, 1, 4), '   -');
});

test('format: dates like `date --utc`, ages, escaping', () => {
  assert.equal(utcDate(1796195805), 'Wed Dec  2 07:16:45 AM UTC 2026');
  assert.equal(age(7500), '2h 05m');
  assert.equal(esc('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
});

test('model: CSV fills JSON, JSON wins, legacy aliases only fill gaps', () => {
  const m = buildModel(
    { block: 5, time: 1, sn1: { price: 0.002, tao_in: 10, alpha_in: 1000, alpha_held: 2000, alpha_out: 3000, alpha_burned: 1000, low_price: 0.001, liq_price: 0.005, yield_4wpct: 4 } },
    [{ sn: 1, price: 0.0019, registered_at: 3, 'est_yield_per_4week%': 3.9 }],
  );
  const s = m.subnets[0];
  assert.equal(s.price, 0.002);
  assert.equal(s.est_yield_4w, 3.9);
  assert.equal(s.registered_at, 3);
  assert.equal(s.low_pct, 50);
  assert.equal(s.liq_pct, 250);
  assert.ok(Math.abs(s.burned_pct - 100 / 3) < 1e-12);
  assert.equal(s.mcap, 0.002 * 3000);
});

test('model: equilibrium trade matches the original tooltip (sn93)', () => {
  const eq = equilibriumTrade({ tao_in: 21714.391, alpha_in: 1545991.3, alpha_held: 3098920.0 });
  assert.equal((eq.alpha / 1000).toFixed(1), '776.5');
  assert.equal(eq.tao.toFixed(1), '7259.8');
  assert.equal((eq.price * 1000).toFixed(2), '6.22');
});

test('model: dereg rule from registration block', () => {
  assert.deepEqual(deregStatus(9392863, 9632634), { unfavorable: true, immunity_left_blocks: 192229 });
  assert.equal(deregStatus(5370681, 9632634).unfavorable, false);
});
