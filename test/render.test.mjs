// Renders the fixture data (dtaostats.json + .csv from block 9632198) and compares every row
// with the live page saved at the same block (test/fixtures/index.html).
// Run: node --test test/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { normalise, parseCsv } from '../public/data.js';
import { renderRow, renderFooter } from '../public/format.js';
import { COLUMNS, renderHeader, sortRows, sortFor, DEFAULT_SORT, describeSort } from '../public/columns.js';
import { renderPage, renderError } from '../public/page.js';

const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const live = fx('index.html');
const data = normalise(JSON.parse(fx('dtaostats.json')), fx('dtaostats.csv'));

const liveRows = new Map([...live.matchAll(/<i id="sn(\d+)" class="">(.*?)<\/i>/g)].map((m) => [Number(m[1]), m[0]]));

// What a sighted reader sees: tags and screen-reader-only text removed.
const shown = (html) => html.replace(/<span class="sr-only">.*?<\/span>/g, '').replace(/<[^>]+>/g, '');
// Tooltips in order, with repeats next to each other merged (a tooltip now sits on both
// cells it explains).
const titles = (html) => [...html.matchAll(/title="([^"]*)"/g)].map((m) => m[1]).filter((x, i, a) => x !== a[i - 1]);

// The live dtaostats.io files have no moving price or dereg rank, so those two spots are
// blanked on both sides before comparing. Markers are compared in full.
function blankUnknown(html) {
  return shown(html).replace(/(mτ\/α) +\S+ mτ\/α (.{3})/, '$1 MPRICE DRG');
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
    const [ot, tt] = [titles(renderRow(r)), titles(liveRows.get(r.sn))];
    if (ot.join('|') !== tt.join('|')) bad.push(`sn${r.sn} tooltips\n ours:   ${ot}\n theirs: ${tt}`);
  }
  assert.deepEqual(bad, []);
});

