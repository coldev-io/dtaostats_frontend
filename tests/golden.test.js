// Renders every legacy-backed cell for every subnet and checks it against the
// text of the original dtaostats.io page captured at the same block.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize } from '../web/js/data.js';
import { COLUMNS, sortRows, DEFAULT_SORT } from '../web/js/columns.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const model = normalize(JSON.parse(fixture('dtaostats.json')), fixture('dtaostats.csv'));

const unescape = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');

// netuid -> { text, titles: [...] } from the original page.
const original = new Map();
for (const line of fixture('index.html').split('\n')) {
  const m = /^<i id="sn(\d+)"/.exec(line);
  if (!m) continue;
  const titles = [...line.matchAll(/title="([^"]*)"/g)].map((t) => unescape(t[1]));
  original.set(Number(m[1]), { text: unescape(line.replace(/<[^>]+>/g, '')), titles });
}

// Columns whose data the legacy files do not carry (the moving price, and the
// prune order that depends on it).
const NOT_IN_LEGACY = new Set(['mprice', 'dereg']);

test('fixture covers all subnets', () => {
  assert.equal(original.size, model.subnets.length);
});

test('every cell appears, in order, in the original row', () => {
  const failures = [];
  for (const row of model.subnets) {
    const { text } = original.get(row.netuid);
    let pos = 0;
    for (const col of COLUMNS) {
      if (NOT_IN_LEGACY.has(col.id)) continue;
      const cell = col.cell(row).text.trim();
      if (!cell) continue;
      const at = text.indexOf(cell, pos);
      if (at < 0) {
        failures.push(`sn${row.netuid} ${col.id}: "${cell}" not found after ${pos} in "${text}"`);
        break;
      }
      pos = at + cell.length;
    }
  }
  assert.deepEqual(failures, []);
});

test('tooltips match the original (dereg marker, mcap, burned alpha, equilibrium)', () => {
  const failures = [];
  for (const row of model.subnets) {
    const { titles } = original.get(row.netuid);
    for (const id of ['marker', 'price', 'alpha_burned', 'liq_price']) {
      const title = COLUMNS.find((c) => c.id === id).cell(row).title;
      if (title && !titles.includes(title)) failures.push(`sn${row.netuid} ${id}: ${title}`);
    }
  }
  assert.deepEqual(failures, []);
});

test('default sort reproduces the row order of the original page', () => {
  const ours = sortRows(model.subnets, DEFAULT_SORT).map((r) => r.netuid);
  assert.deepEqual(ours, [...original.keys()]);
});

test('footer matches the original totals line', () => {
  // block #9630639: τ in pools: 1895492.6 total, 916132.2 locked (48.3%),
  // emission 0.500 τ/block, root selling 0.116 τ/block,
  // 0.085 τ/block burned (as alpha), 0.134 τ/block increase of locked τ
  const t = model.totals;
  assert.equal(t.tao_in.toFixed(1), '1895492.6');
  assert.equal(t.tao_locked.toFixed(1), '916132.2');
  assert.equal(t.root_sell_per_block.toFixed(3), '0.116');
  assert.equal(t.burned_per_block.toFixed(3), '0.085');
});

test('dereg markers: 24 unfavorable, 15 young, as on the original page', () => {
  const count = (status) => model.subnets.filter((r) => r.dereg && r.dereg.status === status).length;
  assert.equal(count('unfavorable'), 24);
  assert.equal(count('young'), 15);
});
