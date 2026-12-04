'use strict';
// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = require('../public/app.js');
const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

function loadConfig() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'config.js'), 'utf8'), sandbox);
  return sandbox.window.DTAOSTATS_CONFIG;
}
const cfg = loadConfig();

// Visible text of an HTML fragment, as the browser shows it.
const text = html => html.replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// The classic page (fixtures/page.html) was captured at the same block as the
// fixture CSV and JSON. Split it into header, rows (by subnet) and summary.
function classicPage(name) {
  const html = fixture(name);
  const header = /tokenomics\.py --step 20<\/span>\n(.*)\n/.exec(html)[1];
  const rows = [...html.matchAll(/<i id="sn(\d+)" class="[^"]*">(.*?)<\/i>\n/g)].map(m => ({ sn: Number(m[1]), html: m[2] }));
  const summary = /<b>(block #.*?)<\/b>/.exec(html)[1];
  return { header, rows, summary };
}
const titles = html => [...html.matchAll(/title="([^"]*)"/g)].map(m => m[1]);

function fixtureModel({ withMovingPrice = true } = {}) {
  const model = app.buildModel(JSON.parse(fixture('dtaostats.json')), app.parseCSV(fixture('dtaostats.csv')));
  if (withMovingPrice) {
    // The moving price is in neither file; take it from the page (3 decimals in mτ/α).
    const page = classicPage('page.html');
    for (const r of page.rows) {
      const m = /<\/a>\s*([\d.]+) mτ\/α/.exec(r.html);
      model.subnets.find(s => s.sn === r.sn).moving_price = Number(m[1]) / 1e3;
    }
  }
  return model;
}

function renderedRows(html) {
  const m = /^<div class="thead">(.*?)<\/div>(.*)$/s.exec(html);
  const lines = m[2].split('\n');
  return { header: m[1], rows: lines.slice(0, -1).filter(Boolean), summary: lines[lines.length - 1] };
}

test('every row matches the classic page character for character', () => {
  const page = classicPage('page.html');
  const out = renderedRows(app.render(fixtureModel(), cfg));
  assert.equal(out.rows.length, page.rows.length);
  out.rows.forEach((row, i) => assert.equal(text(row), text(page.rows[i].html), `row ${i} (sn${page.rows[i].sn})`));
});

// Equal, except that a number may differ by one unit in its last digit: the
// classic page computes some tooltips from internal values with slightly more
// precision than the CSV has, which can tip a rounding tie (sn9: 9848.2 vs 9848.3).
function sameText(actual, expected) {
  const num = /-?\d+(?:\.\d+)?/g;
  if (actual.replace(num, '#') !== expected.replace(num, '#')) return false;
  const a = actual.match(num) || [], e = expected.match(num) || [];
  return a.every((x, i) => {
    const unit = 10 ** -((e[i].split('.')[1] || '').length);
    return Math.abs(Number(x) - Number(e[i])) <= unit * 1.000001;
  });
}

test('tooltips match the classic page', () => {
  const page = classicPage('page.html');
  const out = renderedRows(app.render(fixtureModel(), cfg));
  out.rows.forEach((row, i) => {
    const a = titles(row), e = titles(page.rows[i].html);
    assert.equal(a.length, e.length, `sn${page.rows[i].sn}`);
    a.forEach((t, j) => assert.ok(sameText(t, e[j]), `sn${page.rows[i].sn}: ${t} != ${e[j]}`));
  });
});

test('header has the classic labels and titles', () => {
  // Same labels and tooltips; the spacing differs on purpose: each label sits over its column.
  const page = classicPage('page.html');
  const out = renderedRows(app.render(fixtureModel(), cfg));
  const words = html => text(html).replace(/\s+/g, '');
  assert.equal(words(out.header), words(page.header));
  assert.deepEqual([...new Set(titles(out.header))], titles(page.header));
});

test('every heading is exactly as wide as its column', () => {
  const model = fixtureModel();
  const ctx = { ...cfg, block: model.block };
  for (const c of app.COLUMNS) {
    assert.equal(c.head.reduce((t, l) => t + l.w, 0), c.width, `${c.id}: heading width`);
    for (const l of c.head) assert.ok(l.text.length <= l.w, `${c.id}: label ${l.text} fits`);
    if (!c.width) continue;
    for (const s of model.subnets) assert.ok(text(c.cell(s, ctx)).length <= c.width, `${c.id}: sn${s.sn} cell fits`);
  }
});

test('heading labels end where their column ends (plain-text check)', () => {
  // With every cell at full width (sn51: 109.398 mτ/α), the header text and the row
  // line up character for character: each label ends on a character of its column.
  const out = renderedRows(app.render(fixtureModel(), cfg));
  const head = text(out.header);
  const row = text(out.rows.find(r => r.includes('id="sn51"')));
  assert.equal(head.length, row.length);
  let x = 0;
  for (const c of app.COLUMNS) {
    for (const l of c.head) {
      const end = l.left ? x + l.text.length - 1 : x + l.w - 1;
      if (l.text && l.text !== 'dereg') { // dereg: blank in every row but the candidate's
        assert.equal(head.slice(end - l.text.length + 1, end + 1), l.text, `label ${l.text} position`);
        assert.notEqual(row[end], ' ', `label "${l.text}" ends over a blank`);
      }
      x += l.w;
    }
  }
  assert.equal(x, head.length);
});

test('summary line totals match the classic page', () => {
  const page = classicPage('page.html');
  const out = renderedRows(app.render(fixtureModel(), cfg));
  assert.ok(page.summary.startsWith(text(out.summary)), text(out.summary));
});

test('summary line shows optional per-block values when the JSON has them', () => {
  const json = JSON.parse(fixture('dtaostats.json'));
  Object.assign(json, { emission: 0.5, root_selling: 0.131, alpha_burn: 0.088, locked_increase: 0.126 });
  const out = renderedRows(app.render(app.buildModel(json, app.parseCSV(fixture('dtaostats.csv'))), cfg));
  assert.equal(text(out.summary), classicPage('page.html').summary);
});

test('sorting reproduces the classic sort pages', () => {
  const model = fixtureModel();
  const order = html => renderedRows(html).rows.map(r => Number(/id="sn(\d+)"/.exec(r)[1]));
  assert.deepEqual(order(app.render(model, cfg)), classicPage('page.html').rows.map(r => r.sn), 'default: 4w est descending');
  assert.deepEqual(order(app.render(model, cfg, { sort: app.parseSort('priced') })), classicPage('page_priced.html').rows.map(r => r.sn), 'priced');
  const bySn = order(app.render(model, cfg, { sort: app.parseSort('snd') }));
  assert.deepEqual(bySn, [...bySn].sort((a, b) => a - b));
  assert.deepEqual(order(app.render(model, cfg, { sort: app.parseSort('snu') })), [...bySn].reverse());
});

test('header links toggle the active column and default the others', () => {
  const head = sort => renderedRows(app.render(fixtureModel(), cfg, { sort: app.parseSort(sort) })).header;
  assert.match(head('priced'), /href="\?priceu"/);
  assert.match(head('priced'), /href="\?snd"/);
  assert.match(head('priceu'), /href="\?priced"/);
  assert.match(head(''), /href="\?est_yieldd"/);
});

test('unknown sort names fall back to the default view', () => {
  assert.deepEqual(app.parseSort('nonsense'), app.parseSort(''));
  assert.deepEqual(app.parseSort('index'), app.parseSort(''));
  assert.deepEqual(app.parseSort('tao_in'), { id: 'tao_in', variant: 'd' });
});

test('dereg candidate is the lowest moving price among non-immune subnets', () => {
  const html = app.render(fixtureModel(), cfg);
  const flagged = renderedRows(html).rows.filter(r => / now /.test(text(r))).map(r => /id="sn(\d+)"/.exec(r)[1]);
  assert.deepEqual(flagged, ['40']);
});

test('without a moving price the m.price and dereg columns are left out', () => {
  const out = renderedRows(app.render(fixtureModel({ withMovingPrice: false }), cfg));
  assert.doesNotMatch(text(out.header), /m\.price|dereg/);
  const page = classicPage('page.html').rows[0];
  // Same row as the classic page minus the 16 characters of m.price + dereg.
  const classic = text(page.html);
  const cut = classic.indexOf(' mτ/α') + 5;
  assert.equal(text(out.rows[0]), classic.slice(0, cut) + classic.slice(cut + 16));
});

test('JSON alone renders, with the columns it cannot fill left out', () => {
  const model = app.buildModel(JSON.parse(fixture('dtaostats.json')), null);
  assert.equal(model.block, 9645305);
  assert.equal(model.subnets.length, 131);
  const sn86 = model.subnets.find(s => s.sn === 86);
  assert.ok(Math.abs(sn86.eq_price - 0.0010416138214732367) < 1e-12, 'eq_price derived from the pool');
  const out = renderedRows(app.render(model, cfg));
  assert.doesNotMatch(text(out.header), /DPY|pricedrop|4w yld/);
  assert.match(text(out.header), /4w est/);
  assert.equal(out.rows.length, 131);
});

test('CSV alone renders without block information', () => {
  const model = app.buildModel(null, app.parseCSV(fixture('dtaostats.csv')));
  assert.equal(model.subnets.length, 131);
  assert.match(text(app.render(model, cfg)), /block #\?:/);
});

test('backend output with a subnets list and missing values', () => {
  const model = app.buildModel({ block: 10, time: 0, subnets: [{ netuid: 3, price: 0.002, tao_in: 'nan', alpha_in: null }, { netuid: 4, price: 0.001 }] }, null);
  assert.deepEqual(model.subnets.map(s => s.sn), [3, 4]);
  const out = text(app.render(model, cfg, { sort: app.parseSort('tao_in') }));
  assert.match(out, /nan/);
  assert.match(out, /^ {2}4 {2}1\.000 mτ\/α {8}-$/m);
});

test('filter limits the rows to the given subnet numbers', () => {
  const out = renderedRows(app.render(fixtureModel(), cfg, { filter: app.parseFilter('64, 1 93') }));
  assert.deepEqual(out.rows.map(r => /id="sn(\d+)"/.exec(r)[1]).sort(), ['1', '64', '93']);
  assert.equal(app.parseFilter('  '), null);
});

test('CSV parser handles quotes, CRLF and blank lines', () => {
  const rows = app.parseCSV('\uFEFFsn,name\r\n1,"a, ""b"""\r\n\r\n2,c');
  assert.deepEqual(rows, [{ sn: '1', name: 'a, "b"' }, { sn: '2', name: 'c' }]);
});

test('values are escaped', () => {
  const html = app.render(app.buildModel({ block: 1, subnets: [{ netuid: 1, price: 1 }] }, null), { ...cfg, chartUrl: 'x"><script>{sn}' });
  assert.doesNotMatch(html, /<script>/);
});

test('date formatting follows date --utc', () => {
  assert.equal(app.formatDate(1796348029.9260795), 'Fri Dec  4 01:33:49 AM UTC 2026');
  assert.equal(app.formatDate(0), 'Thu Jan  1 12:00:00 AM UTC 1970');
});

test('invalid subnet entries are skipped, the rest still renders', () => {
  const model = app.buildModel({ block: 1, subnets: [null, 7, { netuid: 1, price: 0.001 }] }, [null, { sn: '2', price: '0.002' }]);
  assert.deepEqual(model.subnets.map(s => s.sn).sort(), [1, 2]);
});

test('a subnet without a price is kept and shows a dash', () => {
  const model = app.buildModel({ block: 1, subnets: [{ netuid: 1, tao_in: 3 }, { netuid: 2, price: 0.001, tao_in: 4 }] }, null);
  assert.equal(model.subnets.length, 2);
  const row = renderedRows(app.render(model, cfg)).rows.find(r => r.includes('id="sn1"'));
  assert.equal(text(row), '  1  - mτ/α      3.0');
});

test('grouped columns appear with whichever of their values is present', () => {
  const head = r => text(renderedRows(app.render(app.buildModel({ block: 1, subnets: [{ netuid: 1, price: 0.001, ...r }] }, null), cfg)).header);
  assert.match(head({ alpha_burned_pct: 25 }), /kαbrnd burn%/);
  assert.match(head({ liq_ratio: 50 }), /liq price +ratio/);
  assert.match(head({ yield_day: 0.1 }), /DPY/);
  const row = text(renderedRows(app.render(app.buildModel({ block: 1, subnets: [{ netuid: 1, price: 0.001, alpha_burned_pct: 25 }] }, null), cfg)).rows[0]);
  assert.match(row, /-=25\.0%/);
});

test('totals the data does not have are shown as missing, not zero', () => {
  const summary = text(renderedRows(app.render(app.buildModel({ block: 5, subnets: [{ netuid: 1, price: 0.001 }] }, null), cfg)).summary);
  assert.equal(summary, 'block #5: τ in pools: - total, - locked (-%)');
});

test('a filter without matches says so', () => {
  const out = text(app.render(fixtureModel(), cfg, { filter: app.parseFilter('999') }));
  assert.match(out, /no subnet 999/);
});