test('header matches the live page', () => {
  const m = live.match(/tokenomics\.py --step 20<\/span>\n(.*)\n/);
  assert.equal(shown(renderHeader()), shown(m[1]));
  assert.deepEqual(titles(renderHeader()), titles(m[1]));
  assert.deepEqual([...renderHeader().matchAll(/href="([^"]+)"/g)].map((x) => x[1]), [...m[1].matchAll(/href="([^"]+)"/g)].map((x) => x[1]));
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
  assert.match(renderPage(data, sortFor('mpriced'), data.time), /<span role="note"># m\.price is not in the data yet, showing the default order<\/span>/);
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

test('dereg markers render like the live page, and are read out', () => {
  const r = { ...data.rows.find((x) => x.sn === 40), marker: { symbol: '💀', title: 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (not immune)' }, dereg: 'now' };
  const html = renderRow(r);
  assert.match(shown(html), /^ 40💀[0-9]/);
  assert.match(html, /<u aria-hidden="true" title="UNFAVORABLE DEREG LOGIC - DO NOT TOUCH \(not immune\)">💀<\/u><span class="sr-only">, UNFAVORABLE DEREG LOGIC - DO NOT TOUCH \(not immune\)<\/span>/);
  assert.match(shown(html), /mτ\/α now {4}0\.5 mτ\/α/);
  const p = { ...data.rows.find((x) => x.sn === 69), marker: { symbol: '+', title: '207.5 days old, not ready for takeover' } };
  assert.match(renderRow(p).replace(/&nbsp;/g, ' '), /^<i id="sn69"[^>]*><span role="cell"><a href="#sn69"> 69<\/a><u aria-hidden="true" title="207\.5 days old, not ready for takeover">\+<\/u><span class="sr-only">[^<]*<\/span> <\/span>/);
});

test('header and every row have the same 23 columns for screen readers', () => {
  assert.equal(renderHeader().match(/role="columnheader"/g).length, 23);
  for (const r of data.rows) assert.equal(renderRow(r).match(/role="cell"/g).length, 23, `sn${r.sn}`);
});

test('page has a main landmark, a heading, a skip link and a pause button', () => {
  const html = renderPage(data, sortFor('tao_ind'), data.time, { title: 'dtaostats: subnets sorted by τ in, highest first' });
  assert.match(html, /<a class="skip" href="#rows">/);
  assert.match(html, /<span id="rows" tabindex="-1" role="table"/);
  assert.match(html, /<main id="main"><h1 class="sr-only">dtaostats: subnets sorted by τ in, highest first<\/h1><span id="rows" tabindex="-1" role="table" aria-label="dtaostats: subnets sorted by τ in, highest first">/);
  assert.match(html, /<button type="button" class="refresh" aria-pressed="false">pause auto-refresh<\/button>/);
  assert.match(renderPage(data, DEFAULT_SORT, data.time, { paused: true }), /aria-pressed="true">resume auto-refresh/);
  assert.match(html, /<i class="disclaimer"/);
});

test('sort descriptions for the page title', () => {
  assert.equal(describeSort('tao_ind'), 'sorted by τ in, highest first');
  assert.equal(describeSort('index'), 'sorted by 4w est, highest first');
  assert.equal(describeSort('snd'), 'sorted by SN, lowest first');
});

test('error message is announced', () => {
  assert.match(renderError('could not load data'), /role="alert"/);
});

test('a JSON and CSV pair made by the Part 2 backend fills in every column', () => {
  // test/fixtures/backend/ was written by dtaostats_python from its block 9,632,198 snapshot.
  const b = normalise(JSON.parse(fx('backend/dtaostats.json')), fx('backend/dtaostats.csv'));
  assert.equal(b.block, 9632198);
  assert.equal(b.rows.length, 128);
  assert.ok(b.rows.every((r) => Number.isFinite(r.moving_price)), 'moving price on every row');
  assert.deepEqual(b.rows.filter((r) => r.dereg).map((r) => [r.sn, r.dereg]), [[40, 'now']]);
  assert.equal(b.rows.filter((r) => r.marker).length, 39);
  const page = renderPage(b, sortFor('mpriced'), b.time);
  assert.doesNotMatch(page, /not in the data yet/);
  assert.doesNotMatch(shown(page), /NaN|undefined/);
  assert.match(renderFooter(b.block, b.rows, b.totals), /emission [\d.]+ τ\/block, root selling [\d.]+ τ\/block, [\d.]+ τ\/block burned \(as alpha\)/);
});

test('CSV parser keeps all columns', () => {
  const rows = parseCsv(fx('dtaostats.csv'));
  assert.equal(Object.keys(rows[0]).length, 48);
});

test('JSON alone still renders a row', () => {
  const only = normalise(JSON.parse(fx('dtaostats.json')), null);
  assert.ok(only.rows.length > 100);
  assert.match(renderRow(only.rows[0]), /^<i id="sn\d+" class="" role="row">/);
});

test('phones: viewport tag, touch-only rules, and column help for every column', () => {
  const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(index, /<meta name="viewport" content="width=device-width, initial-scale=1" \/>/);
  assert.doesNotMatch(index, /user-scalable|maximum-scale/);
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(hover: none\) and \(pointer: coarse\)/);
  // Outside the touch rules the help stays hidden, so the desktop page is unchanged.
  const desktopCss = css.slice(0, css.indexOf('@media (hover: none)'));
  assert.match(desktopCss, /\.colhelp \{\s*display: none;/);
  assert.doesNotMatch(css, /(html|body)\s*\{[^}]*overflow-x:\s*hidden/);
  const b = normalise(JSON.parse(fx('backend/dtaostats.json')), fx('backend/dtaostats.csv'));
  const page = renderPage(b, DEFAULT_SORT, b.time);
  // The help sits on the table's own line, so the desktop text gains no line.
  assert.match(page, /<\/main><details class="colhelp">/);
  assert.equal(page.match(/<dt>/g).length, COLUMNS.length);
});
