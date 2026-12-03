import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COLUMNS } from '../web/js/columns.js';
import { parseCsv } from '../web/js/csv.js';
import { parseFilter } from '../web/js/filter.js';
import { cells } from '../web/js/format.js';
import { normalize } from '../web/js/normalize.js';
import { parseSort } from '../web/js/sort.js';
import { layout, lineText } from '../web/js/table.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const json = JSON.parse(read('../sample/dtaostats.json'));
const csv = parseCsv(read('../sample/dtaostats.csv'));
// The same chain one block later, as the Python backend of this project writes it.
const v2 = JSON.parse(read('../sample/dtaostats-schema2.json'));

// The sample is what dtaostats.io served for block 9640282. live-page.txt is
// the text of its page for that block; live-extra.json holds the numbers the
// page showed that are in neither file (moving prices, the dereg mark and the
// per-block rates of the last line), added here under their schema 2 names.
const extra = JSON.parse(read('fixtures/live-extra.json'));
const extended = Object.fromEntries(Object.entries({ ...json, ...extra }).map(
	([key, value]) => [key, key.startsWith('sn') ? { ...json[key], ...extra[key] } : value],
));
const livePage = read('fixtures/live-page.txt').trimEnd().split('\n');

function page(data, { sort = 'est_yieldu', sn = '', align = false, target = '' } = {}) {
	return layout(
		data,
		{ sort: parseSort(sort, COLUMNS), matches: parseFilter(sn).matches, target },
		{ align, taostatsUrl: 'https://taostats.io/subnets/', sortHref: (name) => `?sort=${name}` },
	);
}
const textOf = (result) => [result.header, ...result.rows.map((row) => row.parts), result.footer].map(lineText);
const blank = normalize({ sn1: {} }).rows[0];

test('the column table is consistent: a cell without data has the declared width', () => {
	for (const col of COLUMNS) {
		const cell = col.cell(blank, { taostatsUrl: '' });
		// The subnet number is the one value a row always has.
		assert.equal(cells(lineText(cell)), col.width, col.key);
	}
});

test('the header is as wide as the columns it labels', () => {
	const header = COLUMNS.reduce((n, col) => n + col.gap + cells(col.label) + cells(col.tail ?? ''), 0);
	const columns = COLUMNS.reduce((n, col) => n + col.width, 0);
	assert.equal(header, 215);
	assert.equal(columns, 215);
});

test('every sortable column has a tooltip and a sort value, the others have neither', () => {
	for (const col of COLUMNS) {
		assert.equal(typeof col.sort === 'function', ['string', 'function'].includes(typeof col.title), col.key);
	}
});

test('with the original widths the text is identical to dtaostats.io, line for line', () => {
	const lines = textOf(page(normalize(extended, csv)));
	assert.equal(lines.length, livePage.length);
	lines.forEach((line, i) => assert.equal(line, livePage[i], `line ${i + 1}`));
});

test('with align every row is as wide as the header and holds the same values', () => {
	const exact = textOf(page(normalize(extended, csv)));
	const aligned = textOf(page(normalize(extended, csv), { align: true }));
	const widths = new Set(aligned.slice(0, -1).map(cells));
	assert.equal(widths.size, 1, `row widths: ${[...widths]}`);
	// Only padding differs.
	aligned.forEach((line, i) => assert.equal(line.replaceAll(' ', ''), exact[i].replaceAll(' ', ''), `line ${i + 1}`));
	assert.equal(aligned[1], ' 93   13.636 mτ/α  14.103 mτ/α        1.8 mτ/α=13.5%   6.2100  21411.4  1570.2  3083.3/372.1 1088.5=26.1%'
		+ ' 1.00:1.96    7852.6    0.0   6.94 mτ/α= 50.9% 0.149 0.1% 0.6%  2.6%  33.8% -0.3% -2.2% -8.7%  11.5% 100.0%  11.5%');
	assert.equal(aligned[3], ' 49    2.209 mτ/α   3.180 mτ/α        0.5 mτ/α=22.9%   1.7296   2644.9  1197.3  1508.9/206.3  812.8=35.0%'
		+ ' 1.00:1.26    1266.8    0.0   1.75 mτ/α= 79.3% 0.223 0.2% 1.2%  4.9%  64.3% -0.6% -3.9%-15.4%  21.1%   0.0%   6.9%');
});

