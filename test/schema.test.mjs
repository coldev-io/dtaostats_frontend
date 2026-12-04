// Schema tolerance: either file alone, nulls, unknown fields, backend additions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge, parseCsv } from '../www/js/data.js';
import { DEFAULT_VIEW, screen, strip } from '../www/js/render.js';
import { fixtureData, read } from './helpers.mjs';

const rowsOf = (html) => html.split('\n').filter((l) => l.startsWith('<i id="sn'));
const row = (html, sn) => strip(rowsOf(html).find((l) => l.startsWith(`<i id="sn${sn}"`)));

test('old JSON alone renders every subnet; CSV-only values show "-"', () => {
  const data = fixtureData({ csv: false });
  const html = screen(data, DEFAULT_VIEW);
  assert.equal(rowsOf(html).length, 131);
  const r93 = row(html, 93);
  assert.match(r93, /^ 93  13\.511 mτ\/α/);
  assert.match(r93, /1\.00:1\.95/);                        // alpha_ratio from JSON
  assert.match(r93, /  - +-  +-  +-  /);                    // yields are CSV-only
  assert.match(r93, /100\.0%  11\.3%$/);                    // miner_burn from burnpct, 4w est from yield_4wpct
});

test('JSON-derived values agree with the CSV', () => {
  const both = new Map(fixtureData().rows.map((r) => [r.sn, r]));
  for (const r of fixtureData({ csv: false }).rows) {
    const c = both.get(r.sn);
    assert.ok(Math.abs(r.miner_burn - c.miner_burn) < 1e-3, `miner_burn sn${r.sn}`);   // CSV has 4 decimals
    assert.ok(Math.abs(r.est_yield_28d - c.est_yield_28d) < 1e-4, `est sn${r.sn}`);
    assert.ok(Math.abs(r.eq_price / c.eq_price - 1) < 1e-9, `eq_price sn${r.sn}`);
    assert.ok(Math.abs(r.liq_pct - c.liq_pct) < 1e-3, `liq% sn${r.sn}`);
  }
});

