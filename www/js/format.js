// Number formatting that reproduces Python's '%W.Pf', which tokenomics.py uses for every cell.

// Both round the exact binary value of x. They differ only on an exact tie (e.g. 0.125, but not
// 0.65, whose double is 0.6500000000000000222…): Python rounds it half-to-even, toFixed away
// from zero. toFixed(100) gives the exact expansion for the magnitudes we print.
function pyFixed(x, p) {
  const s = x.toFixed(p);
  const exact = x.toFixed(100);
  const i = exact.indexOf('.') + p + 1;                     // first digit beyond precision p
  if (exact[i] !== '5' || /[1-9]/.test(exact.slice(i + 1))) return s;
  const truncated = exact.slice(0, p ? i : i - 1);          // toward zero
  return Number(truncated.at(-1)) % 2 === 0 ? truncated : s;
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
