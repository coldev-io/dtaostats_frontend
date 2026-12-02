// Every sort page of dtaostats.io, byte for byte. fixtures/sortpages holds
// the JSON and CSV the site served at block 9633853 and, captured at that
// same block, the 42 per-column pages (<name>d.html / <name>u.html): their
// header lines, one row line per subnet (identical on all pages) and each
// page's row order. The text view must print each page exactly.
//
// Three things the data cannot reproduce, kept explicit here:
// - m.price is not in dtaostats.json; it is taken from the pages (3 decimals),
//   so subnets with equal printed m.price may be ordered either way;
// - a few sort values tie at the CSV's 4 decimals but not on the server;
//   rows within such a tie are compared as a set;
// - the price pages highlight some rows server-side for reasons that are not
//   in the data; that class attribute is ignored.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULTS } from '../public/js/config.js';
import { buildColumns, legacySort, prepareRows } from '../public/js/columns.js';
import { mergeDatasets, parseCsv, parseJson } from '../public/js/data.js';
import { deregInfo } from '../public/js/derive.js';
import { sortRows } from '../public/js/query.js';
import { textHeaderHtml, textRowHtml } from '../public/js/textview.js';

const gz = (name) => gunzipSync(readFileSync(new URL(`fixtures/sortpages/${name}`, import.meta.url))).toString('utf8');
const ref = JSON.parse(gz('pages.json.gz'));

function snapshot() {
  const { rows, meta } = mergeDatasets([
    { url: 'dtaostats.json', dataset: parseJson(JSON.parse(gz('dtaostats.json.gz'))) },
    { url: 'dtaostats.csv', dataset: parseCsv(gz('dtaostats.csv.gz')) },
  ]);
  for (const r of rows) r.moving_price = ref.mprice[r.sn] / 1000;
  const ctx = { cfg: DEFAULTS, dereg: deregInfo(rows, meta, DEFAULTS), pinned: new Set() };
  const { columns } = buildColumns(rows, ctx);
  prepareRows(rows, columns, ctx);
  return { rows, meta, ctx, columns };
}

const s = snapshot();
const line = (row) => textRowHtml(row, s.ctx).replace(/ data-sn="\d+"/, '');

test('the capture is one snapshot', () => {
  assert.equal(s.meta.block, ref.block);
  assert.equal(Object.keys(ref.pages).length, 42);
});

test('every subnet line is byte-identical', () => {
  for (const row of s.rows) assert.equal(line(row), ref.rows[row.sn], `sn${row.sn}`);
});

test('both header lines are byte-identical (d pages link to u pages and back)', () => {
  assert.equal(textHeaderHtml((page) => `${page}u.html`), ref.headerD);
  assert.equal(textHeaderHtml((page) => `${page}d.html`), ref.headerU);
});

test('every sort page lists the same rows in the same order', () => {
  let tieRuns = 0;
  for (const [page, order] of Object.entries(ref.pages)) {
    const sort = legacySort(`/${page}`);
    assert.ok(sort, page);
    const col = s.columns.find((c) => c.id === sort.key);
    const ours = sortRows(s.rows, sort.key, sort.dir, col.then).slice(0, order.length);
    // the m.price page sorts by dereg order, which is m.price order
    const tieKey = sort.key === 'dereg' ? 'mprice' : sort.key;
    for (let i = 0; i < ours.length;) {
      let j = i + 1;
      while (j < ours.length && ours[j]._v[tieKey] === ours[i]._v[tieKey]) j++;
      const mine = ours.slice(i, j).map((r) => r.sn);
      const theirs = order.slice(i, j);
      if (j - i > 1 && mine.join() !== theirs.join()) tieRuns++;
      assert.deepEqual([...mine].sort((a, b) => a - b), [...theirs].sort((a, b) => a - b), `${page} rows ${i}-${j - 1}`);
      i = j;
    }
  }
  // only a handful of ties are ordered differently: m.price at 3 decimals, one 7-day drop
  assert.ok(tieRuns <= 3, `${tieRuns} tie runs differ`);
});
