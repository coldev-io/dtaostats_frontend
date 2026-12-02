// Golden tests: cell texts and tooltips must equal what dtaostats.io printed
// for the same snapshot (see the reference rows quoted in the comments).
import test from 'node:test';
import assert from 'node:assert/strict';
import { autoDecimals, buildColumns, changedCells, legacySort, prepareRows } from '../public/js/columns.js';
import { DEFAULTS } from '../public/js/config.js';
import { deregInfo, eqPrice } from '../public/js/derive.js';
import { pipeline } from './helpers.mjs';

// 93  13.990 mτ/α  1.8 mτ/α=13.1%  6.2286  21666.4  1548.7  3093.4/367.5  1088.3=26.0%  1.00:2.00
//     7849.8  0.0  7.00 mτ/α= 50.1%  0.150  0.1% 0.6% 2.6% 33.6%  -0.3% -2.2% -8.5%  11.3% 100.0%  11.3%
test('sn93 renders exactly like the reference page', () => {
  const p = pipeline();
  const t = p.row(93)._t;
  const expected = {
    price: '13.990 mτ/α', low_price: '1.8 mτ/α', low_ratio: '13.1%', eq_price: '6.2286', tao_in: '21666.4',
    alpha_in: '1548.7', alpha_held: '3093.4', alpha_protocol: '367.5', alpha_burned: '1088.3', burn_ratio: '26.0%',
    alpha_ratio: '1.00:2.00', tao_locked: '7849.8', tao_dereg_excess: '0.0', liq_price: '7.00 mτ/α', liq_ratio: '50.1%',
    root_prop: '0.150', dpy: '0.1%', wpy: '0.6%', fpy: '2.6%', apy: '33.6%', drop_1d: '-0.3%', drop_7d: '-2.2%',
    drop_28d: '-8.5%', net_yield: '11.3%', miner_burn: '100.0%', est_yield: '11.3%',
  };
  for (const [id, text] of Object.entries(expected)) assert.equal(t[id], text, id);
});

test('tooltips match the reference page', () => {
  const p = pipeline();
  const tip = (id, sn) => p.col(id).tip(p.row(sn), p.row(sn)._v[id], p.ctx);
  assert.equal(tip('price', 93), 'mcap: 64.9kτ');
  assert.equal(tip('alpha_burned', 93), '4181719 α out - 3093373 α held = 1088346 α burned');
  assert.equal(tip('liq_price', 93), 'selling 772.4 kα for 7209.8 τ would lead to equilibrium between price and liquidation price at 6.23 mτ/α');
  assert.equal(tip('liq_price', 33), 'buying 1558.4 kα for 6554.3 τ would lead to equilibrium between price and liquidation price at 6.70 mτ/α');
  assert.equal(tip('liq_price', 130), 'buying 10.7 kα for 68.7 τ would lead to equilibrium between price and liquidation price at 9.11 mτ/α');
  assert.equal(tip('dpy', 93), 'DPY; daily percentage yield of α (ignores α depreciation due to root sell pressure!)');
});

