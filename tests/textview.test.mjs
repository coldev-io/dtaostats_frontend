// The text view must reproduce the original page byte for byte. Expected
// lines: header and four rows of dtaostats.io at block 9630140
// (fixtures/reference-rows.html), rendered from the same snapshot's data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../public/js/config.js';
import { prepareRows } from '../public/js/columns.js';
import { deregInfo } from '../public/js/derive.js';
import { compactTextHtml, textBodyHtml, textHeaderHtml, textRowHtml } from '../public/js/textview.js';
import { fixture, pipeline } from './helpers.mjs';

const [header, ...rows] = fixture('reference-rows.html').trimEnd().split('\n');

// The data files have no moving price; use the m.price the reference printed.
function withMovingPrice() {
  const p = pipeline();
  const mprice = { 93: 14.011, 33: 2.652, 40: 1.404, 130: 1.737 };
  for (const r of p.rows) r.moving_price = mprice[r.sn] / 1000;
  p.ctx.dereg = deregInfo(p.rows, p.meta, DEFAULTS);
  prepareRows(p.rows, p.columns, p.ctx);
  return p;
}

test('header line is identical to the original', () => {
  assert.equal(textHeaderHtml((page) => `${page}d.html`), header);
});

test('rows are identical to the original, markup included', () => {
  const p = withMovingPrice();
  for (const line of rows) {
    const sn = Number(/^<i id="sn(\d+)"/.exec(line)[1]);
    const ours = textRowHtml(p.row(sn), p.ctx).replace(` data-sn="${sn}"`, '');
    assert.equal(ours, line, `sn${sn}`);
  }
});

test('missing values keep the column width', () => {
  const p = pipeline({ csv: false }); // no m.price, no yields
  const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
  const ref = withMovingPrice();
  const a = strip(textRowHtml(p.row(33), p.ctx)); // sn33: its /prot value fits the %4.1f field
  const b = strip(textRowHtml(ref.row(33), ref.ctx));
  assert.equal(a.length, b.length);
  assert.ok(!a.includes('NaN') && !a.includes('0.000 mτ/α'));
});

test('pinned rows get the original highlight class, data is escaped', () => {
  const p = withMovingPrice();
  p.ctx.pinned.add(93);
  assert.match(textBodyHtml([p.row(93)], p.ctx), /^<i id="sn93" data-sn="93" class="highlight">/);
  const evil = { ...p.ctx, cfg: { ...p.ctx.cfg, chartUrl: '"><script>{sn}' } };
  assert.ok(!textRowHtml(p.row(93), evil).includes('<script>'));
});

test('phone layout: compact fixed-width lines, every line equally wide', () => {
  const p = withMovingPrice();
  const cols = p.columns.filter((c) => ['sn', 'price', 'mprice', 'dereg', 'tao_in', 'apy', 'net_yield', 'est_yield'].includes(c.id));
  const { head, body } = compactTextHtml(p.rows, cols, p.ctx, (key) => `?sort=${key}`);
  const strip = (s) => s.replace(/<[^>]+>/g, '');
  const lines = [head, ...body.split('\n')].map(strip);
  // widths count UTF-16 units, so 💀 takes two cells, about what a terminal gives it
  assert.equal(new Set(lines.map((l) => l.length)).size, 1, lines.join('\n'));
  assert.match(head, /<a href="\?sort=tao_in" data-sort="tao_in"/);
  assert.match(strip(body.split('\n')[0]), /^\s*93\s+13\.990\s+14\.011\s/);
});
