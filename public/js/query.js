// View state: filter expressions, sorting and the URL that encodes them.
// Pure functions only; main.js wires them to the DOM.
//
// Filter syntax (terms are AND-ed, prefix ! or - negates a term):
//   93  1,3,5  10-20        subnet numbers / ranges
//   apy>100  tao_in<=500    column comparisons, in the units shown in the table
//   underwater dereg immune young pinned uw     flags

const OPS = ['>=', '<=', '!=', '>', '<', '='];
const norm = (s) => String(s).toLowerCase().replace(/[\s_.%:/]+/g, '');

const FLAGS = {
  underwater: (r) => r._v.underwater === true,
  uw: (r) => r._v.underwater === true,
  dereg: (r, ctx) => ctx.dereg.get(r.sn)?.now === true,
  now: (r, ctx) => ctx.dereg.get(r.sn)?.now === true,
  immune: (r, ctx) => ctx.dereg.get(r.sn)?.immune === true,
  skull: (r, ctx) => ctx.dereg.get(r.sn)?.marker === '💀',
  '💀': (r, ctx) => ctx.dereg.get(r.sn)?.marker === '💀',
  young: (r, ctx) => ctx.dereg.get(r.sn)?.marker === '+',
  '+': (r, ctx) => ctx.dereg.get(r.sn)?.marker === '+',
  pinned: (r, ctx) => ctx.pinned.has(r.sn),
};

/** Find a column by id, label or source key (case/punctuation-insensitive). */
export function findColumn(columns, name) {
  const n = norm(name);
  return columns.find((c) => norm(c.id) === n)
    || columns.find((c) => norm(c.label) === n)
    || columns.find((c) => (c.src || []).some((k) => norm(k) === n))
    || null;
}

/**
 * Parse a filter string into predicates. Returns { predicates, errors };
 * unknown terms are reported, not silently ignored.
 */
export function parseFilter(text, columns) {
  const predicates = [];
  const errors = [];
  for (const raw of String(text || '').trim().split(/\s+/).filter(Boolean)) {
    let term = raw;
    let negate = false;
    if (/^[!-]./.test(term) && !/^-\d/.test(term)) { negate = true; term = term.slice(1); }
    let pred = null;
    if (/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(term)) {
      const ranges = term.split(',').map((p) => p.split('-').map(Number));
      pred = (r) => ranges.some(([a, b = a]) => r.sn >= a && r.sn <= b);
    } else if (Object.hasOwn(FLAGS, term.toLowerCase())) {
      pred = FLAGS[term.toLowerCase()];
    } else {
      const op = OPS.find((o) => term.includes(o) && term.indexOf(o) > 0);
      if (op) {
        const [name, valueText] = [term.slice(0, term.indexOf(op)), term.slice(term.indexOf(op) + op.length)];
        const col = findColumn(columns, name);
        const value = valueText.trim() === '' ? NaN : Number(valueText.replace(/%$/, ''));
        if (!col) errors.push(`unknown column "${name}"`);
        else if (!Number.isFinite(value)) {
          errors.push(valueText ? `"${valueText}" is not a number` : `"${raw}" needs a number (no space after ${op})`);
        }
        else {
          const scale = col.scale ?? 1;
          pred = (r) => {
            const v = r._v[col.id];
            if (typeof v !== 'number') return false;
            const d = v * scale;
            switch (op) {
              case '>': return d > value;
              case '<': return d < value;
              case '>=': return d >= value;
              case '<=': return d <= value;
              case '=': return Math.abs(d - value) < 1e-9 * Math.max(1, Math.abs(value));
              default: return Math.abs(d - value) >= 1e-9 * Math.max(1, Math.abs(value));
            }
          };
        }
      } else errors.push(`unknown filter term "${raw}"`);
    }
    if (pred) predicates.push(negate ? (r, ctx) => !pred(r, ctx) : pred);
  }
  return { predicates, errors };
}

export const applyFilter = (rows, predicates, ctx) => rows.filter((r) => predicates.every((p) => p(r, ctx)));

/**
 * Stable sort by one column. Missing values always go last, whatever the
 * direction, so "sort ascending" never starts with a block of blanks.
 */
export function sortRows(rows, key, dir, then = null) {
  const sign = dir === 'desc' ? -1 : 1;
  // ties keep the same order in both directions, as Python's sorted(reverse=True) does:
  // by the `then` column ascending if given, else by subnet number
  const tie = (a, b) => {
    const ta = then ? a._v[then] : null;
    const tb = then ? b._v[then] : null;
    return typeof ta === 'number' && typeof tb === 'number' && ta !== tb ? ta - tb : a.sn - b.sn;
  };
  return rows
    .map((r, i) => [r, i])
    .sort(([a, ia], [b, ib]) => {
      const va = a._v[key];
      const vb = b._v[key];
      const na = va === null || va === undefined || Number.isNaN(va);
      const nb = vb === null || vb === undefined || Number.isNaN(vb);
      if (na || nb) return na === nb ? ia - ib : na ? 1 : -1;
      let c;
      if (typeof va === 'number' && typeof vb === 'number') c = va - vb;
      else if (typeof va === 'boolean' && typeof vb === 'boolean') c = Number(va) - Number(vb);
      else c = String(va).localeCompare(String(vb));
      return c === 0 ? tie(a, b) : c * sign;
    })
    .map(([r]) => r);
}

/** Read view state from location.search (falls back to the legacy page name). */
export function decodeState(search, legacy = null) {
  const p = new URLSearchParams(search);
  const state = { sort: null, q: p.get('q') || '', hide: null, view: p.get('view') === 'table' ? 'table' : 'text' };
  const key = p.get('sort');
  if (key) state.sort = { key, dir: p.get('dir') === 'desc' ? 'desc' : 'asc' };
  else if (legacy) state.sort = legacy;
  if (p.has('hide')) state.hide = p.get('hide').split(',').filter(Boolean);
  return state;
}

/** Encode view state; default values are left out to keep permalinks short. */
export function encodeState({ sort, q, hide, view }, defaults) {
  const p = new URLSearchParams();
  if (sort && !(defaults.sort && sort.key === defaults.sort.key && sort.dir === defaults.sort.dir)) {
    p.set('sort', sort.key);
    p.set('dir', sort.dir);
  }
  if (q) p.set('q', q);
  if (hide && hide.join(',') !== (defaults.hide || []).join(',')) p.set('hide', hide.join(','));
  if (view === 'table') p.set('view', 'table');
  const s = p.toString();
  return s ? `?${s}` : '';
}
