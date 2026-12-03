import assert from 'node:assert/strict';
import test from 'node:test';
import { patch, patchRows } from '../web/js/dom.js';

// The few DOM features dom.js uses, so it runs without a browser. There is
// deliberately no innerHTML here: dom.js must get by with text and attributes.
class FakeText {
	nodeName = '#text';
	constructor(text) {
		this.textContent = text;
	}
}

class FakeElement {
	childNodes = [];
	attributes = new Map();
	id = '';
	replaced = 0; // number of replaceChildren() calls

	constructor(tag) {
		this.nodeName = tag.toUpperCase();
	}

	get children() {
		return this.childNodes.filter((node) => node instanceof FakeElement);
	}

	get textContent() {
		return this.childNodes.map((node) => node.textContent).join('');
	}

	set textContent(text) {
		this.childNodes = text === '' ? [] : [new FakeText(text)];
	}

	get className() {
		return this.getAttribute('class') ?? '';
	}

	set className(value) {
		this.setAttribute('class', value);
	}

	getAttribute(name) {
		return this.attributes.get(name) ?? null;
	}

	setAttribute(name, value) {
		this.attributes.set(name, String(value));
	}

	removeAttribute(name) {
		this.attributes.delete(name);
	}

	replaceChildren(...nodes) {
		this.childNodes = nodes;
		this.replaced++;
	}
}

globalThis.document = {
	createElement: (tag) => new FakeElement(tag),
	createTextNode: (text) => new FakeText(text),
};

const row = (sn, text, cls = '') => ({ id: `sn${sn}`, cls, parts: [{ tag: 'a', text: String(sn), href: `#sn${sn}` }, { text }] });

test('parts become text nodes and elements; what looks like markup stays text', () => {
	const line = document.createElement('p');
	patch(line, [
		{ text: ' 93 ' },
		{ tag: 'a', text: '<img src=x onerror=alert(1)>', href: '#sn93', title: '"quoted" & <tagged>', cls: 'sorted' },
		{ tag: 'u', text: '0.1%' },
	]);
	assert.deepEqual(line.childNodes.map((node) => node.nodeName), ['#text', 'A', 'U']);
	const [, link, plain] = line.childNodes;
	assert.deepEqual(link.childNodes.map((node) => node.nodeName), ['#text']);
	assert.equal(link.textContent, '<img src=x onerror=alert(1)>');
	assert.deepEqual([...link.attributes], [['href', '#sn93'], ['title', '"quoted" & <tagged>'], ['class', 'sorted']]);
	assert.deepEqual([...plain.attributes], []);
	assert.equal(line.textContent, ' 93 <img src=x onerror=alert(1)>0.1%');
});

test('a line of the same shape is updated in place', () => {
	const line = document.createElement('p');
	patch(line, [{ text: ' 93 ' }, { tag: 'a', text: 'tr.price', href: '?sort=priceu', title: 'current price', cls: 'sorted' }]);
	const [text, link] = line.childNodes;
	patch(line, [{ text: ' 94 ' }, { tag: 'a', text: 'tr.price', href: '?sort=priced' }]);
	assert.equal(line.replaced, 1, 'the nodes were kept');
	assert.equal(line.childNodes[0], text);
	assert.equal(line.childNodes[1], link);
	assert.equal(text.textContent, ' 94 ');
	assert.deepEqual([...link.attributes], [['href', '?sort=priced']]);
});

test('a line of another shape is rebuilt', () => {
	const line = document.createElement('p');
	patch(line, [{ text: 'a' }, { tag: 'u', text: 'b' }]);
	patch(line, [{ text: 'a' }, { tag: 'a', text: 'b', href: '#' }]);
	assert.deepEqual(line.childNodes.map((node) => node.nodeName), ['#text', 'A']);
	patch(line, [{ text: 'ab' }]);
	assert.deepEqual(line.childNodes.map((node) => node.nodeName), ['#text']);
	patch(line, []);
	assert.equal(line.childNodes.length, 0);
	assert.equal(line.replaced, 4);
});

test('rows become one <i> per subnet, with id and class', () => {
	const container = document.createElement('div');
	patchRows(container, [row(64, ' a'), row(1, ' b', 'highlight target')]);
	assert.deepEqual(container.children.map((el) => [el.nodeName, el.id, el.className, el.textContent]), [
		['I', 'sn64', '', '64 a'],
		['I', 'sn1', 'highlight target', '1 b'],
	]);
});

test('a refresh with the same rows touches only what changed', () => {
	const container = document.createElement('div');
	patchRows(container, [row(64, ' a'), row(1, ' b')]);
	const before = [...container.children];
	const nodes = before.map((el) => [...el.childNodes]);
	patchRows(container, [row(64, ' a'), row(1, ' c', 'target')]);
	assert.equal(container.replaced, 1, 'the rows were not attached again');
	assert.deepEqual(container.children, before);
	assert.deepEqual(container.children.map((el) => [...el.childNodes]), nodes);
	assert.deepEqual(container.children.map((el) => [el.className, el.textContent]), [['', '64 a'], ['target', '1 c']]);
});

test('sorting and filtering reuse the row elements', () => {
	const container = document.createElement('div');
	patchRows(container, [row(64, ''), row(1, ''), row(19, '')]);
	const [sn64, sn1, sn19] = container.children;

	patchRows(container, [row(1, ''), row(19, ''), row(64, '')]);
	assert.deepEqual(container.children, [sn1, sn19, sn64]);

	patchRows(container, [row(19, '')]);
	assert.deepEqual(container.children, [sn19]);

	patchRows(container, [row(1, ''), row(19, '')]);
	assert.equal(container.children[1], sn19);
	assert.equal(container.children[0].id, 'sn1');

	patchRows(container, []);
	assert.equal(container.children.length, 0);
});
