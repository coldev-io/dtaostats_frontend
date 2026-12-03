import assert from 'node:assert/strict';
import test from 'node:test';
import { cells, duration, isNum, num, utcDate } from '../web/js/format.js';

test('num pads on the left like printf %w.df', () => {
	assert.equal(num(1.8341, 6, 1), '   1.8');
	assert.equal(num(21411.4404, 8, 1), ' 21411.4');
	assert.equal(num(0.14930009, 5, 3), '0.149');
	assert.equal(num(-0.3148, 5, 1), ' -0.3');
});

test('num adds prefix and suffix outside the padded number', () => {
	assert.equal(num(13.4504, 4, 1, '=', '%'), '=13.5%');
	assert.equal(num(2.209, 5, 3, '', ' mτ/α'), '2.209 mτ/α');
});

test('num lets a value that does not fit run over instead of cutting it', () => {
	assert.equal(num(110.319, 5, 3), '110.319');
	assert.equal(num(-15.4, 4, 1, '', '%'), '-15.4%');
});

test('num keeps the sign of a small negative value, as printf does', () => {
	assert.equal(num(-0.04, 5, 1, '', '%'), ' -0.0%');
});

test('num renders a missing value as blanks of the full width', () => {
	for (const missing of [NaN, undefined, null, Infinity, '12']) {
		assert.equal(num(missing, 6, 1, '=', '%'), '        ');
	}
});

test('isNum accepts finite numbers only', () => {
	assert.equal(isNum(0), true);
	assert.equal(isNum(-1.5), true);
	assert.equal(isNum(NaN), false);
	assert.equal(isNum(Infinity), false);
	assert.equal(isNum('1'), false);
	assert.equal(isNum(null), false);
});

test('cells counts an emoji as two terminal cells', () => {
	assert.equal(cells(' 93'), 3);
	assert.equal(cells('mτ/α'), 4);
	assert.equal(cells('💀'), 2);
	assert.equal(cells(''), 0);
});

test('utcDate prints like `date --utc`', () => {
	assert.equal(utcDate(1796287585), 'Thu Dec  3 08:46:25 AM UTC 2026');
	assert.equal(utcDate(1796287656.87), 'Thu Dec  3 08:47:36 AM UTC 2026');
	assert.equal(utcDate(0), 'Thu Jan  1 12:00:00 AM UTC 1970');
	assert.equal(utcDate(1796287585 + 12 * 3600), 'Thu Dec  3 08:46:25 PM UTC 2026');
	assert.equal(utcDate(1796287585 + 27 * 86400 + 4 * 3600), 'Wed Dec 30 12:46:25 PM UTC 2026');
});

test('utcDate is empty without a time the calendar can show', () => {
	for (const time of [NaN, undefined, null, '1796287585', Infinity, 1e300, -1e300]) assert.equal(utcDate(time), '', String(time));
});

test('duration picks a readable unit', () => {
	assert.equal(duration(45), '45 s');
	assert.equal(duration(17 * 60), '17 min');
	assert.equal(duration(3 * 3600), '3 h');
	assert.equal(duration(4 * 86400), '4 d');
});
