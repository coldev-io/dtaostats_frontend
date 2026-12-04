import test from 'node:test';
import assert from 'node:assert/strict';
import { run, HELP } from '../www/js/tty.js';
import { makeFilter } from '../www/js/filter.js';

const start = { view: { key: 'est_yield', suffix: 'u' }, grep: '', watch: 60, cols: null, pins: [] };

test('sort picks the page of that column and direction', () => {
  assert.deepEqual(run('sort price', start).state.view, { key: 'price', suffix: 'd' });
  assert.deepEqual(run('sort price desc', start).state.view, { key: 'price', suffix: 'u' });
  assert.deepEqual(run('sort tao_in', start).state.view, { key: 'tao_in', suffix: 'd' }); // tao_in starts high
  assert.deepEqual(run('sort tao_in asc', start).state.view, { key: 'tao_in', suffix: 'u' });
  assert.deepEqual(run('sort priceu.html', start).state.view, { key: 'price', suffix: 'd' });
  assert.match(run('sort', start).out[0], /^columns: sn price mprice/);
  assert.match(run('sort bogus', start).out[0], /no such column/);
  assert.match(run('sort price up', start).out[0], /asc or desc/);
});

test('grep sets and clears the filter, and refuses a bad expression', () => {
  assert.equal(run('grep 1-10 72', start).state.grep, '1-10 72');
  assert.equal(run('grep', { ...start, grep: 'x' }).state.grep, '');
  const bad = run('grep (', start);
  assert.equal(bad.state.grep, '');
  assert.match(bad.out[0], /^grep: /);
});

test('watch, refresh, stat, ls, clear, help and unknown commands', () => {
  assert.equal(run('watch 30', start).state.watch, 30);
  assert.equal(run('watch off', start).state.watch, 0);
  assert.match(run('watch 2', start).out[0], /10 or more/);
  assert.equal(run('refresh', start).refresh, true);
  assert.deepEqual(run('stat', start, { stat: () => ['x'] }).out, ['x']);
  assert.match(run('ls', start).out[0], /snd\.html  snu\.html  priced\.html/);
  const c = run('clear', { ...start, grep: '1', view: { key: 'sn', suffix: 'd' }, cols: ['sn'], pins: [1] });
  assert.deepEqual([c.clear, c.state.grep, c.state.view, c.state.cols, c.state.pins], [true, '', { key: 'est_yield', suffix: 'u' }, null, []]);
  assert.equal(run('help', start).out, HELP);
  assert.match(run('rm -rf /', start).out[0], /bash: rm: command not found/);
  assert.deepEqual(run('   ', start).out, []);
});

test('grep patterns: subnet numbers and ranges, or a regular expression on the line', () => {
  const f = makeFilter('1-3 sn72, 9');
  assert.deepEqual([1, 2, 3, 4, 9, 72].map((sn) => f({ sn }, '')), [true, true, true, false, true, true]);
  const g = makeFilter('💀|now');
  assert.equal(g({ sn: 1 }, ' 40💀1.380 mτ/α'), true);
  assert.equal(g({ sn: 1 }, ' 41  1.380 mτ/α'), false);
  assert.equal(makeFilter('  '), null);
  assert.throws(() => makeFilter('['), SyntaxError);
});

test('cols: list, choose, add and remove, all', () => {
  assert.match(run('cols', start).out[0], /^groups \(\* shown\): \*sn \*price \*mprice/);
  assert.deepEqual(run('cols est_yield sn', start).state.cols, ['sn', 'est_yield']); // in line order
  assert.deepEqual(run('cols +apy', { ...start, cols: ['sn'] }).state.cols, ['sn', 'apy']);
  assert.equal(run('cols -apy', start).state.cols.includes('apy'), false);
  assert.equal(run('cols +apy', { ...start, cols: run('cols -apy', start).state.cols }).state.cols, null); // all again
  assert.equal(run('cols all', { ...start, cols: ['sn'] }).state.cols, null);
  assert.match(run('cols nope', start).out[0], /no such group/);
  assert.match(run('cols -sn', { ...start, cols: ['sn'] }).out[0], /nothing to show/);
});

test('pin, unpin and show', () => {
  assert.deepEqual(run('pin 72 sn93', start).state.pins, [72, 93]);
  assert.deepEqual(run('pin 72', { ...start, pins: [72, 1] }).state.pins, [1, 72]);
  assert.match(run('pin', { ...start, pins: [5] }).out[0], /pinned: 5/);
  assert.deepEqual(run('unpin 1', { ...start, pins: [72, 1] }).state.pins, [72]);
  assert.deepEqual(run('unpin', { ...start, pins: [72, 1] }).state.pins, []);
  assert.deepEqual(run('show sn7', start, { show: (sn) => [`about ${sn}`] }).out, ['about 7']);
  assert.match(run('show', start).out[0], /which subnet/);
});
