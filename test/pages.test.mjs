// The 42 saved sort pages (block 9,645,648): sort key and direction, dereg subset, markers, highlight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { ascending, BY_SORT } from '../www/js/columns.js';
import { CHAIN, highlights, marker } from '../www/js/render.js';
import { fixtureData, liveRows, values } from './helpers.mjs';

const PAGE_BLOCK = 9_645_648;
const pages = readdirSync(new URL('./fixtures/', import.meta.url)).filter((f) => /^[a-z_]+[du]\.html$/.test(f));
const chain = { immunity: CHAIN.immunity, blockTime: CHAIN.blockTime };
const registered = new Map(fixtureData().rows.map((r) => [r.sn, r]));

test('there are 42 sort pages, one per direction for every sortable column but alpha_held', () => {
  assert.equal(pages.length, 42);
  for (const p of pages) assert.ok(BY_SORT.has(p.slice(0, -6)), `${p} has a column`);
});

for (const page of pages) {
  const key = page.slice(0, -6), asc = ascending(BY_SORT.get(key), page.at(-6));
  test(`${page}: rows ordered by ${key}, ${asc ? 'ascending' : 'descending'}`, () => {
    const vals = liveRows(page).map((l) => values(l)[key]);
    for (let i = 1; i < vals.length; i++) {
      const ok = asc ? vals[i - 1] <= vals[i] : vals[i - 1] >= vals[i];
      assert.ok(ok, `row ${i}: ${vals[i - 1]} then ${vals[i]}`);
    }
  });
}

test('index.html is ordered by 4w est, descending', () => {
  const vals = liveRows('index.html').map((l) => values(l).est_yield);
  for (let i = 1; i < vals.length; i++) assert.ok(vals[i - 1] >= vals[i]);
});

test('mprice pages list exactly the non-immune subnets (dereg order)', () => {
  const expected = [...registered.values()]
    .filter((r) => PAGE_BLOCK >= r.registered_at + CHAIN.immunity).map((r) => r.sn).sort((a, b) => a - b);
  for (const page of ['mpriced.html', 'mpriceu.html']) {
    assert.deepEqual(liveRows(page).map((l) => values(l).sn).sort((a, b) => a - b), expected, page);
  }
});

test('row markers match the live page at a second block', () => {
  for (const line of liveRows('snd.html')) {
    const sn = Number(/^<i id="sn(\d+)"/.exec(line)[1]);
    const ours = marker(registered.get(sn), PAGE_BLOCK, chain);
    assert.ok(line.includes(`</a>${ours}<a href="https://taostats`), `sn${sn}: ${ours}`);
  }
});

test('price pages highlight rows whose alpha_in/alpha_held beats every row above', () => {
  for (const page of ['priced.html', 'priceu.html']) {
    const lines = liveRows(page);
    const ordered = lines.map((l) => registered.get(Number(/^<i id="sn(\d+)"/.exec(l)[1])));
    const live = new Set(lines.filter((l) => l.includes('class="highlight"')).map((l) => Number(/sn(\d+)/.exec(l)[1])));
    assert.deepEqual(highlights(ordered), live, page);
  }
});