test('CSV alone renders, without block-dependent markers', () => {
  const html = screen(fixtureData({ json: false }), DEFAULT_VIEW);
  assert.equal(rowsOf(html).length, 131);
  assert.ok(!html.includes('💀'));
  assert.match(html, /block #-: τ in pools: 1882271\.4 total/);
});

test('nulls, NaN, unknown fields and new top-level keys do not break rendering', () => {
  const json = JSON.parse(read('dtaostats.json'));
  json.sn93.price = null;
  delete json.sn93.trading_price;
  json.sn93.tao_in = 'NaN';
  json.sn93.something_new = { nested: [1, 2] };
  json.sn999 = { price: 0.001 };                            // a subnet with almost nothing
  json.notes = 'hello';
  json.sn7 = null;
  const html = screen(merge(json, null), DEFAULT_VIEW);
  assert.equal(rowsOf(html).length, 131);                   // sn7 dropped, sn999 added
  assert.match(row(html, 93), /^ 93  -      /);
  assert.match(row(html, 93), /=   - +- +-  1578\.2/);     // low%, eqpr and τ in missing, not 0
  assert.match(row(html, 999), /^999  1\.000 mτ\/α/);
});

test('CSV parser handles quotes, CRLF, Python booleans and None', () => {
  const rows = parseCsv('sn,name,underwater,x\r\n1,"a, ""b""",True,None\r\n2,c,False,1.5\r\n');
  assert.deepEqual(rows, [
    { sn: 1, name: 'a, "b"', underwater: true, x: null },
    { sn: 2, name: 'c', underwater: false, x: 1.5 },
  ]);
});

test('backend additions: extra columns, horizons, settings, spec_version, moving price', () => {
  const data = fixtureData();
  Object.assign(data.meta, {
    columns: [{ key: 'gamma_minted', header: 'γmint', title: 'gamma minted per day', width: 8, decimals: 1 }],
    horizons: [{ days: 1, from_block: 9645500, run_s: 41.2 }, { days: 28, from_block: 9645300, run_s: 612 }],
    settings: { oracle: 'refeed', weights: 'reset' },
    spec_version: 498,
  });
  for (const r of data.rows) { r.gamma_minted = r.sn * 10; r.moving_price = r.price; }
  const html = screen(data, DEFAULT_VIEW);
  assert.match(html, /title="gamma minted per day">γmint<\/a>/);
  assert.match(row(html, 93), /11\.3% {4}930\.0$/);
  assert.match(html, /# forecast: 1d from block #9645500 \(15 min old\), 41\.2 s run; 28d from block #9645300 \(55 min old\), 612\.0 s run/);
  assert.match(html, /# settings: oracle=refeed weights=reset/);
  assert.match(html, /# runtime spec_version 498/);
  assert.equal((html.match(/ now /g) ?? []).length, 1);    // one dereg candidate once moving prices exist
  assert.equal(rowsOf(screen(data, { ...DEFAULT_VIEW, sort: 'gamma_minted', dir: 'u' }))[0].slice(0, 15), '<i id="sn132" c');
});

test('identities quoted by help <col> hold on the saved data', () => {
  for (const r of fixtureData().rows) {
    const free = r.alpha_in + r.alpha_held - r.alpha_protocol;
    const near = (a, b, what) => assert.ok(Math.abs(a / b - 1) < 1e-6, `${what} sn${r.sn}: ${a} vs ${b}`);
    near((r.tao_in * r.alpha_in) / free, r.tao_locked, 'tao_locked');
    near(r.tao_locked / free, r.low_price, 'low_price');
    near(r.alpha_out - r.alpha_held, r.alpha_burned, 'alpha_burned');
    near(r.tao_in / r.alpha_in, r.price, 'price');
  }
});

test('load() never mixes data sources', async () => {
  const { load } = await import('../www/js/data.js');
  const real = globalThis.fetch;
  const serve = (src) => async (url) => {
    const name = url.split('/').pop();
    if (!src[name]) return new Response('', { status: 404 });
    return new Response(read(name), { headers: { 'X-Data-Source': src[name] } });
  };
  try {
    globalThis.fetch = serve({ 'dtaostats.json': 'local', 'dtaostats.csv': 'sample' });
    let d = await load('.');
    assert.equal(d.source, 'local');
    assert.equal(d.rows.find((r) => r.sn === 93).yield_1d, null);         // CSV-only value not taken from the sample
    globalThis.fetch = serve({ 'dtaostats.json': 'sample', 'dtaostats.csv': 'upstream' });
    d = await load('.');
    assert.equal(d.source, 'upstream');
    assert.equal(d.meta.block, undefined);
    globalThis.fetch = serve({ 'dtaostats.json': 'upstream', 'dtaostats.csv': 'upstream' });
    d = await load('.');
    assert.ok(d.rows.find((r) => r.sn === 93).yield_1d !== null && d.meta.block === 9645574);
  } finally {
    globalThis.fetch = real;
  }
});

test('data cannot inject HTML: sn, extra column keys, headers, units and comments', () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const json = JSON.parse(read('dtaostats.json'));
  json.sn93.sn = evil;
  json.notes = evil;
  json.settings = { [evil]: evil };
  json.horizons = [{ label: evil, from_block: 1 }];
  json.columns = [
    { key: 'x" onmouseover="alert(1)', header: 'bad key' },
    { key: 'ok_col', header: evil, title: evil, unit: evil, formula: evil },
  ];
  const html = screen(merge(json, null), DEFAULT_VIEW);
  assert.ok(!html.includes('<img'), 'no tag from data');
  assert.ok(!html.includes('onmouseover="'), 'no attribute from data');
  assert.ok(!html.includes('bad key'), 'unsafe column key dropped');
  assert.match(html, /<i id="sn93" class="">/);
  assert.match(html, /href="ok_cold\.html"/);
});

test('out-of-range column metadata and settings do not break rendering', () => {
  const data = fixtureData();
  data.meta.columns = [{ key: 'a', decimals: 101 }, { key: 'b', decimals: -1, width: 1e9 }, { key: 'c', width: 'x' }];
  data.meta.network_immunity_period = '432000';
  data.meta.block_time = 0;
  for (const r of data.rows) Object.assign(r, { a: 1.5, b: 2.5, c: 3 });
  const html = screen(data, DEFAULT_VIEW);
  assert.match(row(html, 93), / 1\.5000000000 +2 +3\.00$/);
  assert.equal((html.match(/days of immunity left/g) ?? []).length, 19);   // string setting ignored
});

test('load() reports a file it cannot parse and dates CSV-only data by Last-Modified', async () => {
  const { load } = await import('../www/js/data.js');
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => (url.endsWith('.json')
    ? new Response('{"block": 1, trunc', { headers: { 'X-Data-Source': 'local' } })
    : new Response(read('dtaostats.csv'), {
      headers: { 'X-Data-Source': 'local', 'Last-Modified': 'Fri, 04 Dec 2026 02:25:00 GMT' },
    }));
  try {
    const d = await load('.');
    assert.equal(d.rows.length, 131);
    assert.match(d.problems[0], /^dtaostats\.json: /);
    assert.equal(d.modified, Date.UTC(2026, 11, 4, 2, 25) / 1000);
  } finally {
    globalThis.fetch = real;
  }
});

test('column entries without a string key are ignored; forecasts of 100 h or more stay blank', () => {
  const data = fixtureData();
  data.meta.columns = [{}, 5, 'x', { header: 'Gamma' }, null];
  data.rows.find((r) => r.sn === 93).dereg_eta_hours = 150;
  const html = screen(data, DEFAULT_VIEW);
  assert.ok(!html.includes('undefined') && !html.includes('Gamma'));
  assert.ok(!html.includes('150H'));
});
