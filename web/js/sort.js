// Sorting. A sort is named like the old per-sort pages of dtaostats.io:
// the column key followed by `d` for the column's own order ("priced",
// "tao_ind") or `u` for the reverse ("priceu").

import { isNum } from './format.js';

/** The order of the landing page: best estimated 4-week yield first. */
export const DEFAULT_SORT = 'est_yieldu';

/** Split a sort name into its column and direction; undefined when no sortable column matches. */
export function parseSort(name, columns) {
	const match = /^(.+)([du])$/.exec(name ?? '');
	const column = match && columns.find((col) => col.key === match[1] && col.sort);
	return column ? { column, reversed: match[2] === 'u' } : undefined;
}

/** The sort a click on `column` selects: its own order first, the reverse when it is already active. */
export function nextSort(column, current) {
	const flip = current.column === column && !current.reversed;
	return column.key + (flip ? 'u' : 'd');
}

/** True when the sort lists high values first. */
export const isDescending = ({ column, reversed }) => Boolean(column.desc) !== reversed;

/**
 * A sorted copy of `rows`. Rows without a value go last in either direction
 * and equal values stay in subnet order, as on the original site.
 */
export function sortRows(rows, sort) {
	const sign = isDescending(sort) ? -1 : 1;
	const value = sort.column.sort;
	return [...rows].sort((a, b) => {
		const x = value(a);
		const y = value(b);
		if (!isNum(x) || !isNum(y)) return (isNum(y) - isNum(x)) || a.sn - b.sn;
		return sign * (x - y) || a.sn - b.sn;
	});
}
