// www/js/app.js in a fake browser: start-up, header clicks, the command line,
// refresh and a missing data file.

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { install } from './helpers/fakedom.js';
import { FIXTURES, read, liveBody, load } from './helpers/live.js';
import { prepare, body } from '../www/js/render.js';
import { viewFromPath } from '../www/js/columns.js';

let n = 0;
const start = async (opts) => {
  const dom = install(opts);
  await import(`../www/js/app.js?instance=${n++}`);
  return dom;
};

test('start-up draws the page of the address, plus an empty prompt', async () => {
  const written = JSON.parse(read('b9651298', 'dtaostats.json')).time * 1000;
  const dom = await start({ url: 'https://dtaostats.io/priced.html', files: path.join(FIXTURES, 'b9651298'), now: written + 42e3 });
  const want = body(prepare(load('b9651298').snap), viewFromPath('priced.html'));
  const got = dom.html().replace('<kbd id="tty"></kbd><s class="cursor"> </s>', '');
  assert.equal(got, want);
  // same lines as the live page, except what the files lack (m.price, dereg, footer rates)
  const live = liveBody(read('b9651298', 'priced.html')).split('\n');
  const mine = got.split('\n');
  assert.equal(mine.length, live.length);
  assert.equal(mine[3], live[3]);
  assert.equal(dom.timers.at(-1).ms, 60000);
  assert.equal(dom.elements.b.title, 'block #9651298, data written 42 s ago (type stat)');
  assert.equal(dom.elements.b.className, '');
});

test('data older than 15 minutes turns the date red', async () => {
  const written = JSON.parse(read('b9651298', 'dtaostats.json')).time * 1000;
  const dom = await start({ url: 'https://dtaostats.io/', files: path.join(FIXTURES, 'b9651298'), now: written + 16 * 60e3 });
  assert.equal(dom.elements.b.className, 'problem');
  assert.match(dom.elements.b.title, /written 960 s ago/);
});

test('a header click sorts in place and puts the page name in the address', async () => {
  const dom = await start({ url: 'https://dtaostats.io/', files: path.join(FIXTURES, 'b9651298') });
  const a = { origin: 'https://dtaostats.io', pathname: '/snd.html' };
  dom.fire('click', { target: { closest: () => a }, button: 0, preventDefault() {} });
  assert.deepEqual(dom.historyLog, ['/snd.html']);
  assert.match(dom.html(), /<i id="sn1" class="">[^\n]*\n<i id="sn2" /);
  assert.match(dom.html(), /href="snu\.html"/);
});

