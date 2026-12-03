import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoader } from '../web/js/loader.js';

const JSON_URL = 'http://site.test/dtaostats.json';
const CSV_URL = 'http://site.test/dtaostats.csv';
const shortJson = JSON.stringify({ time: 100, block: 7, sn1: { price: 0.002, tao_in: 10 } });
const fullJson = JSON.stringify({ time: 100, block: 7, sn1: { price: 0.002, 'yield_per_year%': 12 } });
const csv = 'sn,price,yield_per_year%\n1,0.002,34.5\n';

/** A fetch that serves `files` (url -> body, HTTP status or Error) and records the requests. */
function fakeFetch(files) {
	const requests = [];
	const fetchFn = async (url, options) => {
		requests.push({ url, options });
		const file = files[url];
		if (file instanceof Error) throw file;
		if (typeof file !== 'string') return { ok: false, status: file ?? 404 };
		return { ok: true, status: 200, text: async () => file };
	};
	return { fetchFn, requests };
}

test('a JSON without yields is completed from the CSV of the same name', async () => {
	const { fetchFn, requests } = fakeFetch({ [JSON_URL]: shortJson, [CSV_URL]: csv });
	const result = await createLoader({ dataUrl: JSON_URL, csvFallback: true }, fetchFn)();
	assert.deepEqual(requests.map((request) => request.url), [JSON_URL, CSV_URL]);
	assert.deepEqual(result.files, [JSON_URL, CSV_URL]);
	assert.equal(result.data.block, 7);
	assert.equal(result.data.rows[0].taoIn, 10);
	assert.equal(result.data.rows[0].yieldYear, 34.5);
	assert.equal(result.warning, '');
	assert.equal(result.changed, true);
});

test('files are revalidated with the server on every request', async () => {
	const { fetchFn, requests } = fakeFetch({ [JSON_URL]: shortJson, [CSV_URL]: csv });
	await createLoader({ dataUrl: JSON_URL, csvFallback: true }, fetchFn)();
	for (const { options } of requests) {
		assert.equal(options.cache, 'no-cache');
		assert.ok(options.signal instanceof AbortSignal);
	}
});

test('a JSON that carries yields needs no CSV', async () => {
	const { fetchFn, requests } = fakeFetch({ [JSON_URL]: fullJson, [CSV_URL]: csv });
	const result = await createLoader({ dataUrl: JSON_URL, csvFallback: true }, fetchFn)();
	assert.deepEqual(requests.map((request) => request.url), [JSON_URL]);
	assert.deepEqual(result.files, [JSON_URL]);
	assert.equal(result.data.rows[0].yieldYear, 12);
});

test('a schema 2 JSON is never completed from a CSV, whatever it holds', async () => {
	const bare = JSON.stringify({ time: 100, block: 7, meta: { schema: 2 }, sn1: { price: 0.002 } });
	const { fetchFn, requests } = fakeFetch({ [JSON_URL]: bare, [CSV_URL]: csv });
	const result = await createLoader({ dataUrl: JSON_URL, csvFallback: true }, fetchFn)();
	assert.deepEqual(requests.map((request) => request.url), [JSON_URL]);
	assert.ok(Number.isNaN(result.data.rows[0].yieldYear));
	assert.equal(result.warning, '');
});

test('csvFallback off never asks for the CSV', async () => {
	const { fetchFn, requests } = fakeFetch({ [JSON_URL]: shortJson, [CSV_URL]: csv });
	const result = await createLoader({ dataUrl: JSON_URL, csvFallback: false }, fetchFn)();
	assert.equal(requests.length, 1);
	assert.ok(Number.isNaN(result.data.rows[0].yieldYear));
});

test('a missing CSV is a warning: the JSON is shown on its own', async () => {
	const { fetchFn } = fakeFetch({ [JSON_URL]: shortJson });
	const result = await createLoader({ dataUrl: JSON_URL, csvFallback: true }, fetchFn)();
	assert.equal(result.data.rows.length, 1);
	assert.deepEqual(result.files, [JSON_URL]);
	assert.equal(result.warning, 'dtaostats.csv: HTTP 404; yields and price drops stay blank');
});

test('a CSV file as the data file is shown alone', async () => {
	const { fetchFn, requests } = fakeFetch({ [CSV_URL]: csv });
	const result = await createLoader({ dataUrl: CSV_URL, csvFallback: true }, fetchFn)();
	assert.equal(requests.length, 1);
	assert.deepEqual(result.files, [CSV_URL]);
	assert.equal(result.data.rows[0].yieldYear, 34.5);
	assert.ok(Number.isNaN(result.data.block));
});

test('the sibling CSV keeps the query string of the JSON address', async () => {
	const { fetchFn, requests } = fakeFetch({ 'http://site.test/a/b.json?v=2': shortJson, 'http://site.test/a/b.csv?v=2': csv });
	await createLoader({ dataUrl: 'http://site.test/a/b.json?v=2', csvFallback: true }, fetchFn)();
	assert.deepEqual(requests.map((request) => request.url), ['http://site.test/a/b.json?v=2', 'http://site.test/a/b.csv?v=2']);
});

test('changed is false while the files stay the same, true again when one differs', async () => {
	const files = { [JSON_URL]: shortJson, [CSV_URL]: csv };
	const load = createLoader({ dataUrl: JSON_URL, csvFallback: true }, fakeFetch(files).fetchFn);
	assert.equal((await load()).changed, true);
	assert.equal((await load()).changed, false);
	files[CSV_URL] = csv.replace('34.5', '35.5');
	assert.equal((await load()).changed, true);
	files[JSON_URL] = shortJson.replace('"block":7', '"block":8');
	const result = await load();
	assert.equal(result.changed, true);
	assert.equal(result.data.block, 8);
	assert.equal((await load()).changed, false);
});

test('failures of the main file reject with a one-line reason', async () => {
	const cases = [
		[503, 'dtaostats.json: HTTP 503'],
		[undefined, 'dtaostats.json: HTTP 404'],
		[new TypeError('Failed to fetch'), 'dtaostats.json: not reachable'],
		[Object.assign(new Error('signal timed out'), { name: 'TimeoutError' }), 'dtaostats.json: timed out'],
		['<html>not json</html>', 'dtaostats.json: not a JSON object'],
		['[1, 2]', 'dtaostats.json: not a JSON object'],
		['null', 'dtaostats.json: not a JSON object'],
	];
	for (const [file, message] of cases) {
		const load = createLoader({ dataUrl: JSON_URL, csvFallback: true }, fakeFetch({ [JSON_URL]: file }).fetchFn);
		await assert.rejects(load(), { message });
	}
});

test('a failed load in between does not make unchanged files look new', async () => {
	const files = { [JSON_URL]: fullJson };
	const load = createLoader({ dataUrl: JSON_URL, csvFallback: true }, fakeFetch(files).fetchFn);
	assert.equal((await load()).changed, true);
	files[JSON_URL] = 500;
	await assert.rejects(load());
	files[JSON_URL] = fullJson;
	assert.equal((await load()).changed, false);
});
