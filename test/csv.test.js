import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCsv } from '../web/js/csv.js';

test('lines become objects keyed by the header', () => {
	assert.deepEqual(parseCsv('sn,price,low_price/price%\n86,0.00076,34.6485\n16,0.00094,18.3593\n'), [
		{ sn: '86', price: '0.00076', 'low_price/price%': '34.6485' },
		{ sn: '16', price: '0.00094', 'low_price/price%': '18.3593' },
	]);
});

test('CRLF, a missing final newline and blank lines are accepted', () => {
	assert.deepEqual(parseCsv('a,b\r\n1,2\r\n\r\n3,4'), [{ a: '1', b: '2' }, { a: '3', b: '4' }]);
});

test('quoted fields may hold commas, quotes and newlines', () => {
	assert.deepEqual(parseCsv('name,note\n"a,b","say ""hi""\nthere"\n'), [{ name: 'a,b', note: 'say "hi"\nthere' }]);
});

test('empty fields, short lines and a byte order mark', () => {
	assert.deepEqual(parseCsv('﻿a,b,c\n1,,3\n4\n'), [{ a: '1', b: '', c: '3' }, { a: '4', b: '', c: '' }]);
});

test('an empty file or a header alone gives no rows', () => {
	assert.deepEqual(parseCsv(''), []);
	assert.deepEqual(parseCsv('a,b\n'), []);
});

test('the sample CSV has one line per subnet and the expected columns', () => {
	const rows = parseCsv(readFileSync(new URL('../sample/dtaostats.csv', import.meta.url), 'utf8'));
	assert.equal(rows.length, 130);
	assert.equal(Object.keys(rows[0]).length, 48);
	assert.equal(rows[0].sn, '86');
	assert.equal(rows[0]['yield_per_year%'], '178.0508');
});
