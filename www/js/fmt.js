// Number formatting that prints what Python's "%W.Pf" prints.
//
// Number.prototype.toFixed already rounds the exact binary value, as Python
// does; the two differ only when that value lies exactly halfway (2.5, 0.125):
// Python rounds half to even, toFixed rounds away from zero. Python also keeps
// the sign of -0.0.

export function fixed(x, prec) {
  if (!Number.isFinite(x)) return x !== x ? 'nan' : x > 0 ? 'inf' : '-inf';
  const neg = x < 0 || Object.is(x, -0);
  const a = Math.abs(x);
  let s = a.toFixed(prec);
  // An exact tie shows up as "5" followed only by zeros in a longer expansion.
  const long = a.toFixed(Math.min(prec + 30, 100));
  const tail = long.slice(long.length - 30);
  if (/^50*$/.test(tail)) {
    const lastDigit = Number(s[s.length - 1]);
    if (lastDigit % 2 === 1) s = (a - 0.5 * 10 ** -prec).toFixed(prec); // round down to the even neighbour
  }
  return (neg ? '-' : '') + s;
}

/** Python "%{width}.{prec}f" */
export function f(x, width, prec) {
  return fixed(x, prec).padStart(width);
}

/** Python "%{width}s" (right aligned) */
export function s(text, width) {
  return String(text).padStart(width);
}

/** Python "%d" for a float that was rounded first: "%.0f" */
export function d0(x) {
  return fixed(x, 0);
}
