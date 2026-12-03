// The `--sn` filter: a list of subnet numbers and ranges, e.g. "1,19,64-70 100-".

/**
 * Parse the filter text. Items are separated by commas or spaces; an item is a
 * number ("64"), a range ("64-70") or an open range ("100-", "-20").
 * Returns `matches(sn)` and `valid`, false when an item could not be read.
 * Unreadable items are skipped, and a filter without readable items matches everything.
 */
export function parseFilter(text) {
	const ranges = [];
	let valid = true;
	for (const item of text.split(/[\s,]+/).filter(Boolean)) {
		const match = /^(\d*)(-?)(\d*)$/.exec(item);
		if (!match || (match[1] === '' && match[3] === '')) {
			valid = false;
			continue;
		}
		const [, from, dash, to] = match;
		const low = from === '' ? 0 : Number(from);
		const high = dash === '' ? low : to === '' ? Infinity : Number(to);
		ranges.push([Math.min(low, high), Math.max(low, high)]);
	}
	const matches = ranges.length === 0
		? () => true
		: (sn) => ranges.some(([low, high]) => sn >= low && sn <= high);
	return { matches, valid };
}
