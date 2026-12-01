import test from 'node:test';
import assert from 'node:assert/strict';
import { coerce, loadSources, mergeDatasets, parseCsv, parseCsvText, parseJson, snapshotAgreement } from '../public/js/data.js';
import { fixture } from './helpers.mjs';

test('CSV parser handles quotes, CRLF and blank lines', () => {
  assert.deepEqual(parseCsvText('a,b\r\n"x,1","say ""hi"""\n\n3,4'), [['a', 'b'], ['x,1', 'say "hi"'], ['3', '4']]);
});

test('coerce converts CSV cells', () => {
  assert.equal(coerce('1.5'), 1.5);
  assert.equal(coerce('True'), true);
  assert.equal(coerce('False'), false);
  assert.equal(coerce(''), null);
  assert.equal(coerce('nan'), null);
  assert.equal(coerce('abc'), 'abc');
});

test('parseCsv reads the dtaostats.csv layout', () => {
  const { rows, meta } = parseCsv(fixture('dtaostats.csv'));
  assert.deepEqual(meta, {});
  assert.equal(rows.length, 4);
  const r = rows.find((x) => x.sn === 93);
  assert.equal(r.registered_at, 5370681);
  assert.equal(r.underwater, false);
  assert.equal(r['alpha_in/alpha_held'], 0.5006397792313597);
  assert.throws(() => parseCsv('a,b\n1,2'), /no "sn" column/);
});

test('parseJson reads the current and alternative layouts', () => {
  const cur = parseJson(JSON.parse(fixture('dtaostats.json')));
  assert.equal(cur.meta.block, 9630140);
  assert.equal(cur.rows.length, 4);
  assert.ok(cur.rows.every((r) => Number.isInteger(r.sn)));
  const list = parseJson({ block: 1, subnets: [{ netuid: 7, tao_in: 2 }] });
  assert.deepEqual(list.rows, [{ sn: 7, tao_in: 2 }]);
  const map = parseJson({ subnets: { sn3: { tao_in: 1 } } });
  assert.deepEqual(map.rows, [{ sn: 3, tao_in: 1 }]);
});

test('merge: JSON wins, CSV adds fields of the same snapshot', () => {
  const json = { url: 'j', dataset: parseJson(JSON.parse(fixture('dtaostats.json'))) };
  const csv = { url: 'c', dataset: parseCsv(fixture('dtaostats.csv')) };
  assert.equal(snapshotAgreement(json.dataset, csv.dataset), 1);
  const m = mergeDatasets([json, csv]);
  assert.equal(m.notes.length, 0);
  const r = m.rows.find((x) => x.sn === 93);
  assert.equal(r.trading_price, 0.013990395367347717); // JSON only
  assert.equal(r.eq_price, 0.006228561260013979); // CSV only
  assert.equal(m.meta.block, 9630140);
});

test('merge refuses a CSV from another snapshot', () => {
  const json = { url: 'j', dataset: { meta: {}, rows: [{ sn: 1, tao_in: 10 }, { sn: 2, tao_in: 20 }] } };
  const csv = { url: 'c', dataset: { meta: {}, rows: [{ sn: 1, tao_in: 11, x: 1 }, { sn: 2, tao_in: 21, x: 2 }] } };
  const m = mergeDatasets([json, csv]);
  assert.equal(m.notes.length, 1);
  assert.match(m.notes[0].msg, /different snapshot/);
  assert.equal(m.rows[0].x, undefined);
});

test('loadSources reports failures per source and parses by extension', async () => {
  const fakeFetch = async (url) => {
    if (url === 'bad.json') return { ok: false, status: 502, headers: new Map(), text: async () => '' };
    const body = url.endsWith('.csv') ? fixture('dtaostats.csv') : fixture('dtaostats.json');
    return { ok: true, status: 200, headers: new Map([['last-modified', 'Tue, 01 Dec 2026 23:09:50 GMT']]), text: async () => body };
  };
  const { ok, failed } = await loadSources(['dtaostats.json', 'dtaostats.csv', 'bad.json'], { fetchImpl: fakeFetch });
  assert.deepEqual(ok.map((o) => o.url), ['dtaostats.json', 'dtaostats.csv']);
  assert.equal(ok[1].lastModified, Date.parse('Tue, 01 Dec 2026 23:09:50 GMT') / 1000);
  assert.deepEqual(failed, [{ url: 'bad.json', error: 'HTTP 502' }]);
});
