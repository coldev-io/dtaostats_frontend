// The frontend fed with the Python backend's output (tests/fixtures/backend):
// the classic page must come out complete, backend fields must win over the
// rules inferred from dtaostats.io, and nothing may be duplicated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../public/js/config.js';
import { deregInfo, inferredDeregRules } from '../public/js/derive.js';
import { summaryText } from '../public/js/view.js';
import { pipeline } from './helpers.mjs';

const backend = (opts) => pipeline({ dir: 'backend/', ...opts });

test('JSON and CSV of the backend merge into one snapshot', () => {
  const p = backend();
  assert.equal(p.notes.length, 0);
  assert.equal(p.meta.block, 9631063);
});

test('every classic column has data, including m.price and dereg', () => {
  const p = backend();
  assert.deepEqual(p.missing.map((c) => c.id), []);
  assert.match(p.row(1)._t.mprice, /^\d+\.\d{3} mτ\/α$/);
});

test('backend dereg fields decide the markers', () => {
  const p = backend();
  assert.deepEqual(inferredDeregRules(p.rows), []);
  const d7 = p.ctx.dereg.get(7);
  assert.equal(d7.marker, '💀');
  assert.equal(d7.markerTitle, `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${p.row(7).immune_days_left.toFixed(1)} days of immunity left)`);
  assert.equal(p.ctx.dereg.get(15).marker, '+'); // takeover_possible: false
  assert.equal(p.ctx.dereg.get(40).now, true); // top-level dereg_next
  assert.equal(p.row(40)._t.dereg, '💀 now');
  assert.equal(p.ctx.dereg.get(1).rank, p.row(1).dereg_rank);
});

test('with backend fields the markers come from the data, never from the fallback block', () => {
  const p = backend();
  const markers = (cfg) => p.rows.map((r) => deregInfo(p.rows, p.meta, cfg).get(r.sn).marker).join(',');
  const expected = p.rows.map((r) => (r.dereg_unfavorable ? '💀' : r.takeover_possible === false ? '+' : '')).join(',');
  assert.equal(markers(DEFAULTS), expected);
  assert.equal(markers({ ...DEFAULTS, unfavorableFromBlock: 0 }), expected); // every subnet "late"
  assert.equal(markers({ ...DEFAULTS, unfavorableFromBlock: null }), expected); // rule off
});

test('a backend field overrides the inferred rule', () => {
  const p = pipeline(); // the dtaostats.io snapshot: sn130 gets 💀 from the inferred block rule
  Object.assign(p.row(130), { dereg_unfavorable: false, takeover_possible: true });
  Object.assign(p.row(93), { takeover_possible: false });
  Object.assign(p.row(40), { dereg_unfavorable: true, immune: true, immune_days_left: 2.25 });
  const d = deregInfo(p.rows, { ...p.meta, dereg_next: 33 }, DEFAULTS);
  assert.equal(d.get(130).marker, '');
  assert.equal(d.get(93).marker, '+');
  assert.equal(d.get(40).markerTitle, 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (2.3 days of immunity left)');
  assert.equal(d.get(33).now, true);
});

test('the inferred rules remain the fallback for the original JSON', () => {
  const p = pipeline({ csv: false });
  assert.deepEqual(inferredDeregRules(p.rows), ['age', 'immunity', 'unfavorable', 'takeover', 'order']);
});

test('no JSON/CSV duplicates among the generic columns', () => {
  const p = backend();
  for (const k of p.unknown) assert.ok(!p.unknown.includes(`${k}%`), `${k} and ${k}%`);
  for (const k of ['yield_per_day', 'est_yield_per_4week', 'burnpct', 'age_days', 'dereg_unfavorable', 'moving_price']) {
    assert.ok(!p.unknown.includes(k), k);
  }
});

test('summary line with the backend totals', () => {
  const p = backend();
  const s = summaryText(p.meta, p.rows, p.rows);
  assert.match(s, /^block #9631063: τ in pools: [\d.]+ total, [\d.]+ locked \([\d.]+%\), emission 0\.500 τ\/block, root selling 0\.116 τ\/block, /);
  assert.match(s, /next dereg: SN 40$/);
  assert.ok(!/emission_per_day|_per_block/.test(s));
});

test('known backend fields get a description instead of the generic tooltip', () => {
  const p = backend();
  assert.equal(p.col('takeover_tao').title, 'takeover_tao: τ needed to buy the takeover α now');
  const undescribed = p.columns.filter((c) => c.group === 'generic' && /without a description/.test(c.title));
  assert.deepEqual(undescribed.map((c) => c.id), []);
});
