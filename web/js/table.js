// Lays the page out as plain data: every line is a list of parts,
// { text } or { tag, text, href, title, cls }. dom.js puts the parts on the
// page and `lineText` turns them into plain text, so the layout can be
// tested and compared with the original site without a browser.

import { COLUMNS } from './columns.js';
import { cells, isNum } from './format.js';
import { isDescending, nextSort, sortRows } from './sort.js';

const text = (value) => ({ text: value });
const width = (parts) => parts.reduce((n, part) => n + cells(part.text), 0);
const sameKind = (a, b) => a.tag === b.tag && a.href === b.href && a.title === b.title && a.cls === b.cls;

/** Join neighbours that only differ in text (two cells under one tooltip become one element) and drop empty parts. */
function merge(parts) {
	const merged = [];
	for (const part of parts) {
		const last = merged.at(-1);
		if (part.text === '') continue;
		if (last && sameKind(last, part)) last.text += part.text;
		else merged.push({ ...part });
	}
	return merged;
}

/** A line as the plain text a terminal would show. */
export const lineText = (parts) => parts.map((part) => part.text).join('');

function headerLine(extra, sort, data, ctx) {
	return merge(COLUMNS.flatMap((col, i) => {
		const active = col === sort.column;
		const title = typeof col.title === 'function' ? col.title(data) : col.title;
		const label = col.sort
			? {
				tag: 'a',
				text: col.label,
				href: ctx.sortHref(nextSort(col, sort)),
				title: active ? `${title} (sorted ${isDescending(sort) ? 'high to low' : 'low to high'}, click to reverse)` : title,
				cls: active ? 'sorted' : undefined,
			}
			: text(col.label);
		return [text(' '.repeat(col.gap + extra[i])), label, text(col.tail ?? '')];
	}));
}

function footerLine({ block, totals }) {
	const { taoIn, taoLocked } = totals;
	const perBlock = (value, describe) => (isNum(value) ? `, ${describe(value.toFixed(3))}` : '');
	return [text(
		(isNum(block) ? `block #${block}: ` : '')
		+ `τ in pools: ${taoIn.toFixed(1)} total, ${taoLocked.toFixed(1)} locked (${(taoIn > 0 ? 100 * taoLocked / taoIn : 0).toFixed(1)}%)`
		+ perBlock(totals.emission, (v) => `emission ${v} τ/block`)
		+ perBlock(totals.rootSelling, (v) => `root selling ${v} τ/block`)
		+ perBlock(totals.chainBuys, (v) => `chain buys ${v} τ/block`)
		+ perBlock(totals.burned, (v) => `${v} τ/block burned (as alpha)`)
		+ perBlock(totals.lockedIncrease, (v) => `${v} τ/block increase of locked τ`),
	)];
}

/**
 * The header line, one line per visible subnet and the footer line.
 *
 *   data  result of normalize()
 *   view  { sort: { column, reversed }, matches: (sn) => boolean, target: element id of the marked row }
 *   ctx   { align, taostatsUrl, sortHref: (sortName) => href }
 */
export function layout(data, view, ctx) {
	const cellsOf = new Map(data.rows.map((row) => [row, COLUMNS.map((col) => col.cell(row, ctx))]));
	// Widths come from all rows, not the visible ones, so filtering never moves a column.
	const widths = COLUMNS.map((col, i) => (ctx.align
		? Math.max(col.width, ...data.rows.map((row) => width(cellsOf.get(row)[i])))
		: col.width));
	const hidden = view.sort.column.hide ?? (() => false);
	const visible = sortRows(data.rows.filter((row) => view.matches(row.sn) && !hidden(row)), view.sort);

	// Sorted by price, the original marks every subnet whose αin:αheld ratio
	// beats all those listed above it: the best pool backing for its price.
	const byPrice = view.sort.column.key === 'price';
	let bestRatio = -Infinity;

	const rows = visible.map((row) => {
		const id = `sn${row.sn}`;
		const classes = [];
		if (byPrice && row.ratio > bestRatio) {
			bestRatio = row.ratio;
			classes.push('highlight');
		}
		if (id === view.target) classes.push('target');
		const parts = cellsOf.get(row).flatMap((cell, i) => [text(' '.repeat(Math.max(0, widths[i] - width(cell)))), ...cell]);
		return { id, cls: classes.join(' '), parts: merge(parts) };
	});

	return {
		header: headerLine(widths.map((w, i) => w - COLUMNS[i].width), view.sort, data, ctx),
		rows,
		footer: footerLine(data),
	};
}
