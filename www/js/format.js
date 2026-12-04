// Number formatting that reproduces Python's '%W.Pf', which tokenomics.py uses for every cell.

// Python rounds an exact binary tie half-to-even; Number.toFixed rounds it away from zero.
// A tie at precision p is only possible when x has at most p+1 decimals, so detect that case.
function pyFixed(x, p) {
  const s = x.toFixed(p);
  const longer = x.toFixed(p + 1);
  if (!longer.endsWith('5') || Number(longer) !== x) return s;
  const down = Number(longer.slice(0, -1));                 // truncated toward zero
  const lastDigit = Number(down.toFixed(p).slice(-1));
  return lastDigit % 2 === 0 ? down.toFixed(p) : s;
}

const missing = (v) => v === null || v === undefined || !Number.isFinite(v);

/** '%{w}.{p}f', or '-' right-aligned in the same width when the value is missing. */
export function fix(v, w, p) {
  return (missing(v) ? '-' : pyFixed(v, p)).padStart(w);
}

/** fix() followed by a suffix; a missing value pads the suffix too, so columns stay aligned. */
export function fixUnit(v, w, p, unit) {
  return missing(v) ? '-'.padStart(w) + ' '.repeat(unit.length) : pyFixed(v, p).padStart(w) + unit;
}

export function int(v, w = 0) {
  return (missing(v) ? '-' : String(v)).padStart(w);
}

export const isNum = (v) => !missing(v);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ESC[c]);

/** `date --utc` output, e.g. 'Fri Dec  4 02:26:27 AM UTC 2026'. */
export function dateUtc(seconds) {
  const d = new Date(seconds * 1000);
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  const h = d.getUTCHours();
  const two = (n) => String(n).padStart(2, '0');
  return `${day} ${mon} ${String(d.getUTCDate()).padStart(2)} ${two(h % 12 || 12)}:${two(d.getUTCMinutes())}:` +
    `${two(d.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'} UTC ${d.getUTCFullYear()}`;
}
