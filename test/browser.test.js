// main() in a minimal fake browser: it draws the page of the address,
// sorts on a header click without a reload, and marks old data.

import test from 'node:test';
import assert from 'node:assert/strict';
import { main, render, view } from '../www/dtaostats.js';
import { read, files, body } from './capture.js';

function browser(path, { now, missing = false } = {}) {
  const on = {};
  const el = { b: null };
  const url = new URL(path, 'https://dtaostats.io');
  Object.assign(globalThis, {
    location: { get pathname() { return url.pathname; }, hash: '', origin: url.origin, replace() {} },
    history: { pushState: (_a, _b, p) => { url.pathname = p; } },
    document: {
      hidden: false,
      addEventListener: (t, f) => { on[t] = f; },
      querySelector: (sel) => (sel === 'body > b' ? el.b : null),
      getElementById: () => null,
      body: { set innerHTML(h) { this.h = h; el.b = { title: '', className: '' }; }, get innerHTML() { return this.h; } },
    },
    addEventListener: () => {},
    scrollY: 0,
    scrollTo: () => {},
    setInterval: () => 0,
    fetch: async (name) => (missing
      ? { ok: false }
      : { ok: true, headers: { get: () => null }, text: async () => read('b9651298', name) }),
  });
  if (now) Date.now = () => now;
  return { on, el, html: () => document.body.innerHTML };
}

test('draws the page of the address and sorts on a header click', async () => {
  const written = JSON.parse(read('b9651298', 'dtaostats.json')).time * 1000;
  const b = browser('/priced.html', { now: written + 5000 });
  await main();
  assert.equal(b.html(), render(files('b9651298'), view('priced.html'), 'https://dtaostats.io').html);
  assert.equal(b.html().split('\n')[3], body(read('b9651298', 'priced.html')).split('\n')[3]);
  assert.deepEqual([b.el.b.title, b.el.b.className], ['block #9651298, data 5 s old', '']);
  const a = { origin: 'https://dtaostats.io', pathname: '/snu.html' };
  b.on.click({ target: { closest: () => a }, button: 0, preventDefault() {} });
  assert.match(b.html(), /^<i id="sn133" /m);
});

test('old data turns the date red; no data says so', async () => {
  const written = JSON.parse(read('b9651298', 'dtaostats.json')).time * 1000;
  const b = browser('/', { now: written + 3600e3 });
  await main();
  assert.equal(b.el.b.className, 'problem');
  const c = browser('/', { missing: true });
  await main();
  assert.match(c.html(), /<b class="problem">dtaostats\.json, dtaostats\.csv: not found<\/b>/);
});
