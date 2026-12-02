import { test } from 'node:test';
import assert from 'node:assert/strict';

import { COLUMNS, ROUTES, sortSubnets } from '../site/js/columns.js';
import { matcher } from '../site/js/filter.js';
import { buildModel } from '../site/js/model.js';
import { headerHtml, parseRoute, routePath, rowHtml, summaryText } from '../site/js/view.js';

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
/** Text as displayed in the monospace grid: tags removed, emoji two cells wide. */
const visible = (html) => html.replace(/<[^>]*>/g, '').replace(/&[a-z#0-9]+;/g, (e) => ENTITIES[e]);
const cells = (text) => [...text].reduce((n, ch) => n + (ch === '💀' ? 2 : 1), 0);

const json = {
  time: 1796195875, block: 9632634,
  sn93: { price: 0.014045, trading_price: 0.014045, low_price: 0.0018358, tao_in: 21714.39, alpha_in: 1545991.3, alpha_out: 4187260.6, alpha_held: 3098920.0, alpha_burned: 1088340.6, alpha_ratio: 0.4988, tao_locked: 7850.43, tao_dereg_excess: 0, liq_price: 0.007007, root_prop: 0.1495, yield_4wpct: 11.28, burnpct: 0.41 },
  sn16: { price: 0.000958, low_price: 0.000184, tao_in: 109.6, alpha_in: 114377.4, alpha_out: 164210.3, alpha_held: 146307.7, alpha_burned: 17902.6, tao_locked: 48.1, tao_dereg_excess: 0, liq_price: 0.00042, root_prop: 0.783 },
};
const csv = [
  { sn: 93, registered_at: 5370681, alpha_protocol: 368679.3, 'yield_per_day%': 0.092, 'yield_per_week%': 0.6437, 'yield_per_4week%': 2.5748, 'yield_per_year%': 33.587, 'price_drop_one_day%': -0.307, 'price_drop_one_week%': -2.14, 'price_drop_four_weeks%': -8.49, 'net_yield_per_4week%': 11.28, miner_burn: 100, 'est_yield_per_4week%': 11.28, eq_price: 0.0062238 },
  { sn: 16, registered_at: 9392863 },
];
const model = buildModel(json, csv);
const ctx = { chartUrl: (n) => `https://taostats.io/subnets/${n}/chart` };

test('every cell and header label fills exactly its column width', () => {
  for (const col of COLUMNS) {
    const label = col.labels.map((l) => l.text).join(' ');
    assert.ok(cells(label) <= col.width, `${col.id}: label wider than column`);
    for (const s of model.subnets) {
      assert.equal(cells(visible(col.cell(s, ctx))), col.width, `${col.id} of sn${s.netuid}`);
    }
  }
});

test('header and rows have the same visible width', () => {
  const header = cells(visible(headerHtml(COLUMNS, { route: 'est_yield', dir: 'd' })));
  for (const s of model.subnets) assert.equal(cells(visible(rowHtml(s, COLUMNS, ctx))), header);
});

test('newer subnets get the skull and the immunity left in days', () => {
  const sn16 = model.subnets.find((s) => s.netuid === 16);
  const html = COLUMNS.find((c) => c.id === 'mark').cell(sn16);
  assert.match(html, /💀/);
  assert.match(html, /UNFAVORABLE DEREG LOGIC - DO NOT TOUCH \(26\.7 days of immunity left\)/);
  assert.equal(COLUMNS.find((c) => c.id === 'mark').cell(model.subnets.find((s) => s.netuid === 93)), '  ');
});

test('every header label sorts by a known route', () => {
  for (const col of COLUMNS) for (const l of col.labels) assert.ok(l.route in ROUTES, l.route);
});

test('sorting puts missing values last in both directions', () => {
  const subnets = [{ netuid: 1, price: 2 }, { netuid: 2 }, { netuid: 3, price: 1 }];
  assert.deepEqual(sortSubnets(subnets, { route: 'price', dir: 'd' }).map((s) => s.netuid), [1, 3, 2]);
  assert.deepEqual(sortSubnets(subnets, { route: 'price', dir: 'u' }).map((s) => s.netuid), [3, 1, 2]);
});

test('legacy sorted-page paths round-trip', () => {
  assert.deepEqual(parseRoute('/priced.html'), { route: 'price', dir: 'd' });
  assert.deepEqual(parseRoute('/sub/est_yieldu.html'), { route: 'est_yield', dir: 'u' });
  assert.deepEqual(parseRoute('/nonsensed.html'), { route: 'est_yield', dir: 'd' });
  assert.equal(routePath({ route: 'est_yield', dir: 'd' }), './');
  assert.equal(routePath({ route: 'tao_in', dir: 'u' }), 'tao_inu.html');
});

test('grep terms match netuids, ranges and names', () => {
  const subnets = [{ netuid: 1, name: 'Apex' }, { netuid: 12 }, { netuid: 93 }];
  const keep = (text) => subnets.filter(matcher(text)).map((s) => s.netuid);
  assert.deepEqual(keep(''), [1, 12, 93]);
  assert.deepEqual(keep('93'), [93]);
  assert.deepEqual(keep('sn12 apex'), [1, 12]);
  assert.deepEqual(keep('10-20, 1'), [1, 12]);
});

test('summary line totals the pools like the original', () => {
  assert.equal(summaryText(model, 2), 'block #9632634: τ in pools: 21824.0 total, 7898.5 locked (36.2%)');
  assert.match(summaryText(model, 1), /grep: 1 of 2 subnets$/);
});
