import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFilter } from '../web/js/filter.js';

const shown = (text, subnets = [1, 5, 19, 20, 64, 70, 99, 100, 128]) => subnets.filter(parseFilter(text).matches);

test('an empty filter shows everything', () => {
	assert.deepEqual(shown(''), [1, 5, 19, 20, 64, 70, 99, 100, 128]);
	assert.deepEqual(shown('  '), [1, 5, 19, 20, 64, 70, 99, 100, 128]);
	assert.equal(parseFilter('').valid, true);
});

test('numbers and ranges, separated by commas or spaces', () => {
	assert.deepEqual(shown('19'), [19]);
	assert.deepEqual(shown('1,19,64'), [1, 19, 64]);
	assert.deepEqual(shown('1 19, 64'), [1, 19, 64]);
	assert.deepEqual(shown('19-70'), [19, 20, 64, 70]);
	assert.deepEqual(shown('70-19'), [19, 20, 64, 70]);
	assert.deepEqual(shown('1,64-70,128'), [1, 64, 70, 128]);
});

test('open ranges', () => {
	assert.deepEqual(shown('100-'), [100, 128]);
	assert.deepEqual(shown('-5'), [1, 5]);
});

test('a number does not match subnets that merely contain its digits', () => {
	assert.deepEqual(shown('1'), [1]);
	assert.deepEqual(shown('9'), []);
});

test('an unreadable item is reported and skipped', () => {
	const filter = parseFilter('1,abc,64');
	assert.equal(filter.valid, false);
	assert.deepEqual([1, 5, 64].filter(filter.matches), [1, 64]);
	for (const text of ['-', '1-2-3', '1.5', 'sn64', '6 4x']) assert.equal(parseFilter(text).valid, false, text);
});

test('a filter with nothing readable shows everything, so typing never blanks the page', () => {
	assert.deepEqual(shown('abc'), [1, 5, 19, 20, 64, 70, 99, 100, 128]);
});

test('half-typed input already filters', () => {
	assert.equal(parseFilter('64,').valid, true);
	assert.deepEqual(shown('64,'), [64]);
	assert.deepEqual(shown('64-'), [64, 70, 99, 100, 128]);
});
