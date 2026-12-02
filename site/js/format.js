// Fixed-width number formatting, mirroring the printf-style output of the
// original tokenomics script so columns line up in a monospace grid.

export const MISSING = '-';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** `value` with `decimals` places, right-aligned to `width`; "-0.0" becomes "0.0". */
export function fixed(value, decimals, width = 0) {
  if (!isNum(value)) return MISSING.padStart(width);
  let text = value.toFixed(decimals);
  if (/^-0\.?0*$/.test(text)) text = text.slice(1);
  return text.padStart(width);
}

/** Percentage: `fixed()` plus a trailing "%" inside `width`. */
export function pct(value, decimals, width = 0) {
  if (!isNum(value)) return MISSING.padStart(width);
  return `${fixed(value, decimals, Math.max(width - 1, 0))}%`;
}

/** Price in milli-TAO per alpha, e.g. 0.0140456 -> "14.046 mτ/α". */
export function mtao(price, decimals = 3, numWidth = 0) {
  if (!isNum(price)) return `${MISSING.padStart(numWidth)} mτ/α`;
  return `${fixed(price * 1000, decimals, numWidth)} mτ/α`;
}

/** Amount in thousands, e.g. 1545991.3 -> "1546.0". */
export function kilo(value, decimals = 1, width = 0) {
  return isNum(value) ? fixed(value / 1000, decimals, width) : MISSING.padStart(width);
}

/** "1.00:2.00" style ratio of alpha in the pool to alpha held, smaller side as 1.00. */
export function ratio(alphaIn, alphaHeld) {
  if (!isNum(alphaIn) || !isNum(alphaHeld) || alphaIn <= 0 || alphaHeld <= 0) return '    -    ';
  return alphaIn >= alphaHeld
    ? `${(alphaIn / alphaHeld).toFixed(2)}:1.00`
    : `1.00:${(alphaHeld / alphaIn).toFixed(2)}`;
}

/** Compact TAO amount for tooltips: 65240 -> "65.2kτ". */
export function compactTao(value) {
  if (!isNum(value)) return MISSING;
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(1)}Mτ`;
  if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(1)}kτ`;
  return `${value.toFixed(1)}τ`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');

/** Unix seconds rendered like `date --utc`: "Wed Dec  2 07:16:45 AM UTC 2026". */
export function utcDate(unixSeconds) {
  if (!isNum(unixSeconds)) return 'date: invalid date';
  const d = new Date(unixSeconds * 1000);
  const hours = d.getUTCHours();
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} `
    + `${two(h12)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${hours < 12 ? 'AM' : 'PM'} UTC ${d.getUTCFullYear()}`;
}

/** Human age of a duration in seconds: "45s", "12m", "2h 05m", "3d 4h". */
export function age(seconds) {
  if (!isNum(seconds) || seconds < 0) return '?';
  const s = Math.floor(seconds);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${two(Math.floor((s % 3600) / 60))}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape text for safe use in HTML content and attribute values. */
export function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}
