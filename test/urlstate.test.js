import assert from 'node:assert/strict';
import test from 'node:test';
import { dataUrl, readView, withParam } from '../web/js/urlstate.js';

test('the view is read from the page address', () => {
	assert.deepEqual(readView('http://h/?sort=priced&sn=1,19,64-70#sn19'), { sort: 'priced', sn: '1,19,64-70', target: 'sn19' });
	assert.deepEqual(readView('http://h/?sn=1%2C19+64'), { sort: '', sn: '1,19 64', target: '' });
	assert.deepEqual(readView('http://h/stats/index.html'), { sort: '', sn: '', target: '' });
});

test('withParam sets or replaces one parameter and keeps everything else', () => {
	assert.equal(withParam('http://h/p/?sn=1-9#sn5', 'sort', 'priced'), 'http://h/p/?sn=1-9&sort=priced#sn5');
	assert.equal(withParam('http://h/?sort=priced&sn=1', 'sort', 'priceu'), 'http://h/?sort=priceu&sn=1');
	assert.equal(withParam('http://h/', 'sn', '64'), 'http://h/?sn=64');
});

test('withParam removes the parameter when the value is empty', () => {
	assert.equal(withParam('http://h/?sort=priced&sn=1', 'sn', ''), 'http://h/?sort=priced');
	assert.equal(withParam('http://h/?sn=1#sn1', 'sn', ''), 'http://h/#sn1');
	assert.equal(withParam('http://h/', 'sn', ''), 'http://h/');
});

test('lists and paths stay readable in the address', () => {
	assert.equal(withParam('http://h/', 'sn', '1,19,64-70'), 'http://h/?sn=1,19,64-70');
	assert.equal(withParam('http://h/web/?data=../sample/dtaostats.json', 'sort', 'snd'), 'http://h/web/?data=../sample/dtaostats.json&sort=snd');
});

test('what withParam writes, readView reads back', () => {
	for (const sn of ['1,19,64-70', '1 19', '100-', 'a&b=c#d', '50%']) {
		assert.equal(readView(withParam('http://h/?sort=snd', 'sn', sn)).sn, sn);
		assert.equal(readView(withParam('http://h/?sort=snd', 'sn', sn)).sort, 'snd');
	}
});

test('the configured data file is relative to the page', () => {
	assert.equal(dataUrl('http://h/stats/?sort=snd', 'dtaostats.json'), 'http://h/stats/dtaostats.json');
	assert.equal(dataUrl('http://h/stats/index.html', '/out/dtaostats.json'), 'http://h/out/dtaostats.json');
	assert.equal(dataUrl('http://h/', 'https://backend.example/dtaostats.json'), 'https://backend.example/dtaostats.json');
});

test('?data= shows another file of the same site', () => {
	assert.equal(dataUrl('http://h/web/?data=../sample/dtaostats.json', 'dtaostats.json'), 'http://h/sample/dtaostats.json');
	assert.equal(dataUrl('http://h/?data=old/9640282.csv&sort=snd', 'dtaostats.json'), 'http://h/old/9640282.csv');
	assert.equal(dataUrl('http://h/?data=http://h/x.json', 'dtaostats.json'), 'http://h/x.json');
});

test('?data= naming another site is ignored, so a link cannot make the page show foreign numbers', () => {
	const foreign = ['https://evil.example/x.json', '//evil.example/x.json', '\\\\evil.example\\x.json', 'http://h:81/x.json',
		'https://h/x.json', 'data:application/json,{}', 'javascript:alert(1)', 'http://[bad', ''];
	for (const data of foreign) {
		assert.equal(dataUrl(`http://h/?data=${encodeURIComponent(data)}`, 'dtaostats.json'), 'http://h/dtaostats.json', data);
	}
});
