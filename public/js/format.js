// Number and date formatting. The output mirrors what the original
// dtaostats.io page prints, so the numbers look and align the same.

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Fixed decimals, or '' when the value is missing. */
export function fixed(value, digits = 1) {
  return isNum(value) ? value.toFixed(digits) : '';
}

/** Percentage with a trailing '%' (value is already in percent). */
export function pct(value, digits = 1) {
  return isNum(value) ? `${value.toFixed(digits)}%` : '';
}

/** Price in milli-TAO per alpha, e.g. 0.0140374 -> "14.037 mτ/α". */
export function mtao(price, digits = 3) {
  return isNum(price) ? `${(price * 1000).toFixed(digits)} mτ/α` : '';
}

/** Value per 1000, e.g. 1546245.8 -> "1546.2". */
export function kilo(value, digits = 1) {
  return isNum(value) ? (value / 1000).toFixed(digits) : '';
}

/** "a:b" normalised so the smaller side is 1.00, e.g. "1.00:2.00" or "3.84:1.00". */
export function ratio(a, b) {
  if (!isNum(a) || !isNum(b) || a <= 0 || b <= 0) return '';
  return a >= b ? `${(a / b).toFixed(2)}:1.00` : `1.00:${(b / a).toFixed(2)}`;
}

/** Left-pad to a width, as the original fixed-width layout does ("= 0.1%"). */
export const pad = (text, width) => (text ? text.padStart(width) : '');

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');

/** Unix seconds -> `date --utc` style, e.g. "Wed Dec  2 02:56:13 AM UTC 2026". */
export function utcDate(seconds) {
  if (!isNum(seconds)) return '';
  const d = new Date(seconds * 1000);
  const h = d.getUTCHours();
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} `
    + `${two(h % 12 || 12)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'} `
    + `UTC ${d.getUTCFullYear()}`;
}

/** Compact age, e.g. 42 -> "42s", 300 -> "5m", 7200 -> "2h". */
export function age(seconds) {
  if (!isNum(seconds)) return '';
  const s = Math.max(0, Math.round(seconds));
  if (s < 120) return `${s}s`;
  if (s < 7200) return `${Math.round(s / 60)}m`;
  if (s < 172800) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}
