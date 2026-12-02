import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseCsv, normalize, equilibrium, fromSchema2, load,
} from '../web/js/data.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const json = JSON.parse(fixture('dtaostats.json'));
const csv = fixture('dtaostats.csv');

test('CSV parser handles quotes, CRLF and Python booleans', () => {
  const rows = parseCsv('a,b,c\r\n1,"x, ""y""",True\r\n2,,False\n');
  assert.deepEqual(rows, [{ a: 1, b: 'x, "y"', c: true }, { a: 2, b: null, c: false }]);
});

test('legacy JSON and CSV merge into one row per subnet', () => {
  const model = normalize(json, csv);
  assert.equal(model.source, 'legacy json+csv');
  assert.equal(model.block, 9630639);
  assert.equal(model.subnets.length, 128);
  const sn93 = model.subnets.find((s) => s.netuid === 93);
  assert.equal(sn93.registered_at, parseCsv(csv).find((r) => r.sn === 93).registered_at);
  assert.ok(Math.abs(sn93.price - 0.0139918) < 1e-6);
  assert.ok(Math.abs(sn93.yield.year - 33.6) < 0.05);
  assert.equal(sn93.miner_burn, 100);
  assert.equal(sn93.moving_price, null);
});

test('JSON alone renders, converting miner burn to a percentage', () => {
  const model = normalize(json, null);
  assert.equal(model.source, 'legacy json');
  const sn33 = model.subnets.find((s) => s.netuid === 33);
  assert.ok(Math.abs(sn33.miner_burn - 25.27) < 0.01);
  assert.equal(sn33.yield.day, null);
});

test('CSV alone renders', () => {
  const model = normalize(null, csv);
  assert.equal(model.source, 'legacy csv');
  assert.equal(model.subnets.length, 128);
});

test('equilibrium trade matches the tooltip of the original page', () => {
  // "selling 772.6 kα for 7212.0 τ would lead to equilibrium between price
  //  and liquidation price at 6.23 mτ/α" (subnet 93, block 9630639)
  const sn93 = json.sn93;
  const e = equilibrium(sn93);
  assert.equal(e.action, 'sell');
  assert.equal((e.alpha / 1000).toFixed(1), '772.6');
  assert.equal(e.tao.toFixed(1), '7212.0');
  assert.equal((e.price * 1000).toFixed(2), '6.23');
});

test('schema 2 documents pass through with derived fields filled', () => {
  const model = fromSchema2({
    schema_version: 2,
    block: 1,
    generated_at: '2026-12-02T00:00:00Z',
    totals: { emission_per_block: 0.5 },
    subnets: [{ netuid: 1, price: 0.01, tao_in: 100, alpha_in: 10000, alpha_held: 20000, alpha_out: 25000, alpha_burned: 5000 }],
  });
  const [row] = model.subnets;
  assert.equal(row.burn_pct, 20);
  assert.equal(row.alpha_ratio, 0.5);
  assert.equal(row.mcap, 300);
  assert.equal(model.totals.tao_in, 100);
  assert.equal(model.totals.emission_per_block, 0.5);
});

test('load() skips the CSV for schema 2 and survives a missing CSV', async () => {
  const calls = [];
  const fake = (docs) => async (url) => {
    calls.push(url);
    if (!(url in docs)) return { ok: false, status: 404 };
    return { ok: true, json: async () => docs[url], text: async () => docs[url] };
  };
  const v2 = await load({ jsonUrl: 'j', csvUrl: 'c' }, fake({ j: { schema_version: 2, subnets: [] } }));
  assert.equal(v2.source, 'schema 2');
  assert.deepEqual(calls, ['j']);

  const legacy = await load({ jsonUrl: 'j', csvUrl: 'c' }, fake({ j: json }));
  assert.equal(legacy.source, 'legacy json');

  await assert.rejects(load({ jsonUrl: 'j', csvUrl: 'c' }, fake({})), /HTTP 404/);
});
