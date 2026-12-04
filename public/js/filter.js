// The grep field after the command line: which subnets a query keeps.

/** One term of a query: a subnet number (72), a range (1-10) or text. */
function termTest(term, lineOf) {
  const range = /^(\d+)-(\d+)$/.exec(term);
  if (range) return (r) => r.sn >= Number(range[1]) && r.sn <= Number(range[2]);
  if (/^\d+$/.test(term)) return (r) => r.sn === Number(term);
  const text = term.toLowerCase();
  return (r) => `${r.name ?? ''}\n${lineOf(r)}`.toLowerCase().includes(text);
}

/**
 * Filter for a query of terms separated by blanks, commas or "|"; a subnet
 * passes when any term matches, and an empty query keeps everything. Numbers
 * mean subnets, not any line with that digit in it; other text is looked for in
 * the subnet's name and in its line as printed (`lineOf(row)`), like grep:
 * "now", "💀", "100.0%".
 */
export function grepFilter(query, lineOf) {
  const tests = query.split(/[\s,|]+/).filter(Boolean).map((term) => termTest(term, lineOf));
  return tests.length ? (r) => tests.some((test) => test(r)) : () => true;
}
