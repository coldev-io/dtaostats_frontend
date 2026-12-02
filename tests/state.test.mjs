import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../public/js/config.js';
import { loadSnapshot } from '../public/js/data.js';
import { nextDelay } from '../public/js/refresher.js';
import { initialState, loadPins, presetHidden, savePins, urlFor } from '../public/js/state.js';
import { fixture, pipeline } from './helpers.mjs';

test('refresh delay: base interval, backoff on failures capped at 10 minutes', () => {
  assert.equal(nextDelay(60, 0), 60);
  assert.equal(nextDelay(60, 1), 120);
  assert.equal(nextDelay(60, 3), 480);
  assert.equal(nextDelay(60, 9), 600);
  assert.equal(nextDelay(3600, 2), 3600); // a long interval is not shortened
  assert.equal(nextDelay(1, 0), 5); // never hammer
});

test('presets: classic is the dtaostats.io page, all hides nothing', () => {
  const p = pipeline();
  const hidden = presetHidden(p.columns, 'classic');
  assert.ok(hidden.includes('age') && hidden.includes('TH') && !hidden.includes('apy'));
  assert.deepEqual(presetHidden(p.columns, 'all'), []);
  assert.ok(!presetHidden(p.columns, 'compact').includes('est_yield'));
});

test('initial state from the URL, legacy page names and defaults', () => {
  const p = pipeline();
  const loc = (search, pathname = '/') => ({ search, pathname });
  const def = initialState(p.columns, DEFAULTS, loc(''), false);
  assert.deepEqual(def.state.sort, { key: 'est_yield', dir: 'desc' });
  assert.equal(def.state.hide, def.defaults.hide); // untouched defaults share the array
  assert.deepEqual(initialState(p.columns, DEFAULTS, loc('', '/apyu.html'), false).state.sort, { key: 'apy', dir: 'desc' });
  const bad = initialState(p.columns, DEFAULTS, loc('?sort=mprice'), false); // no moving price in these files
  assert.deepEqual(bad.state.sort, def.defaults.sort);
  assert.equal(bad.warnings.length, 1);
  const phone = initialState(p.columns, DEFAULTS, loc(''), true);
  assert.ok(phone.defaults.hide.includes('eq_price'));
});

test('urlFor drops defaults and legacy page names', () => {
  const p = pipeline();
  const { defaults, state } = initialState(p.columns, DEFAULTS, { search: '', pathname: '/' }, false);
  assert.equal(urlFor(state, defaults, { pathname: '/priced.html', hash: '#sn3' }), '/#sn3');
  assert.equal(urlFor({ ...state, q: '93' }, defaults, { pathname: '/x/', hash: '' }), '/x/?q=93');
});

test('pins survive a round trip and ignore garbage', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  savePins(new Set([3, 93]), storage);
  assert.deepEqual([...loadPins(storage)], [3, 93]);
  store.set('dtaostats.pinned', '{"x":1}');
  assert.equal(loadPins(storage).size, 0);
});

test('loadSnapshot merges, signs and reports failures', async () => {
  const fetchImpl = async (url) => {
    if (url === 'missing.csv') return { ok: false, status: 404, headers: new Map(), text: async () => '' };
    const body = url.endsWith('.csv') ? fixture('dtaostats.csv') : fixture('dtaostats.json');
    return { ok: true, status: 200, headers: new Map([['etag', `"${url}"`]]), text: async () => body };
  };
  const both = await loadSnapshot(['dtaostats.json', 'dtaostats.csv'], { fetchImpl });
  assert.equal(both.snapshot.meta.block, 9630140);
  assert.equal(both.snapshot.signature, '9630140|1796165937.2317736|dtaostats.json@"dtaostats.json"|dtaostats.csv@"dtaostats.csv"');
  const partial = await loadSnapshot(['dtaostats.json', 'missing.csv'], { fetchImpl });
  assert.deepEqual(partial.snapshot.loaded, ['dtaostats.json']);
  assert.equal(partial.failed[0].error, 'HTTP 404');
  const none = await loadSnapshot(['missing.csv'], { fetchImpl });
  assert.equal(none.snapshot, null);
});
