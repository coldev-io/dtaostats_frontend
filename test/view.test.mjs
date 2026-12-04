// The view's URL spelling: old sort pages, query flags, permalinks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queryOf, urlOf, viewFromUrl } from '../www/js/view.js';

const at = (url) => viewFromUrl(new URL(url, 'http://x'));

test('old sort page URLs select the sort and direction', () => {
  assert.deepEqual([at('/priced.html').sort, at('/priced.html').dir], ['price', 'd']);
  assert.deepEqual([at('/est_yieldu.html').sort, at('/est_yieldu.html').dir], ['est_yield', 'u']);
  assert.deepEqual([at('/').sort, at('/').dir], ['est_yield', 'u']);
});

test('query flags round-trip through the permalink', () => {
  const v = at('/tao_ind.html?grep=9%7C64&pin=64,3&narrow=1');
  assert.deepEqual(v, { sort: 'tao_in', dir: 'd', grep: '9|64', pins: [64, 3], narrow: true });
  assert.equal(urlOf(v), '/tao_ind.html?grep=9%7C64&pin=64%2C3&narrow=1');
  assert.deepEqual(at(urlOf(v)), v);
  assert.equal(urlOf(at('/')), '/');
  assert.equal(queryOf(at('/'), true), '?narrow=0');
});

test('garbage in the URL does not break the view', () => {
  const v = at('/?pin=x,,7&dir=zz');
  assert.deepEqual(v.pins, [7]);
  assert.equal(v.dir, 'zz');                                // order() treats it as descending
});