test('with align the columns stay where they are when rows are filtered out', () => {
	const all = page(normalize(json, csv), { align: true });
	const some = page(normalize(json, csv), { align: true, sn: '1-9' });
	assert.equal(lineText(some.header), lineText(all.header));
	assert.equal(some.rows.length, 9);
	for (const row of some.rows) assert.equal(lineText(row.parts), lineText(all.rows.find((r) => r.id === row.id).parts));
});

test('the short JSON alone leaves the missing columns blank, never NaN or undefined', () => {
	const result = page(normalize(json));
	const lines = textOf(result);
	for (const line of lines) assert.doesNotMatch(line, /NaN|undefined|null|Infinity/);
	for (const row of result.rows) {
		for (const part of row.parts) assert.doesNotMatch(`${part.title ?? ''}${part.href ?? ''}`, /NaN|undefined|null|Infinity/);
	}
	// No moving price, protocol alpha, yields or price drops; everything else as on the original page.
	assert.equal(lines[1], ' 93  13.636 mτ/α'
		+ `${' '.repeat(17)}   1.8 mτ/α=13.5%   6.2100  21411.4  1570.2  3083.3${' '.repeat(6)}1088.5=26.1% 1.00:1.96`
		+ `    7852.6    0.0   6.94 mτ/α= 50.9% 0.149${' '.repeat(48)} 100.0%  11.5%`);
	assert.equal(lines.at(-1), 'block #9640282: τ in pools: 1886131.6 total, 916256.0 locked (48.6%)');
	const aligned = textOf(page(normalize(json), { align: true }));
	assert.equal(new Set(aligned.slice(0, -1).map(cells)).size, 1);
});

