import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyHtml, headerHtml, rowHtml, summaryText, toCsv } from '../public/js/view.js';
import { parseJson } from '../public/js/data.js';
import { pipeline, fixture } from './helpers.mjs';

const visible = (p) => p.columns.filter((c) => c.available);

test('header links carry permalinks, tooltips and aria-sort', () => {
  const p = pipeline();
  const html = headerHtml(visible(p), { key: 'tao_in', dir: 'asc' }, (s) => `./?sort=${s.key}&dir=${s.dir}`);
  assert.match(html, /<th scope="col" class="c-classic sorted asc" aria-sort="ascending"><a href="\.\/\?sort=tao_in&amp;dir=desc" data-sort="tao_in" title="τ in the LP">τ in<\/a><\/th>/);
  assert.match(html, /title="subnet number">SN</);
  assert.match(html, /class="c-generic sep"/); // first unknown field starts a new group
});

test('row markup: anchor, chart link with mcap, glued cells, flags', () => {
  const p = pipeline();
  p.ctx.pinned.add(130);
  const html = rowHtml(p.row(130), visible(p), p.ctx, new Set(['130:tao_in']));
  assert.match(html, /^<tr id="sn130" data-sn="130" class="highlight uw">/);
  assert.match(html, /<a href="#sn130">130<\/a>/);
  assert.match(html, /<a href="https:\/\/taostats.io\/subnets\/130\/chart" title="mcap: 0.2kτ" rel="noopener" target="_blank">4.501 mτ\/α<\/a>/);
  assert.match(html, /<td class="glue">=50.6%<\/td>/);
  assert.match(html, /<td class="chg">162.5<\/td>/);
  assert.match(html, /<u title="UNFAVORABLE DEREG LOGIC - DO NOT TOUCH \(56.2 days of immunity left\)">💀<\/u>/);
});

test('data from the file is escaped', () => {
  const ds = parseJson({ block: 1, sn5: { tao_in: 1, '<b>evil</b>': '<script>x</script>' } });
  const p = pipeline();
  const ctx = { ...p.ctx, dereg: new Map() };
  const cols = [{ id: 'x', label: '<b>evil</b>', title: '"', src: ['<b>evil</b>'], group: 'generic', fmt: String }];
  ds.rows[0]._t = { x: ds.rows[0]['<b>evil</b>'] };
  ds.rows[0]._v = {};
  const html = bodyHtml(ds.rows, cols, ctx) + headerHtml(cols, null, () => '?');
  assert.ok(!html.includes('<script>') && !html.includes('<b>'));
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;/);
});

test('summary line totals all subnets and reports the filtered share', () => {
  const p = pipeline();
  const meta = parseJson(JSON.parse(fixture('dtaostats.json'))).meta;
  assert.equal(summaryText(meta, p.rows, p.rows), 'block #9630140: τ in pools: 33968.4 total, 17589.8 locked (51.8%)');
  assert.match(summaryText({ ...meta, foo: 0.5 }, p.rows, [p.row(93)]), /foo 0.5 \| shown: 1 subnets, 21666.4 τ in$/);
});

test('CSV export keeps full precision', () => {
  const p = pipeline();
  const cols = visible(p).filter((c) => ['sn', 'price', 'underwater'].includes(c.id));
  const csv = toCsv([p.row(93)], cols);
  assert.equal(csv, 'sn,price,underwater\n93,0.013990395367347717,false\n');
});

test('CSV export neutralises spreadsheet formulas in text', () => {
  const cols = [{ id: 'x' }, { id: 'y' }];
  const rows = [{ _v: { x: '=HYPERLINK("x")', y: -1.5 } }];
  assert.equal(toCsv(rows, cols), 'x,y\n"\'=HYPERLINK(""x"")",-1.5\n');
});

test('summary line uses the original wording for backend totals', () => {
  const p = pipeline();
  const meta = {
    block: 9631063, time: 1, emission_per_block: 0.5, emission_per_day: 3600, tao_injected_per_block: 0.1768,
    chain_buy_per_block: 0.3232, root_selling_per_block: 0.1158, root_claims_sold_last_block: 0,
    burned_per_block: 0.075, alpha_burned_total: 84850256.4, locked_increase_per_block: 0.133, dereg_next: 40,
  };
  assert.equal(summaryText(meta, p.rows, p.rows), 'block #9631063: τ in pools: 33968.4 total, 17589.8 locked (51.8%), '
    + 'emission 0.500 τ/block, root selling 0.116 τ/block, 0.075 τ/block burned (as alpha), 0.133 τ/block increase of locked τ, '
    + '0.323 τ/block chain buys, 0.177 τ/block injected, 84.85 Mα burned in total, next dereg: SN 40');
});
