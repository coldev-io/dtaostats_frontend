// Puts laid-out lines (lists of parts, see table.js) on the page.
//
// Data only ever reaches the DOM as text nodes and attribute values, never as
// markup. Existing nodes are updated in place, so a refresh does not disturb
// scrolling, hovering or a text selection where nothing changed.

const ATTRIBUTES = { href: 'href', title: 'title', cls: 'class' };

function update(node, part) {
	if (node.textContent !== part.text) node.textContent = part.text;
	if (!part.tag) return;
	for (const [key, attribute] of Object.entries(ATTRIBUTES)) {
		const value = part[key];
		if (!value) node.removeAttribute(attribute);
		else if (node.getAttribute(attribute) !== value) node.setAttribute(attribute, value);
	}
}

function create(part) {
	const node = part.tag ? document.createElement(part.tag) : document.createTextNode('');
	update(node, part);
	return node;
}

const matches = (node, part) => node.nodeName === (part.tag ? part.tag.toUpperCase() : '#text');

/** Make `parent` show `parts`, keeping its child nodes when their kinds already fit. */
export function patch(parent, parts) {
	const nodes = parent.childNodes;
	if (nodes.length === parts.length && parts.every((part, i) => matches(nodes[i], part))) {
		parts.forEach((part, i) => update(nodes[i], part));
	} else {
		parent.replaceChildren(...parts.map(create));
	}
}

/**
 * Make `container` hold one <i> per row ({ id, cls, parts }), in order.
 * The element of a subnet that is already shown is reused.
 */
export function patchRows(container, rows) {
	const shown = new Map(Array.from(container.children, (element) => [element.id, element]));
	const elements = rows.map((row) => {
		const element = shown.get(row.id) ?? Object.assign(document.createElement('i'), { id: row.id });
		if (element.className !== row.cls) element.className = row.cls;
		patch(element, row.parts);
		return element;
	});
	const current = container.children;
	if (elements.length !== current.length || elements.some((element, i) => current[i] !== element)) {
		container.replaceChildren(...elements);
	}
}
