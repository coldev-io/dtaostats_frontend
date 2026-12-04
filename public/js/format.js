// Number and date formatting. dtaostats.io prints every value in a fixed
// width (Python's f"{value:8.1f}"), which is what lines the columns up, so
// these helpers take the same width and decimals and return blanks of that
// width when a value is missing.

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export const blank = (width) => ' '.repeat(Math.max(0, width));

/**
 * value.toFixed(digits) the way Python prints it, since Python prints dtaostats.io:
 * an exact tie goes to the even digit ("0.2" for 0.25, where toFixed says "0.3"),
 * and -0 keeps its sign. A double is a tie exactly when value * 2^(digits + 1) is
 * an odd integer; toFixed then rounded up, so an odd last digit steps back by one.
 */
function pythonFixed(value, digits) {
  const text = value.toFixed(digits);
  const scaled = Math.abs(value) * 2 ** (digits + 1);
  const last = text.length - 1;
  if (Number.isInteger(scaled) && scaled % 2 === 1 && text.charCodeAt(last) % 2 === 1) {
    return text.slice(0, last) + (Number(text[last]) - 1);
  }
  return Object.is(value, -0) ? `-${text}` : text;
}

/** Fixed decimals, right-aligned in `width`. */
export function fixed(value, digits = 1, width = 0) {
  return isNum(value) ? pythonFixed(value, digits).padStart(width) : blank(width);
}

/** Percentage with one decimal and a trailing '%' (the value is already in percent). */
export function pct(value, width = 0) {
  return isNum(value) ? `${fixed(value, 1, width)}%` : blank(width + 1);
}

const MTAO = ' mτ/α';

/** Price in milli-TAO per alpha, e.g. 0.0140374 -> "14.037 mτ/α". */
export function mtao(price, digits = 3, width = 0) {
  return isNum(price) ? fixed(price * 1000, digits, width) + MTAO : blank(width + MTAO.length);
}

/** Value per 1000 with one decimal, e.g. 1546245.8 -> "1546.2". */
export function kilo(value, width = 0) {
  return isNum(value) ? fixed(value / 1000, 1, width) : blank(width);
}

/** "a:b" normalised so the smaller side is 1.00, e.g. "1.00:2.00" or "3.84:1.00". */
export function ratio(a, b) {
  if (!isNum(a) || !isNum(b) || a <= 0 || b <= 0) return blank(9);
  return a >= b ? `${(a / b).toFixed(2)}:1.00` : `1.00:${(b / a).toFixed(2)}`;
}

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
