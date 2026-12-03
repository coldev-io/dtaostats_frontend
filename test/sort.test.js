import assert from 'node:assert/strict';
import test from 'node:test';
import { COLUMNS } from '../web/js/columns.js';
import { DEFAULT_SORT, isDescending, nextSort, parseSort, sortRows } from '../web/js/sort.js';

const column = (key) => COLUMNS.find((col) => col.key === key);
const row = (sn, fields) => ({ sn, ...fields });
const order = (rows, name) => sortRows(rows, parseSort(name, COLUMNS)).map((r) => r.sn);

test('a sort name is a column key plus d or u', () => {
	assert.deepEqual(parseSort('priced', COLUMNS), { column: column('price'), reversed: false });
	assert.deepEqual(parseSort('tao_inu', COLUMNS), { column: column('tao_in'), reversed: true });
	assert.deepEqual(parseSort('dereg_excessd', COLUMNS), { column: column('dereg_excess'), reversed: false });
});

test('unknown names and columns that cannot be sorted are rejected', () => {
	for (const name of ['', 'price', 'pricex', 'nonsensed', 'deregd', 'protu', 'markd', undefined, null]) {
		assert.equal(parseSort(name, COLUMNS), undefined, String(name));
	}
});

test('the default sort exists and lists the best estimated yield first', () => {
	const sort = parseSort(DEFAULT_SORT, COLUMNS);
	assert.equal(sort.column.key, 'est_yield');
	assert.equal(isDescending(sort), true);
});

test('every old page name of dtaostats.io is a valid sort', () => {
	const pages = ['sn', 'price', 'mprice', 'low_price', 'low_ratio', 'eqprice', 'tao_in', 'alpha_in', 'alpha_held',
		'alpha_burned', 'bratio', 'ratio', 'tao_locked', 'dereg_excess', 'liq_price', 'liq_ratio', 'root_prop', 'apy',
		'price_drop', 'net_yield', 'miner_burn', 'est_yield'];
	assert.deepEqual(COLUMNS.filter((col) => col.sort).map((col) => col.key), pages);
});

test('d is low to high, except for the columns the original lists high to low', () => {
	const highFirst = COLUMNS.filter((col) => col.sort && isDescending({ column: col, reversed: false })).map((col) => col.key);
	assert.deepEqual(highFirst, ['tao_in', 'ratio', 'liq_ratio']);
});

test('a click selects the column order first and the reverse on the second click', () => {
	const price = column('price');
	const taoIn = column('tao_in');
	assert.equal(nextSort(price, { column: taoIn, reversed: false }), 'priced');
	assert.equal(nextSort(price, { column: price, reversed: false }), 'priceu');
	assert.equal(nextSort(price, { column: price, reversed: true }), 'priced');
});

test('rows sort by the column value in both directions', () => {
	const rows = [row(3, { tradingPrice: 0.2, taoIn: 5 }), row(1, { tradingPrice: 0.3, taoIn: 50 }), row(2, { tradingPrice: 0.1, taoIn: 500 })];
	assert.deepEqual(order(rows, 'priced'), [2, 3, 1]);
	assert.deepEqual(order(rows, 'priceu'), [1, 3, 2]);
	assert.deepEqual(order(rows, 'tao_ind'), [2, 1, 3]);
	assert.deepEqual(order(rows, 'tao_inu'), [3, 1, 2]);
});

test('equal values stay in subnet order in both directions', () => {
	const rows = [row(9, { minerBurn: 0 }), row(4, { minerBurn: 100 }), row(7, { minerBurn: 0 }), row(2, { minerBurn: 100 })];
	assert.deepEqual(order(rows, 'miner_burnd'), [7, 9, 2, 4]);
	assert.deepEqual(order(rows, 'miner_burnu'), [2, 4, 7, 9]);
});

test('rows without a value go last in both directions', () => {
	const rows = [row(5, { movingPrice: NaN }), row(6, { movingPrice: 0.2 }), row(1, {}), row(8, { movingPrice: 0.1 })];
	assert.deepEqual(order(rows, 'mpriced'), [8, 6, 1, 5]);
	assert.deepEqual(order(rows, 'mpriceu'), [6, 8, 1, 5]);
});

test('sorting leaves the input untouched', () => {
	const rows = [row(2, { taoIn: 1 }), row(1, { taoIn: 2 })];
	sortRows(rows, parseSort('snd', COLUMNS));
	assert.deepEqual(rows.map((r) => r.sn), [2, 1]);
});
