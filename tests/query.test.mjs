import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFilter, commandLine, decodeState, encodeState, findColumn, parseFilter, sortRows } from '../public/js/query.js';
import { pipeline } from './helpers.mjs';

const sns = (rows) => rows.map((r) => r.sn);
const run = (p, q) => {
  const { predicates, errors } = parseFilter(q, p.columns);
  return { rows: sns(applyFilter(p.rows, predicates, p.ctx)).sort((a, b) => a - b), errors };
};

test('subnet numbers, lists and ranges', () => {
  const p = pipeline();
  assert.deepEqual(run(p, '93').rows, [93]);
  assert.deepEqual(run(p, '33,130').rows, [33, 130]);
  assert.deepEqual(run(p, '30-99').rows, [33, 40, 93]);
  assert.deepEqual(run(p, '').rows, [33, 40, 93, 130]);
});

test('comparisons use display units', () => {
  const p = pipeline();
  assert.deepEqual(run(p, 'price>10').rows, [93]); // 13.990 mτ/α
  assert.deepEqual(run(p, 'apy>=100').rows, [40, 130]);
  assert.deepEqual(run(p, 'kαin>1000').rows, [33, 93]); // label, thousands
  assert.deepEqual(run(p, 'tao_in<1000 sn!=130').rows, []);
  assert.deepEqual(run(p, 'yield_per_year%>400').rows, [130]); // data field name
});

test('flags and negation', () => {
  const p = pipeline();
  assert.deepEqual(run(p, 'skull').rows, [40, 130]);
  assert.deepEqual(run(p, '!skull').rows, [33, 93]);
  assert.deepEqual(run(p, 'immune').rows, [130]);
  assert.deepEqual(run(p, 'underwater').rows, [40, 130]);
  p.ctx.pinned.add(33);
  assert.deepEqual(run(p, 'pinned').rows, [33]);
});

test('bad terms are reported, not ignored silently', () => {
  const p = pipeline();
  const r = run(p, 'foo>1 bar apy>x');
  assert.deepEqual(r.errors, ['unknown column "foo"', 'unknown filter term "bar"', '"x" is not a number']);
});

test('findColumn by id, label or source key', () => {
  const p = pipeline();
  assert.equal(findColumn(p.columns, 'τ in').id, 'tao_in');
  assert.equal(findColumn(p.columns, 'eq_price').id, 'eq_price');
  assert.equal(findColumn(p.columns, 'nope'), null);
});

test('sort is stable, numeric, and puts missing values last both ways', () => {
  const rows = [{ sn: 1, _v: { x: 2 } }, { sn: 2, _v: { x: null } }, { sn: 3, _v: { x: 10 } }, { sn: 4, _v: { x: 2 } }];
  assert.deepEqual(sns(sortRows(rows, 'x', 'asc')), [1, 4, 3, 2]);
  assert.deepEqual(sns(sortRows(rows, 'x', 'desc')), [3, 1, 4, 2]);
  const p = pipeline();
  assert.deepEqual(sns(sortRows(p.rows, 'est_yield', 'desc')), [93, 33, 40, 130]);
});

test('URL state round-trips and omits defaults', () => {
  const defaults = { sort: { key: 'est_yield', dir: 'desc' }, hide: [] };
  assert.equal(encodeState({ sort: defaults.sort, q: '', hide: [] }, defaults), '');
  const s = encodeState({ sort: { key: 'tao_in', dir: 'asc' }, q: 'apy>100 !immune', hide: ['TH', 'phi'] }, defaults);
  assert.equal(s, '?sort=tao_in&dir=asc&q=apy%3E100+%21immune&hide=TH%2Cphi');
  assert.deepEqual(decodeState(s), { sort: { key: 'tao_in', dir: 'asc' }, q: 'apy>100 !immune', hide: ['TH', 'phi'], view: 'text' });
  assert.equal(encodeState({ sort: defaults.sort, q: '', hide: [], view: 'table' }, defaults), '?view=table');
  assert.equal(decodeState('?view=table').view, 'table');
  assert.equal(decodeState('?view=text').view, 'text'); // the default; old links still work
  assert.deepEqual(decodeState('', { key: 'price', dir: 'asc' }).sort, { key: 'price', dir: 'asc' });
});

test('command line reflects the sort', () => {
  const def = { key: 'est_yield', dir: 'desc' };
  assert.equal(commandLine(def, def, 'est_yield'), 'python tokenomics.py --step 20');
  assert.equal(commandLine({ key: 'tao_in', dir: 'desc' }, def, 'tao_in'), 'python tokenomics.py --step 20 --sort tao_in --reverse');
});

test('object prototype names are not flags, empty values are errors', () => {
  const p = pipeline();
  assert.deepEqual(run(p, '__proto__').errors, ['unknown filter term "__proto__"']);
  assert.deepEqual(run(p, 'constructor').errors, ['unknown filter term "constructor"']);
  assert.deepEqual(run(p, 'apy>').errors, ['"apy>" needs a number (no space after >)']);
});