test('dereg markers: immunity and unfavorable dereg logic', () => {
  const p = pipeline();
  const d130 = p.ctx.dereg.get(130);
  assert.equal(d130.marker, '💀');
  assert.equal(d130.markerTitle, 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (56.2 days of immunity left)');
  assert.equal(p.ctx.dereg.get(40).markerTitle, 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (not immune)');
  assert.equal(p.ctx.dereg.get(93).marker, '');
  assert.equal(p.row(130)._t.dereg, '💀');
});

test('dereg order follows the moving price of non-immune subnets', () => {
  const p = pipeline();
  // add moving prices: 130 is immune and must be skipped despite the lowest price
  const prices = { 93: 0.014, 33: 0.0026, 130: 0.0001, 40: 0.0014 };
  for (const r of p.rows) r.moving_price = prices[r.sn];
  const again = deregInfo(p.rows, p.meta, DEFAULTS);
  assert.equal(again.get(40).now, true);
  assert.equal(again.get(40).rank, 1);
  assert.equal(again.get(33).rank, 2);
  assert.equal(again.get(130).rank, null);
});

test('derived columns fill in when only the JSON is available', () => {
  const p = pipeline({ csv: false });
  const t = p.row(93)._t;
  assert.equal(t.eq_price, '6.2286'); // derived from the pool, CSV not loaded
  assert.equal(t.low_ratio, '13.1%');
  assert.equal(t.liq_ratio, '50.1%');
  assert.equal(t.burn_ratio, '26.0%');
  assert.equal(p.row(40)._t.est_yield, '-7.0%'); // JSON calls it yield_4wpct
  assert.equal(p.row(40)._t.net_yield, ''); // not in the JSON
  assert.equal(p.row(33)._t.emission_burn, '10.4%'); // burnpct is a fraction
  assert.ok(p.missing.some((c) => c.id === 'dpy'));
  assert.ok(!p.col('age').available);
});

test('eqPrice formula agrees with eq_price of the CSV', () => {
  const p = pipeline();
  for (const r of p.rows) {
    const { eq_price, ...rest } = r;
    assert.ok(Math.abs(eqPrice(rest) / eq_price - 1) < 1e-9, `sn${r.sn}`);
  }
});

test('unknown fields become generic columns with a per-column precision', () => {
  const p = pipeline();
  assert.ok(p.unknown.includes('gain100'));
  assert.ok(!p.unknown.includes('burnpct'));
  assert.ok(!p.unknown.includes('underwater'));
  const g = p.col('TH');
  assert.equal(g.group, 'generic');
  assert.equal(p.row(93)._t.TH, '3000');
  assert.equal(autoDecimals([0.05, 0.0499]), 4);
  assert.equal(autoDecimals([3000, 2999]), 0);
  assert.equal(autoDecimals([-688.69, 1991.1]), 1);
});

test('wrong types in known columns are blanked and reported', () => {
  const p = pipeline();
  const bad = p.row(33);
  bad.tao_in = 'oops';
  const { columns } = buildColumns(p.rows, p.ctx);
  const issues = prepareRows(p.rows, columns, p.ctx);
  assert.deepEqual(issues.get('tao_in'), [33]);
  assert.equal(bad._t.tao_in, '');
  assert.equal(p.row(93)._t.tao_in, '21666.4');
});

test('legacy page names map to sort states', () => {
  assert.deepEqual(legacySort('/priced.html'), { key: 'price', dir: 'asc' });
  assert.deepEqual(legacySort('/apyu.html'), { key: 'apy', dir: 'desc' });
  assert.deepEqual(legacySort('/dtaostats/est_yieldd.html'), { key: 'est_yield', dir: 'asc' });
  assert.deepEqual(legacySort('/bratiod.html'), { key: 'burn_ratio', dir: 'asc' });
  assert.deepEqual(legacySort('/mpriced.html'), { key: 'dereg', dir: 'asc' });
  assert.equal(legacySort('/index.html'), null);
  assert.equal(legacySort('/'), null);
});

test('changedCells finds values whose display text changed', () => {
  const before = pipeline();
  const after = pipeline();
  const r = after.row(93);
  r.tao_in += 0.001; // 21666.4439 -> 21666.4449: same text at one decimal
  r.alpha_in += 1000;
  prepareRows(after.rows, after.columns, after.ctx);
  const changed = changedCells(before.rows, after.rows, after.columns);
  assert.ok(!changed.has('93:tao_in'));
  assert.ok(changed.has('93:alpha_in'));
  assert.ok(![...changed].some((k) => !k.startsWith('93:')));
});

test('a data field named like a built-in column gets its own id', () => {
  const p = pipeline();
  p.row(93).age = 'raw';
  const { columns } = buildColumns(p.rows, p.ctx);
  prepareRows(p.rows, columns, p.ctx);
  assert.equal(columns.filter((c) => c.id === 'age').length, 1);
  assert.ok(columns.some((c) => c.id === 'field:age' && c.label === 'age'));
  assert.equal(p.row(93)._t.age, '592'); // derived age is intact
  assert.equal(p.row(93)._t['field:age'], 'raw');
});

test('a column that appears is not reported as changed cells', () => {
  const before = pipeline({ csv: false });
  const after = pipeline();
  const changed = changedCells(before.rows, after.rows, after.columns, before.columns);
  assert.ok(![...changed].some((k) => k.endsWith(':dpy')));
});

test('newer backends: unit-less JSON names fill the same columns as the CSV names', () => {
  const p = pipeline({ csv: false });
  const r = p.row(93);
  Object.assign(r, { yield_per_day: 0.0921, price_drop_four_weeks: -8.5224, est_yield_per_4week: 11.321, net_yield_per_4week: 12.5 });
  const { columns, unknown } = buildColumns(p.rows, p.ctx);
  prepareRows(p.rows, columns, p.ctx);
  assert.deepEqual(unknown.filter((k) => /yield|drop/.test(k)), []);
  assert.equal(r._t.dpy, '0.1%');
  assert.equal(r._t.drop_28d, '-8.5%');
  assert.equal(r._t.net_yield, '12.5%');
});
