// Renders the fixture data (dtaostats.json + .csv from block 9632198) and compares every row
// with the live page saved at the same block (test/fixtures/index.html).
// Run: node --test test/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { normalise, parseCsv } from '../public/data.js';
import { renderRow, renderFooter } from '../public/format.js';
import { renderHeader, sortRows, sortFor, DEFAULT_SORT } from '../public/columns.js';
import { renderPage } from '../public/page.js';

const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const live = fx('index.html');
const data = normalise(JSON.parse(fx('dtaostats.json')), fx('dtaostats.csv'));

const liveRows = new Map([...live.matchAll(/<i id="sn(\d+)" class="">(.*?)<\/i>/g)].map((m) => [Number(m[1]), m[0]]));

// Neither published file has the moving price or dereg rank yet, so those two spots are
// blanked on both sides before comparing. Markers are compared in full.
function blankUnknown(html) {
  return html.replace(/(mτ\/α<\/a>) *\S+ mτ\/α (.{3})/, '$1 MPRICE DRG');
}

test('every live subnet is in the data', () => {
  assert.equal(data.rows.length, liveRows.size);
  assert.equal(data.block, 9632198);
});

test('rows match the live page character for character (apart from m.price and dereg)', () => {
  const bad = [];
  for (const r of data.rows) {
    const ours = blankUnknown(renderRow(r));
    const theirs = blankUnknown(liveRows.get(r.sn));
    if (ours !== theirs) bad.push(`sn${r.sn}\n ours:   ${ours}\n theirs: ${theirs}`);
  }
  assert.deepEqual(bad, []);
});

test('header matches the live page', () => {
  const m = live.match(/tokenomics\.py --step 20<\/span>\n(.*)\n/);
  assert.equal(renderHeader(), m[1]);
});

test('front page order matches the live page', () => {
  const liveOrder = [...liveRows.keys()];
  const ours = sortRows(data.rows, DEFAULT_SORT).map((r) => r.sn);
  // Rows tied to the shown precision may swap; compare the shown values instead of ids.
  const shown = (sn) => data.rows.find((r) => r.sn === sn).est_yield.toFixed(1);
  assert.deepEqual(ours.map(shown), liveOrder.map(shown));
});

test('footer totals match the live page', () => {
  const m = live.match(/<b>block #\d+: τ in pools: ([\d.]+) total, ([\d.]+) locked \(([\d.]+)%\)/);
  const ours = renderFooter(data.block, data.rows, null);
  assert.match(ours, new RegExp(`τ in pools: ${m[1]} total, ${m[2]} locked \\(${m[3]}%\\)`));
});

test('sort pages resolve', () => {
  assert.deepEqual(sortFor('tao_ind'), { key: 'tao_in', dir: 'desc' });
  assert.deepEqual(sortFor('nope'), DEFAULT_SORT);
});

test('every sort page matches the live page order', () => {
  // test/fixtures/pages/*.html were saved from dtaostats.io a few minutes after index.html,
  // so values can move slightly; compare the shown sort value, not subnet ids.
  const dir = new URL('./fixtures/pages/', import.meta.url);
  const shownBy = {
    sn: (r) => r.sn, price: (r) => (r.price * 1000).toFixed(3), low_price: (r) => (r.low_price * 1000).toFixed(1),
    tao_in: (r) => r.tao_in.toFixed(0), alpha_in: (r) => (r.alpha_in / 1000).toFixed(0), alpha_burned: (r) => (r.alpha_burned / 1000).toFixed(0),
    tao_locked: (r) => r.tao_locked.toFixed(0), root_prop: (r) => r.root_prop.toFixed(2), miner_burn: (r) => r.miner_burn.toFixed(0),
  };
  for (const [page, key] of [['snd', 'sn'], ['tao_ind', 'tao_in'], ['alpha_ind', 'alpha_in'], ['alpha_burnedd', 'alpha_burned'], ['tao_lockedd', 'tao_locked'], ['root_propd', 'root_prop'], ['miner_burnd', 'miner_burn']]) {
    const html = readFileSync(new URL(`${page}.html`, dir), 'utf8');
    const liveOrder = [...html.matchAll(/<i id="sn(\d+)"/g)].map((m) => Number(m[1]));
    const bySn = new Map(data.rows.map((r) => [r.sn, r]));
    const ours = sortRows(data.rows, sortFor(page)).map((r) => shownBy[key](r));
    assert.deepEqual(ours, liveOrder.map((sn) => shownBy[key](bySn.get(sn))), page);
  }
});

test('all 21 saved sort pages: same order as live, allowing for minutes of drift', () => {
  // The pages were saved one by one after index.html, so a few neighbours swap as prices
  // move. Our order must agree with the live order on at least 97% of adjacent pairs.
  const dir = new URL('./fixtures/pages/', import.meta.url);
  const pages = readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5));
  assert.equal(pages.length, 21);
  for (const page of pages) {
    const html = readFileSync(new URL(`${page}.html`, dir), 'utf8');
    const live = [...html.matchAll(/<i id="sn(\d+)"/g)].map((m) => Number(m[1]));
    const sort = sortFor(page);
    if (sort.key === 'moving_price') continue; // not in the data; covered by the fallback test
    const rank = new Map(sortRows(data.rows, sort).map((r, i) => [r.sn, i]));
    const val = (sn) => { const r = data.rows.find((x) => x.sn === sn); return sort.key === 'alpha_ratio' ? r.alpha_in / r.alpha_held : r[sort.key]; };
    // Live puts tied rows (e.g. the 81 subnets with zero dereg excess) in no fixed order,
    // so a tied pair counts as agreeing.
    const pairs = live.slice(1).map((sn, i) => val(live[i]) === val(sn) || rank.get(live[i]) < rank.get(sn));
    const agree = pairs.filter(Boolean).length / pairs.length;
    assert.ok(agree >= 0.97, `${page}: ${(agree * 100).toFixed(1)}% of adjacent pairs agree`);
  }
});

