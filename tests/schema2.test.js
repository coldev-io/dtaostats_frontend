// A real schema 2 document produced by the dtaostats_python backend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize } from '../web/js/data.js';
import { COLUMNS, sortRows, DEFAULT_SORT } from '../web/js/columns.js';
import { footerText } from '../web/js/render.js';

const doc = JSON.parse(readFileSync(new URL('./fixtures/schema2.json', import.meta.url), 'utf8'));
const model = normalize(doc);

test('schema 2 is detected and every subnet is kept', () => {
  assert.equal(model.source, 'schema 2');
  assert.equal(model.subnets.length, doc.subnets.length);
  assert.equal(model.block, doc.block);
});

test('every column renders for emitting subnets, moving price and dereg included', () => {
  const empty = [];
  for (const row of model.subnets.filter((r) => r.emitting)) {
    for (const col of COLUMNS) {
      const text = col.cell(row).text;
      if (text.trim() === '-') empty.push(`sn${row.netuid} ${col.id}`);
    }
  }
  assert.deepEqual(empty, []);
  assert.equal(model.subnets.filter((r) => r.dereg && r.dereg.next).length, 1);
});

test('footer shows the backend flows', () => {
  const text = footerText(model);
  for (const part of ['emission 0.500 τ/block', 'chain buys', 'root dividends', 'burned (as alpha)', 'increase of locked τ']) {
    assert.ok(text.includes(part), part);
  }
});

test('sorting works on schema 2 data', () => {
  const rows = sortRows(model.subnets, DEFAULT_SORT);
  const values = rows.map((r) => r.est_yield_4w).filter((v) => v !== null);
  assert.deepEqual(values, [...values].sort((a, b) => b - a));
});

test('wide mode adds the schema 2 columns, only when the data has them', async () => {
  const { visibleColumns, COLUMNS: base } = await import('../web/js/columns.js');
  assert.equal(visibleColumns(false, model.subnets).length, base.length);
  const wide = visibleColumns(true, model.subnets);
  assert.deepEqual(wide.slice(base.length).map((c) => c.id), ['tao_day', 'buy_day', 'gamma']);
  const sn51 = model.subnets.find((r) => r.netuid === 51);
  const taoDay = wide.find((c) => c.id === 'tao_day').cell(sn51).text.trim();
  assert.ok(Number(taoDay) > 100, taoDay);
  // Legacy data has none of these fields: nothing is added.
  const legacy = normalize(JSON.parse(readFileSync(new URL('./fixtures/dtaostats.json', import.meta.url), 'utf8')));
  assert.equal(visibleColumns(true, legacy.subnets).length, base.length);
});
