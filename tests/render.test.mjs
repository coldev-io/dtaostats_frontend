// Renders fixture rows and compares them with the same rows of the original
// dtaostats.io page (tests/fixtures/original_rows.html, captured together
// with the JSON and CSV fixtures at block 9631332).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { COLUMNS, sortRows, visibleColumns } from '../public/js/columns.js';
import { combine, derive, parseCSV } from '../public/js/data.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function load({ json = true, csv = true } = {}) {
  const { meta, rows } = combine(
    json ? JSON.parse(fixture('dtaostats.json')) : null,
    csv ? parseCSV(fixture('dtaostats.csv')) : null,
  );
  rows.forEach((r) => derive(r, { block: meta.block, immunityPeriod: 432000 }));
  return { meta, rows };
}

/** Visible text and tooltips of one row of the original page. */
function original(sn) {
  const row = new RegExp(`<i id="sn${sn}".*?</i>`, 's').exec(fixture('original_rows.html'))[0];
  const text = row.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace('💀', ' ');
  const tokens = text.split(/\s+/).filter(Boolean);
  tokens.splice(3, 2); // m.price ("14.014 mτ/α") is in neither the JSON nor the CSV
  return { tokens, titles: [...row.matchAll(/title="([^"]*)"/g)].map((m) => m[1]) };
}

function rendered(row) {
  const parts = COLUMNS.flatMap((c) => c.cell(row, { blockSeconds: 12 }));
  const text = parts.map((p) => (typeof p === 'string' ? p : p.text)).join(' ');
  return {
    tokens: text.split(/\s+/).filter((t) => t && t !== '💀'),
    titles: parts.filter((p) => typeof p === 'object' && p.title).map((p) => p.title),
  };
}

const { rows } = load();
const bySn = new Map(rows.map((r) => [r.sn, r]));

for (const sn of [93, 33, 72, 86, 130]) {
  test(`subnet ${sn} renders the same values as dtaostats.io`, () => {
    assert.deepEqual(rendered(bySn.get(sn)).tokens, original(sn).tokens);
  });

  test(`subnet ${sn} carries the same tooltips as dtaostats.io`, () => {
    const ours = rendered(bySn.get(sn)).titles;
    for (const title of original(sn).titles) assert.ok(ours.includes(title), `missing tooltip: ${title}`);
  });
}

test('the unfavorable deregistration rule is recognised from the data', () => {
  assert.deepEqual(rows.filter((r) => r.dereg_unfavorable).map((r) => r.sn).sort((a, b) => a - b), [86, 130]);
});

test('JSON alone still renders, with the CSV-only columns hidden', () => {
  const jsonOnly = load({ csv: false }).rows;
  const ids = visibleColumns(jsonOnly).map((c) => c.id);
  assert.ok(ids.includes('price') && ids.includes('liq') && ids.includes('est_yield'));
  assert.ok(!ids.includes('eqprice') && !ids.includes('yield'));
});

test('CSV alone still renders', () => {
  const csvOnly = load({ json: false }).rows;
  assert.equal(csvOnly.length, 5);
  assert.ok(visibleColumns(csvOnly).some((c) => c.id === 'yield'));
});

test('sorting is numeric and keeps missing values last in both directions', () => {
  const sample = [{ sn: 1, price: 2 }, { sn: 2 }, { sn: 3, price: 10 }, { sn: 4, price: 1 }];
  assert.deepEqual(sortRows([...sample], { key: 'price', dir: 'desc' }).map((r) => r.sn), [3, 1, 4, 2]);
  assert.deepEqual(sortRows([...sample], { key: 'price', dir: 'asc' }).map((r) => r.sn), [4, 1, 3, 2]);
});

test('default order matches the original index page (4w est, descending)', () => {
  const order = sortRows([...rows], { key: 'est_yield', dir: 'desc' }).map((r) => r.sn);
  const page = [...fixture('original_rows.html').matchAll(/<i id="sn(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(order, page);
});
