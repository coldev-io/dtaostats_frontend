// printf-style helpers shared by the column table and the status lines.
// A missing value (anything that is not a finite number) renders as blanks of
// the same width, so a row with gaps still lines up.

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** `prefix + %{width}.{decimals}f + suffix`, or blanks of that width when `v` is missing. */
export function num(v, width, decimals, prefix = '', suffix = '') {
	if (!isNum(v)) return ' '.repeat(prefix.length + width + suffix.length);
	return prefix + v.toFixed(decimals).padStart(width) + suffix;
}

/** Terminal cells a string occupies: code points outside the BMP (emoji) take two. */
export function cells(text) {
	let n = 0;
	for (const ch of text) n += ch.codePointAt(0) > 0xffff ? 2 : 1;
	return n;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Unix seconds as `date --utc` prints them: "Thu Dec  3 08:46:25 AM UTC 2026". */
export function utcDate(seconds) {
	const d = new Date(seconds * 1000);
	if (!isNum(seconds) || Number.isNaN(d.getTime())) return '';
	const two = (n) => String(n).padStart(2, '0');
	const hour = d.getUTCHours();
	return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} `
		+ `${two(hour % 12 || 12)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${hour < 12 ? 'AM' : 'PM'} `
		+ `UTC ${d.getUTCFullYear()}`;
}

/** A duration in the largest unit that keeps it readable: "45 s", "17 min", "3 h", "2 d". */
export function duration(seconds) {
	if (seconds < 120) return `${Math.round(seconds)} s`;
	if (seconds < 7200) return `${Math.round(seconds / 60)} min`;
	if (seconds < 172800) return `${Math.round(seconds / 3600)} h`;
	return `${Math.round(seconds / 86400)} d`;
}