test('a page whose column has no data falls back to the front-page order, with a note', () => {
  assert.equal(sortRows(data.rows, sortFor('mpriced')).length, data.rows.length);
  assert.match(renderPage(data, sortFor('mpriced'), data.time), /<span># m\.price is not in the data yet, showing the default order<\/span>/);
});

test('data values cannot inject HTML', () => {
  const r = { ...data.rows[0], dereg: '<s>', marker: { symbol: '<b>', title: '"><script>' } };
  const html = renderRow(r);
  assert.doesNotMatch(html, /<s>|<b>|<script>/);
});

test('page has date line, header, rows, footer and disclaimer in order', () => {
  const html = renderPage(data, DEFAULT_SORT, data.time);
  assert.match(html, /date --utc<\/span>\n<b>Wed Dec  2 05:50:39 AM UTC 2026<\/b>\n/);
  const idx = ['tokenomics.py', 'title="subnet number"', '<i id="sn93"', '<b>block #9632198', 'DISCLAIMER'].map((s) => html.indexOf(s));
  assert.deepEqual([...idx].sort((a, b) => a - b), idx);
});

test('dereg markers render like the live page', () => {
  const r = { ...data.rows.find((x) => x.sn === 40), marker: { symbol: '💀', title: 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (not immune)' }, dereg: 'now' };
  assert.match(renderRow(r), /> 40<\/a><u title="UNFAVORABLE DEREG LOGIC - DO NOT TOUCH \(not immune\)">💀<\/u><a href="https:/);
  assert.match(renderRow(r), /mτ\/α now {4}0\.5 mτ\/α/);
  const p = { ...data.rows.find((x) => x.sn === 69), marker: { symbol: '+', title: '207.5 days old, not ready for takeover' } };
  assert.match(renderRow(p), /> 69<\/a><u title="207\.5 days old, not ready for takeover">\+<\/u>&nbsp;<a href=/);
});

test('CSV parser keeps all columns', () => {
  const rows = parseCsv(fx('dtaostats.csv'));
  assert.equal(Object.keys(rows[0]).length, 48);
});

test('JSON alone still renders a row', () => {
  const only = normalise(JSON.parse(fx('dtaostats.json')), null);
  assert.ok(only.rows.length > 100);
  assert.match(renderRow(only.rows[0]), /^<i id="sn\d+" class="">/);
});