test('whatever the file holds, the page prints no NaN, Infinity or undefined', () => {
	const data = normalize({
		time: 'yesterday',
		block: 1e300,
		meta: {
			schema: '2',
			horizons: { '<b>': 7200, constructor: 50400, __proto__: 201600 },
			scenarios: { '<script>alert(1)</script>': null },
			network: { block_emission: 'lots', root_selling: -1e400, chain_buy: [1], burned_tao: {}, locked_increase: '1e999' },
		},
		sn1: { price: 0, tao_in: 0, alpha_in: 0, alpha_out: 0, alpha_held: 0, tao_locked: 0, liq_price: 0, low_price: 0, registered_at: 0 },
		sn2: { price: -1, tao_in: -5, alpha_in: -5, alpha_out: 1, alpha_held: 5, alpha_protocol: -1, liq_price: -2, low_price: 3,
			burnpct: -7, registered_at: 1e15, 'yield_per_year%': 9e15, prune_rank: 12345678901234567890,
			miner_burned: 1e300, immune_blocks: -1e300, unfavorable_dereg: 1,
			proj: { '<b>': { '<script>alert(1)</script>': { yield_pct: 1e300, price_chg_pct: '-1e999', net_yield_pct: null } } } },
		sn3: { price: 1e-320, tao_in: 9e15, alpha_in: 9e15, alpha_out: 9e15, alpha_held: 1e-300, tao_locked: 9e15,
			trading_price: 9e15, moving_price: 9e15, 'price_drop_one_week%': '1e15' },
		sn4: { price: '<b>', tao_in: {}, alpha_in: [], prune_rank: '<script>alert(1)</script>', proj: [[1]] },
	});
	for (const align of [true, false]) {
		for (const sort of ['est_yieldu', 'priced', 'ratiod', 'apyu']) {
			const result = page(data, { align, sort });
			assert.equal(result.rows.length, 4);
			const strings = [result.header, ...result.rows.map((row) => row.parts), result.footer].flat()
				.flatMap((part) => [part.text, part.title, part.href].filter((value) => value !== undefined));
			for (const value of strings) {
				assert.equal(typeof value, 'string');
				assert.doesNotMatch(value, /NaN|Infinity|undefined|null|\[object/);
			}
		}
	}
	// The block is beyond any real number and left out; the sums stay finite.
	assert.equal(lineText(page(data).footer), 'τ in pools: 8999999999999995.0 total, 9000000000000000.0 locked (100.0%)');
});

test('a row without any data is blank but keeps its width', () => {
	const result = page(normalize({ block: 1, sn7: {} }));
	assert.equal(lineText(result.rows[0].parts), `  7${' '.repeat(212)}`);
	assert.equal(lineText(result.footer), 'block #1: τ in pools: 0.0 total, 0.0 locked (0.0%)');
});

test('row parts carry the links and tooltips of the original page', () => {
	const row = page(normalize(extended, csv)).rows.find((r) => r.id === 'sn93');
	const tagged = row.parts.filter((part) => part.tag);
	assert.deepEqual(tagged.map((part) => [part.tag, part.text, part.href ?? part.title]), [
		['a', ' 93', '#sn93'],
		['a', '13.636 mτ/α', 'https://taostats.io/subnets/93/chart'],
		['u', '1088.5=26.1%', '4171850 α out - 3083340 α held = 1088510 α burned'],
		['u', '  6.94 mτ/α= 50.9%', 'selling 756.6 kα for 6962.2 τ would lead to equilibrium between price and liquidation price at 6.21 mτ/α'],
		['u', '0.1%', 'DPY; daily percentage yield of α'],
		['u', ' 0.6%', 'WPY; weekly percentage yield of α'],
		['u', '  2.6%', 'FPY; 4-weekly percentage yield of α'],
		['u', '  33.8%', 'APY; annual percentage yield of α'],
	]);
	assert.equal(tagged[1].title, 'mcap: 63.5kτ');
});

test('schema 2 alone fills every column, with the figures of the document', () => {
	const result = page(normalize(v2), { sort: 'snd' });
	const lines = textOf(result);
	assert.equal(result.rows.length, 132);
	for (const line of lines) assert.doesNotMatch(line, /NaN|undefined|null|Infinity/);
	// Prices rise in this scenario, so the three "drops" are negative.
	assert.equal(lines[64], ' 64  58.377 mτ/α 58.616 mτ/α       17.2 mτ/α=29.4%  56.3806 188430.4  3227.8  3341.1/616.1  272.1= 7.5%'
		+ ' 1.00:1.04  102172.8    0.0  56.40 mτ/α= 96.6% 0.128 0.1% 0.7%  2.6%  33.8% -0.2% -1.6% -6.1%   8.9%   0.0%   4.4%');
	assert.equal(lines.filter((line) => line.includes(' now ')).length, 1);
	assert.equal(lines.at(-1), 'block #9640283: τ in pools: 1886401.3 total, 916525.4 locked (48.6%), emission 0.500 τ/block,'
		+ ' chain buys 0.317 τ/block, 0.075 τ/block burned (as alpha), -0.030 τ/block increase of locked τ');
	const aligned = textOf(page(normalize(v2), { align: true }));
	assert.equal(new Set(aligned.slice(0, -1).map(cells)).size, 1);
});

test('the price drop tooltip says which scenario the figures assume, if the file names one', () => {
	const title = (data) => page(data).header.find((part) => part.text === 'd/w/4w pricedrop').title;
	assert.equal(title(normalize(json, csv)), 'simulated price drop due to root selling in 1, 7 and 28 days');
	assert.equal(title(normalize(v2)), 'simulated price drop in 1, 7 and 28 days (scenario: hold); negative when the price rises');
});

test('schema 2: the skull follows the chain flag and the dereg order leaves out the immune', () => {
	const data = normalize(v2);
	const rows = page(data).rows;
	const marker = (sn) => rows.find((r) => r.id === `sn${sn}`).parts[1];
	assert.equal(marker(132).title, 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (59.1 days of immunity left)');
	assert.equal(marker(40).title, 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (not immune)');
	assert.deepEqual(marker(69), { tag: 'u', text: '+', title: '208.6 days old, not ready for takeover' });
	assert.deepEqual(marker(93), { text: '  ' });
	const listed = page(data, { sort: 'mpriced' }).rows.map((row) => row.id);
	assert.equal(listed.length, data.rows.filter((row) => !(row.immunityDays > 0)).length);
	assert.equal(listed[0], 'sn40');
	assert.equal(data.rows.find((row) => row.sn === 40).dereg, 'now');
});

test('the marker next to the subnet number follows the subnet age', () => {
	const rows = page(normalize(extended, csv)).rows;
	const marker = (sn) => rows.find((r) => r.id === `sn${sn}`).parts[1];
	assert.deepEqual(marker(132), { tag: 'u', cls: 'wide', text: '💀', title: 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (59.1 days of immunity left)' });
	assert.equal(marker(40).title, 'UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (not immune)');
	assert.deepEqual(marker(69), { tag: 'u', text: '+', title: '208.6 days old, not ready for takeover' });
	assert.deepEqual(marker(93), { text: '  ' });
});

test('the header links name the sort a click selects and mark the active column', () => {
	const header = page(normalize(json, csv), { sort: 'priced' }).header;
	const link = (label) => header.find((part) => part.text === label);
	assert.equal(link('tr.price').href, '?sort=priceu');
	assert.equal(link('tr.price').cls, 'sorted');
	assert.equal(link('tr.price').title, 'current price: alpha_sqrt (sorted low to high, click to reverse)');
	assert.equal(link('τ in').href, '?sort=tao_ind');
	assert.equal(link('τ in').cls, undefined);
	assert.equal(link('τ in').title, 'τ in the LP');
	assert.equal(header.filter((part) => part.tag === 'a').length, 22);
	assert.equal(header.some((part) => part.tag === 'a' && /dereg|prot/.test(part.text)), false);
});

test('sorting and filtering choose and order the rows', () => {
	const data = normalize(json, csv);
	assert.deepEqual(page(data, { sort: 'snd', sn: '60-66' }).rows.map((row) => row.id), ['sn60', 'sn61', 'sn62', 'sn63', 'sn64', 'sn65', 'sn66']);
	assert.deepEqual(page(data, { sort: 'tao_ind' }).rows.slice(0, 5).map((row) => row.id), ['sn64', 'sn51', 'sn4', 'sn8', 'sn120']);
	assert.deepEqual(page(data, { sort: 'priced' }).rows.slice(0, 4).map((row) => row.id), ['sn86', 'sn16', 'sn40', 'sn103']);
	assert.equal(page(data, { sn: '999' }).rows.length, 0);
});

test('sorted by moving price, the dereg order, subnets that are still immune are left out', () => {
	const data = normalize(extended, csv);
	const shown = (sort) => new Set(page(data, { sort }).rows.map((row) => row.id));
	// The subnets with immunity left at this block: the ones mpriced.html of dtaostats.io does not list.
	const immune = [7, 16, 26, 35, 36, 47, 57, 70, 78, 84, 86, 92, 99, 103, 113, 116, 129, 130, 132].map((sn) => `sn${sn}`);
	for (const sort of ['mpriced', 'mpriceu']) {
		assert.equal(shown(sort).size, 130 - immune.length, sort);
		assert.deepEqual(immune.filter((id) => shown(sort).has(id)), [], sort);
	}
	assert.equal(shown('priced').size, 130);
	// The first rows of that page.
	assert.deepEqual(page(data, { sort: 'mpriced' }).rows.slice(0, 6).map((row) => row.id),
		['sn40', 'sn98', 'sn123', 'sn72', 'sn55', 'sn106']);
});

test('sorted by price, rows that beat the pool ratio of all rows above are highlighted', () => {
	const data = normalize(json, csv);
	const highlighted = (sort) => page(data, { sort }).rows.filter((row) => row.cls === 'highlight').map((row) => row.id);
	// The same rows dtaostats.io highlights on priced.html and priceu.html.
	assert.deepEqual(highlighted('priced'), ['sn86', 'sn98', 'sn123', 'sn125', 'sn33', 'sn57']);
	assert.deepEqual(highlighted('priceu'), ['sn51', 'sn64', 'sn3', 'sn56', 'sn19', 'sn57']);
	assert.deepEqual(highlighted('mpriced'), []);
	assert.deepEqual(highlighted('est_yieldu'), []);
});

test('the row named by the page address is marked', () => {
	const rows = page(normalize(json, csv), { sort: 'priced', target: 'sn98' }).rows;
	assert.equal(rows.find((row) => row.id === 'sn98').cls, 'highlight target');
	assert.equal(rows.find((row) => row.id === 'sn16').cls, '');
});
