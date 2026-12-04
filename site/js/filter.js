// The `| grep` filter: space, comma or pipe separated terms; a row matches any term.
//   93        subnet 93 (also "sn93")
//   1-20      subnets 1 to 20
//   apex      name or symbol contains "apex" (when the data has names)

const NETUID = /^(?:sn)?(\d+)$/;
const RANGE = /^(\d+)-(\d+)$/;

/** Predicate over subnet records for the filter text; empty text matches all. */
export function matcher(text) {
  const terms = String(text).trim().toLowerCase().split(/[\s,|]+/).filter(Boolean);
  if (terms.length === 0) return () => true;
  const tests = terms.map((term) => {
    const range = RANGE.exec(term);
    if (range) {
      const [lo, hi] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b);
      return (s) => s.netuid >= lo && s.netuid <= hi;
    }
    const netuid = NETUID.exec(term);
    if (netuid) return (s) => s.netuid === Number(netuid[1]);
    return (s) => `${s.name ?? ''} ${s.symbol ?? ''}`.toLowerCase().includes(term);
  });
  return (s) => tests.some((test) => test(s));
}