test('typed commands: grep narrows the lines and shows in the command line; Esc undoes it', async () => {
  const dom = await start({ url: 'https://dtaostats.io/', files: path.join(FIXTURES, 'b9651298') });
  dom.key('/');
  dom.type('72 93');
  assert.equal(dom.elements.tty.textContent, 'grep 72 93');
  dom.key('Enter');
  await new Promise((r) => setImmediate(r));
  const lines = dom.html().split('\n').filter((l) => l.startsWith('<i id="sn'));
  assert.deepEqual(lines.map((l) => /sn(\d+)/.exec(l)[1]), ['93', '72']);
  assert.match(dom.html(), /python tokenomics\.py --step 20 \| grep -iE '72 93'<\/span>/);
  assert.match(dom.html(), /<span>\(\.venv\) root@dtaostats\.io:\/var\/www\/html# <\/span>grep 72 93\n/);
  dom.key('Escape');
  assert.equal(dom.html().split('\n').filter((l) => l.startsWith('<i id="sn')).length, 132);
});

test('typed commands: sort, stat, unknown', async () => {
  const dom = await start({ url: 'https://dtaostats.io/', files: path.join(FIXTURES, 'b9651298') });
  dom.type('sort tao_in');
  dom.key('Enter');
  assert.deepEqual(dom.historyLog, ['/tao_ind.html']);
  dom.type('stat');
  dom.key('Enter');
  assert.match(dom.html(), / Block: 9651298\n/);
  assert.match(dom.html(), /File: dtaostats\.json  ok \(local\)/);
  dom.type('ls -l');
  dom.key('Enter');
  dom.type('bogus');
  dom.key('Enter');
  assert.match(dom.html(), /bash: bogus: command not found/);
  dom.key(':');
  dom.key('ArrowUp');
  assert.equal(dom.elements.tty.textContent, 'bogus');
  dom.key('Escape');
  dom.key(':');
  dom.type('grep 72'); // g and p type once a command has started
  assert.equal(dom.elements.tty.textContent, 'grep 72');
});

test('no data files: the error is printed in red, and it keeps trying', async () => {
  const dom = await start({ url: 'https://dtaostats.io/', files: null });
  assert.match(dom.html(), /<b class="problem">dtaostats\.json: 404, dtaostats\.csv: 404<\/b>/);
  assert.equal(dom.timers.length, 1);
});

test('a local file is never mixed with an upstream one', async () => {
  const dom = await start({
    url: 'https://dtaostats.io/',
    files: path.join(FIXTURES, 'b9651298'),
    headers: { 'dtaostats.csv': { 'X-Data-Source': 'upstream HIT' } },
  });
  // the CSV is ignored: CSV-only columns print "-"
  assert.match(dom.html(), /<i id="sn93" class="">.*title="DPY; daily percentage yield of α">  -%<\/u>/);
});

test('keys with an empty prompt: j/k move, Enter shows the subnet, p pins it, g/G jump', async () => {
  const dom = await start({ url: 'https://dtaostats.io/', files: path.join(FIXTURES, 'b9651298') });
  dom.key('j');
  assert.deepEqual(dom.selected(), ['sn93']);
  dom.key('j');
  dom.key('k');
  dom.key('ArrowDown');
  assert.deepEqual(dom.selected(), ['sn44']);
  dom.key('Enter');
  assert.match(dom.html(), /# <\/span>show 44\nsn44: registered at block 4920350/);
  dom.key('p');
  assert.match(dom.html(), /<i id="sn44" class="pinned">[^\n]*\n<i id="sn93"/);
  assert.equal(dom.url().search, '?pin=44');
  assert.deepEqual(dom.selected(), ['sn44']); // the cursor survives the redraw
  dom.key('G');
  assert.deepEqual(dom.selected(), ['sn78']);
  dom.key('Escape');
  assert.deepEqual(dom.selected(), []);
});

test('cols lays out the chosen columns under a header of their own, and goes into the address', async () => {
  const dom = await start({ url: 'https://dtaostats.io/', files: path.join(FIXTURES, 'b9651298') });
  dom.key(':');
  dom.type('cols sn price est_yield');
  dom.key('Enter');
  const lines = dom.html().split('\n');
  assert.match(lines[3], /^ <a href="snd\.html"[^>]*>SN<\/a>/);
  assert.match(lines[4], /^<i id="sn93" class=""><a href="#sn93"> 93<\/a>&nbsp;&nbsp;  <a href="https:\/\/taostats\.io\/subnets\/93\/chart"[^>]*>13\.462 mτ\/α<\/a>  10\.8%<\/i>$/);
  assert.equal(new URLSearchParams(dom.url().search).get('cols'), 'sn,price,est_yield');
  dom.type('cols all');
  dom.key('Enter');
  assert.equal(dom.url().search, '');
});

test('pins and columns come back from the address', async () => {
  const dom = await start({ url: 'https://dtaostats.io/snd.html?pin=72,1&cols=sn,tao_in', files: path.join(FIXTURES, 'b9651298') });
  const ids = [...dom.html().matchAll(/<i id="sn(\d+)"/g)].slice(0, 3).map((m) => Number(m[1]));
  assert.deepEqual(ids, [72, 1, 2]);
  assert.match(dom.html(), /<i id="sn72" class="pinned"><a href="#sn72"> 72<\/a>&nbsp;&nbsp;   5278\.3<\/i>/);
});

test('?watch= sets the refresh interval: at least 10 s, 0 is off', async () => {
  const files = path.join(FIXTURES, 'b9651298');
  assert.equal((await start({ url: 'https://dtaostats.io/?watch=5', files })).timers.at(-1).ms, 10000);
  assert.equal((await start({ url: 'https://dtaostats.io/?watch=300', files })).timers.at(-1).ms, 300000);
  assert.equal((await start({ url: 'https://dtaostats.io/?watch=0', files })).timers.length, 0);
  assert.equal((await start({ url: 'https://dtaostats.io/?watch=x', files })).timers.at(-1).ms, 60000);
});

test('keys: browser shortcuts pass, AltGr types, Enter on a focused link follows it', async () => {
  const dom = await start({ url: 'https://dtaostats.io/', files: path.join(FIXTURES, 'b9651298') });
  dom.key(':');
  dom.key('x', { ctrlKey: true }); // ctrl-x is the browser's
  dom.key('|', { ctrlKey: true, altKey: true, getModifierState: (m) => m === 'AltGraph' });
  assert.equal(dom.elements.tty.textContent, '|');
  dom.key('Escape');
  dom.key('Backspace');
  let prevented = false;
  dom.key('Enter', { target: { closest: () => ({}) }, preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
});
