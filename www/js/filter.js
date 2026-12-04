// `grep` for the subnet lines.
//
// Numbers, ranges and snNN select subnets by number ("1 19 64", "120-133",
// "sn72"); anything else is a case-insensitive regular expression matched
// against the line as it reads on screen ("💀", "now", "100.0%  ").

const SN_TOKEN = /^(?:sn)?(\d+)(?:-(?:sn)?(\d+))?$/i;

/**
 * Build a predicate (record, text) => bool from a pattern, or throw a
 * SyntaxError for a bad regular expression. An empty pattern matches all.
 */
export function makeFilter(pattern) {
  const p = String(pattern ?? '').trim();
  if (!p) return null;
  const tokens = p.split(/[\s,]+/);
  if (tokens.every((t) => SN_TOKEN.test(t))) {
    const ranges = tokens.map((t) => {
      const [, a, b] = SN_TOKEN.exec(t);
      return [Number(a), Number(b ?? a)].sort((x, y) => x - y);
    });
    return (r) => ranges.some(([lo, hi]) => r.sn >= lo && r.sn <= hi);
  }
  const re = new RegExp(p, 'iu');
  return (_r, text) => re.test(text);
}
