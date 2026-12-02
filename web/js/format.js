// Fixed-width number formatting, mirroring the printf-style output of the
// original tokenomics.py terminal table. Every helper returns a string and
// never throws: missing values render as a dash padded to the same width, so
// columns stay aligned when a data source lacks a field.

export const MISSING = '-';

export function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

// Right-align `s` in a field of `width` characters (like "%*s").
export function pad(s, width) {
  return String(s).padStart(width);
}

// "%<width>.<decimals>f"
export function fixed(v, width, decimals) {
  return pad(isNum(v) ? v.toFixed(decimals) : MISSING, width);
}

// A TAO-per-alpha price shown in milli-TAO per alpha: "13.992 mτ/α".
export function milli(v, width, decimals) {
  return fixed(isNum(v) ? v * 1000 : v, width, decimals);
}

// "%<width>.<decimals>f%%"
export function pct(v, width, decimals = 1) {
  return pad(isNum(v) ? `${v.toFixed(decimals)}%` : MISSING, width);
}

// Thousands with one decimal ("kα"): 1548712.3 -> "1548.7".
export function kilo(v, width, decimals = 1) {
  return fixed(isNum(v) ? v / 1000 : v, width, decimals);
}

// "3.85:1.00" when a >= b, else "1.00:2.00" (ratio of alpha in to alpha held).
export function ratio(a, b) {
  if (!isNum(a) || !isNum(b) || a <= 0 || b <= 0) return pad(MISSING, 9);
  return a >= b ? `${(a / b).toFixed(2)}:1.00` : `1.00:${(b / a).toFixed(2)}`;
}

// Compact TAO amount for tooltips: 65012 -> "65.0kτ".
export function ktao(v) {
  return isNum(v) ? `${(v / 1000).toFixed(1)}kτ` : MISSING;
}

// Days from a block count at 12 s per block.
export const BLOCKS_PER_DAY = 7200;
export function blocksToDays(blocks) {
  return isNum(blocks) ? blocks / BLOCKS_PER_DAY : NaN;
}

// "Wed Dec  2 12:37:41 AM UTC 2026" - the output of `date --utc`.
export function dateUtc(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return MISSING;
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const h = d.getUTCHours();
  const two = (n) => String(n).padStart(2, '0');
  const time = `${two(h % 12 || 12)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
  return `${days[d.getUTCDay()]} ${months[d.getUTCMonth()]} ${pad(d.getUTCDate(), 2)} `
    + `${time} ${h < 12 ? 'AM' : 'PM'} UTC ${d.getUTCFullYear()}`;
}

// "3 min ago" style age for the freshness indicator.
export function age(seconds) {
  if (!isNum(seconds) || seconds < 0) return MISSING;
  if (seconds < 90) return `${Math.round(seconds)} s`;
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}
