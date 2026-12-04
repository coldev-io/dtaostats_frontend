import test from 'node:test';
import assert from 'node:assert/strict';
import { COLUMNS, viewFromPath, pageName, sortRows, highlighted } from '../www/js/columns.js';
import { headerLine } from '../www/js/render.js';
import { read, liveBody } from './helpers/live.js';

test('page names: <column>d.html and <column>u.html, anything else is the front page', () => {
  assert.deepEqual(viewFromPath('/priced.html'), { key: 'price', suffix: 'd' });
  assert.deepEqual(viewFromPath('/tao_inu.html'), { key: 'tao_in', suffix: 'u' });
  assert.deepEqual(viewFromPath('/'), { key: 'est_yield', suffix: 'u' });
  assert.deepEqual(viewFromPath('/nonsensed.html'), { key: 'est_yield', suffix: 'u' });
  assert.equal(pageName({ key: 'sn', suffix: 'd' }), 'snd.html');
  assert.equal(COLUMNS.length, 22);
});

test('the header line of a "u" page links to the "d" pages and back', () => {
  const live = liveBody(read('b9651298', 'index.html')).split('\n')[3];
  assert.equal(headerLine({ key: 'est_yield', suffix: 'u' }), live);
  const liveD = liveBody(read('b9651298', 'priced.html')).split('\n')[3];
  assert.equal(headerLine({ key: 'price', suffix: 'd' }), liveD);
});

test('sorting is stable like Python sorted(), also with reverse=True', () => {
  const rows = [{ sn: 3, tao_dereg_excess: 0 }, { sn: 1, tao_dereg_excess: 5 }, { sn: 2, tao_dereg_excess: 0 }];
  const order = (suffix) => sortRows(rows, { key: 'dereg_excess', suffix }, {}).map((r) => r.sn);
  assert.deepEqual(order('d'), [3, 2, 1]);
  assert.deepEqual(order('u'), [1, 3, 2]); // ties keep file order, not reversed
});

test('miner burn breaks ties by subnet number; missing values go last', () => {
  const rows = [{ sn: 9, miner_burn: 100 }, { sn: 4 }, { sn: 2, miner_burn: 100 }, { sn: 5, miner_burn: 0 }];
  assert.deepEqual(sortRows(rows, { key: 'miner_burn', suffix: 'd' }, {}).map((r) => r.sn), [5, 2, 9, 4]);
  assert.deepEqual(sortRows(rows, { key: 'miner_burn', suffix: 'u' }, {}).map((r) => r.sn), [2, 9, 5, 4]);
});

test('price pages mark each new high of α in : α held', () => {
  const sorted = [{ sn: 1, alpha_ratio: 1 }, { sn: 2, alpha_ratio: 0.5 }, { sn: 3, alpha_ratio: 2 }, { sn: 4, alpha_ratio: 2 }];
  assert.deepEqual([...highlighted(sorted, { key: 'price', suffix: 'd' })], [1, 3]);
  assert.deepEqual([...highlighted(sorted, { key: 'sn', suffix: 'd' })], []);
});

test('the m.price pages leave out subnets still in immunity', () => {
  const snap = { block: 1000000 };
  const rows = [{ sn: 1, registered_at: 1, moving_price: 2 }, { sn: 2, registered_at: 999000, moving_price: 1 }, { sn: 3, moving_price: 3 }];
  assert.deepEqual(sortRows(rows, { key: 'mprice', suffix: 'd' }, snap).map((r) => r.sn), [1, 3]);
});

test('nginx serves the page for every page name', async () => {
  const fs = await import('node:fs');
  const conf = fs.readFileSync(new URL('../nginx/templates/default.conf.template', import.meta.url), 'utf8');
  const re = new RegExp(/location ~ (\^\/\[a-z_\]\+\[du\]\\\.html\$)/.exec(conf)[1]);
  for (const c of COLUMNS) for (const sfx of 'du') assert.match(`/${c.key}${sfx}.html`, re);
  assert.doesNotMatch('/js/app.js', re);
});
