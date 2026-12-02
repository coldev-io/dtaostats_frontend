// Pure formatting helpers. No DOM access, so they can be unit-tested in Node.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Escape a value for safe interpolation into HTML text or attribute values. */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Fixed decimals; empty string for missing / non-finite values. */
export function fixed(v, decimals) {
  if (!isNum(v)) return '';
  const s = v.toFixed(decimals);
  // avoid "-0.0": the reference output prints it, but it reads like a sign error
  return /^-0\.?0*$/.test(s) ? s.slice(1) : s;
}

export const pct = (v, decimals = 1) => (isNum(v) ? `${fixed(v, decimals)}%` : '');

/** Price in milli-TAO per alpha, e.g. 0.01399 -> "13.990 mτ/α". */
export const mtao = (v, decimals = 3) => (isNum(v) ? `${fixed(v * 1000, decimals)} mτ/α` : '');

/** Thousands with one decimal, e.g. 1548665.7 -> "1548.7". */
export const kilo = (v, decimals = 1) => (isNum(v) ? fixed(v / 1000, decimals) : '');

/** α_in/α_held ratio in the "1.00:2.00" / "3.92:1.00" notation of the reference site. */
export function ratio(v) {
  if (!isNum(v) || v <= 0) return '';
  return v >= 1 ? `${fixed(v, 2)}:1.00` : `1.00:${fixed(1 / v, 2)}`;
}

/** Compact τ amount, e.g. 64941 -> "64.9kτ" (used in the market-cap tooltip). */
export const ktao = (v) => (isNum(v) ? `${fixed(v / 1000, 1)}kτ` : '');

/**
 * Generic formatter for fields the frontend does not know yet (added by a newer
 * backend). Chooses a precision from the magnitude so any number stays readable.
 */
export function auto(v) {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (v === null || v === undefined) return '';
  if (!isNum(v)) return String(v).slice(0, 40);
  const a = Math.abs(v);
  if (Number.isInteger(v) && a < 1e9) return String(v);
  if (a === 0) return '0';
  if (a >= 1e5) return fixed(v, 0);
  if (a >= 100) return fixed(v, 1);
  if (a >= 1) return fixed(v, 3);
  if (a >= 1e-4) return v.toPrecision(4);
  return v.toExponential(2);
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n) => String(n).padStart(2, '0');

/** Mimics GNU `date --utc` (en_US): "Tue Dec  1 10:57:51 PM UTC 2026". */
export function dateUtc(epochSeconds) {
  if (!isNum(epochSeconds)) return '';
  const d = new Date(epochSeconds * 1000);
  const h = d.getUTCHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, ' ')} `
    + `${pad2(h12)}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'} UTC ${d.getUTCFullYear()}`;
}

/** Human readable duration: 42s, 3m 05s, 2h 10m, 3d 4h. */
export function duration(seconds) {
  if (!isNum(seconds)) return '';
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${pad2(s % 60)}s`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${pad2(Math.floor((s % 3600) / 60))}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}
