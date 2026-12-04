// The prompt's commands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../www/js/commands.js';
import { command, DEFAULT_VIEW } from '../www/js/render.js';

const v0 = { ...DEFAULT_VIEW, pins: [] };

test('sort picks the live page direction and toggles on repeat', () => {
  let { view } = run(v0, 'sort price');
  assert.deepEqual([view.sort, view.dir], ['price', 'd']);          // priced.html: ascending
  ({ view } = run(view, 'sort price'));
  assert.equal(view.dir, 'u');
  ({ view } = run(v0, 'sort tao_in --asc'));
  assert.equal(view.dir, 'u');                                       // tao_ind.html is descending
  assert.match(run(v0, 'sort nope').out[0], /unknown column/);
});

test('grep, pin and unpin', () => {
  let { view } = run(v0, "grep '^ *6[0-9]'");
  assert.equal(view.grep, '^ *6[0-9]');
  ({ view } = run(view, 'pin 64 3,1'));
  assert.deepEqual(view.pins, [64, 3, 1]);
  ({ view } = run(view, 'pin 3'));
  assert.deepEqual(view.pins, [64, 1]);
  assert.deepEqual(run(view, 'unpin').view.pins, []);
});

test('the page command line is itself a command: its flags round-trip', () => {
  const view = { sort: 'tao_in', dir: 'u', grep: '9', pins: [1, 64], narrow: true };
  assert.equal(command(view), "python tokenomics.py --step 20 --sort tao_in --asc --grep '9' --pin 1,64 --narrow");
  assert.deepEqual(run(v0, command(view)).view, view);
});

test('watch, refresh, help and unknown commands', () => {
  assert.equal(run(v0, 'watch 30').watch, 30);
  assert.equal(run(v0, 'watch off').watch, 0);
  assert.equal(run(v0, 'refresh').refresh, true);
  assert.match(run(v0, 'help eqprice').out[1], /alpha_in \+ alpha_held/);
  assert.match(run(v0, 'ls').out[0], /bash: ls: command not found/);
});

test('unpin takes commas like pin; watch refuses intervals under 10 s; backend columns sort', () => {
  const pinned = run(v0, 'pin 1,64,3').view;
  assert.deepEqual(run(pinned, 'unpin 1,64').view.pins, [3]);
  assert.equal(run(v0, 'watch 0.01').watch, undefined);
  assert.equal(run(v0, 'watch 10').watch, 10);
  const extra = [{ id: 'g', sort: 'g', head: ['γ', '_'], title: 'gamma', formula: 'from the backend' }];
  assert.equal(run(v0, 'sort g', extra).view.sort, 'g');
  assert.deepEqual(run(v0, 'help g', extra).out, ['γ: gamma', '  from the backend']);
});

test('the command line of a backend-column sort runs back to the same view', () => {
  const extra = [{ id: 'g', sort: 'g', head: ['γ', '_'], title: 'gamma', formula: '' }];
  const v = run(v0, 'sort g --asc', extra).view;
  assert.deepEqual(run(v0, command(v), extra).view, v);
});
