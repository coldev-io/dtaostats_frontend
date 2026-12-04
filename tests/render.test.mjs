// Renders fixture rows and compares them with the same rows of the original
// dtaostats.io page (tests/fixtures/original_rows.html, captured together
// with the JSON and CSV fixtures at block 9632643). The subnets cover the
// row variants: 💀 with "now" (40), 💀 with immunity left (86), "+" too young
// for a takeover (69), protocol alpha (69, 125 " 8.0"), plain (72, 93, 115).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { COLUMNS, TAKEOVER_AGE_BLOCKS, visibleColumns } from '../public/js/columns.js';
import { combine, derive, parseCSV } from '../public/js/data.js';
import { sortRows } from '../public/js/sort.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function load({ json = true, csv = true } = {}) {
  const { meta, rows } = combine(
    json ? JSON.parse(fixture('dtaostats.json')) : null,
    csv ? parseCSV(fixture('dtaostats.csv')) : null,
  );
  rows.forEach((r) => derive(r, { block: meta.block, immunityPeriod: 432000 }));
  return { meta, rows };
}

/**
 * Words of a row: whitespace-separated, with symbols (💀, +, =) split off, so
 * "40💀1.392" on the original and "40 | 💀 | 1.392" in table cells compare equal.
 */
const tokenize = (text) => text.replace(/([\p{So}\p{Sm}])/gu, ' $1 ').split(/\s+/).filter(Boolean);

/** Visible text and tooltips of one row of the original page. */
function original(sn) {
  const row = new RegExp(`<i id="sn${sn}".*?</i>`, 's').exec(fixture('original_rows.html'))[0];
  const text = row
    .replace(/(<\/a>)\s*[\d.]+ mτ\/α/, '$1') // m.price follows the price link; it is in neither the JSON nor the CSV
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ');
  return { tokens: tokenize(text), titles: [...row.matchAll(/title="([^"]*)"/g)].map((m) => m[1]) };
}

function rendered(row) {
  const parts = COLUMNS.flatMap((c) => c.cell(row, { blockSeconds: 12 }));
  return {
    tokens: tokenize(parts.map((p) => (typeof p === 'string' ? p : p.text)).join(' ')),
    titles: parts.filter((p) => typeof p === 'object' && p.title).map((p) => p.title),
  };
}

const { rows } = load();
const bySn = new Map(rows.map((r) => [r.sn, r]));
// The deregistration order comes from moving prices, which only the backend's
// JSON carries (dereg_rank); at this block dtaostats.io marked subnet 40 "now".
bySn.get(40).dereg_rank = 1;

for (const sn of [40, 69, 72, 86, 93, 115, 125]) {
  test(`subnet ${sn} renders the same values as dtaostats.io`, () => {
    assert.deepEqual(rendered(bySn.get(sn)).tokens, original(sn).tokens);
  });

  test(`subnet ${sn} carries the same tooltips as dtaostats.io`, () => {
    const ours = rendered(bySn.get(sn)).titles;
    for (const title of original(sn).titles) assert.ok(ours.includes(title), `missing tooltip: ${title}`);
  });
}

test('the unfavorable deregistration rule is recognised from the data', () => {
  assert.deepEqual(rows.filter((r) => r.dereg_unfavorable).map((r) => r.sn).sort((a, b) => a - b), [40, 86]);
});

test('+ marks subnets younger than a year (no ownership takeover yet); 💀 takes precedence', () => {
  const sn = COLUMNS.find((c) => c.id === 'sn');
  const cell = (row) => sn.cell({ sn: 69, ...row }, { blockSeconds: 12 });
  assert.deepEqual(cell({ age_blocks: 1494720 })[1], { text: '+', title: '207.6 days old, not ready for takeover' });
  assert.deepEqual(cell({ age_blocks: TAKEOVER_AGE_BLOCKS - 1 })[1].text, '+');
  assert.deepEqual(cell({ age_blocks: TAKEOVER_AGE_BLOCKS })[1], '  ');
  assert.deepEqual(cell({})[1], '  ');
  assert.equal(cell({ age_blocks: 1000, dereg_unfavorable: true })[1].text, '💀');
});

test('m.price is hidden for dtaostats.io data and shown when the data has moving_price', () => {
  const mprice = COLUMNS.find((c) => c.id === 'mprice');
  assert.ok(!visibleColumns(rows).includes(mprice));
  const backend = combine({ block: 9632643, sn40: { trading_price: 0.0013920, moving_price: 0.0013981, dereg_rank: 1 } }, null);
  assert.ok(visibleColumns(backend.rows).includes(mprice));
  assert.deepEqual(mprice.cell(backend.rows[0])[0], { text: '1.398 mτ/α', title: 'next in line for deregistration: #1' });
});

test('the dereg column is always shown and says "now" only for the next subnet in line', () => {
  const dereg = COLUMNS.find((c) => c.id === 'dereg');
  assert.ok(visibleColumns([{ sn: 1 }]).includes(dereg));
  assert.deepEqual(dereg.cell({ sn: 40, dereg_rank: 1 }), ['now']);
  assert.deepEqual(dereg.cell({ sn: 98, dereg_rank: 2 }), []);
  assert.deepEqual(dereg.cell({ sn: 93 }), []);
});

test('JSON alone still renders, with the CSV-only columns hidden', () => {
  const jsonOnly = load({ csv: false }).rows;
  const ids = visibleColumns(jsonOnly).map((c) => c.id);
  assert.ok(ids.includes('price') && ids.includes('liq') && ids.includes('est_yield'));
  assert.ok(!ids.includes('eqprice') && !ids.includes('yield'));
});

test('CSV alone still renders', () => {
  const csvOnly = load({ json: false }).rows;
  assert.equal(csvOnly.length, 7);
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
