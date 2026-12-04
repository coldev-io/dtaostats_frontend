// Load dtaostats.json and/or dtaostats.csv and merge them into one row per subnet.
//
// Each canonical field names where it is found in the old files. A derivation is used when the
// field is missing, or always for `exact` ones (the CSV rounds those to 4 decimals while their
// inputs have full precision), provided all its inputs (`from`) are numbers; see README.md.

// The old script's miner share of emission: the old JSON `burnpct` is miner_burn/100 × 0.41.
const OLD_MINER_SHARE = 0.41;

export const FIELDS = {
  registered_at: { csv: 'registered_at' },
  price: { json: ['price', 'trading_price'], csv: 'price' },
  trading_price: { csv: 'trading_price', from: ['price'], derive: (r) => r.price },
  moving_price: {},
  dereg_eta_hours: {},
  low_price: {},
  low_pct: { csv: 'low_price/price%', exact: true, from: ['low_price', 'price'],
    derive: (r) => (r.low_price / r.price) * 100 },
  eq_price: {
    from: ['tao_in', 'alpha_in', 'alpha_held'],
    derive: (r) => (r.tao_in * r.alpha_in) / ((r.alpha_in + r.alpha_held) / 2) ** 2,
  },
  tao_in: {},
  alpha_in: {},
  alpha_out: {},
  alpha_held: {},
  alpha_protocol: {},
  alpha_burned: {},
  burned_pct: { csv: 'alpha_burned%', exact: true, from: ['alpha_burned', 'alpha_out'],
    derive: (r) => (r.alpha_burned / r.alpha_out) * 100 },
  alpha_ratio: { csv: 'alpha_in/alpha_held', from: ['alpha_in', 'alpha_held'],
    derive: (r) => r.alpha_in / r.alpha_held },
  tao_locked: {},
  tao_dereg_excess: {},
  liq_price: {},                                            // no single formula fits the old data
  liq_pct: { csv: 'liq_price/price%', exact: true, from: ['liq_price', 'price'],
    derive: (r) => (r.liq_price / r.price) * 100 },
  root_prop: {},
  yield_1d: { csv: 'yield_per_day%' },
  yield_7d: { csv: 'yield_per_week%' },
  yield_28d: { csv: 'yield_per_4week%' },
  yield_365d: { csv: 'yield_per_year%' },
  drop_1d: { csv: 'price_drop_one_day%' },
  drop_7d: { csv: 'price_drop_one_week%' },
  drop_28d: { csv: 'price_drop_four_weeks%' },
  net_yield_28d: { csv: 'net_yield_per_4week%' },
  miner_burn: { from: ['burnpct'], derive: (r) => (r.burnpct / OLD_MINER_SHARE) * 100 },
  est_yield_28d: { json: ['est_yield_28d', 'yield_4wpct'], csv: 'est_yield_per_4week%' },
};

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head = [], ...body] = rows.filter((r) => r.length > 1 || r[0] !== '');
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), cell(r[i])])));
}

function cell(s) {
  if (s === undefined) return null;
  const t = s.trim();
  if (t === '' || t === 'None' || t === 'null' || t === 'nan') return null;
  if (t === 'True' || t === 'False') return t === 'True';
  const n = Number(t);
  return Number.isNaN(n) ? t : n;
}

const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** Merge the parsed JSON (object or null) and CSV rows (array or null) into {meta, rows}. */
export function merge(json, csvRows) {
  const bySn = new Map();
  const meta = {};
  for (const [k, v] of Object.entries(json ?? {})) {
    const m = /^sn(\d+)$/.exec(k);
    if (m && v && typeof v === 'object') bySn.set(Number(m[1]), { json: v, csv: null });
    else meta[k] = v;
  }
  for (const r of csvRows ?? []) {
    if (!Number.isInteger(r.sn)) continue;
    const e = bySn.get(r.sn) ?? { json: null, csv: null };
    e.csv = r;
    bySn.set(r.sn, e);
  }
  const rows = [];
  for (const [sn, { json: j, csv: c }] of bySn) {
    const row = { ...(c ?? {}), ...(j ?? {}), sn };      // unknown fields pass through; sn stays the key
    for (const [name, src] of Object.entries(FIELDS)) {
      const keys = [...list(src.json ?? name).map((k) => j?.[k]), ...list(src.csv ?? name).map((k) => c?.[k])];
      const v = keys.find((x) => typeof x === 'number' && Number.isFinite(x));
      row[name] = v ?? null;
    }
    for (const [name, src] of Object.entries(FIELDS)) {
      if ((row[name] === null || src.exact) && src.derive && src.from.every((f) => Number.isFinite(row[f]))) {
        const v = src.derive(row);
        row[name] = Number.isFinite(v) ? v : null;
      }
    }
    rows.push(row);
  }
  rows.sort((a, b) => a.sn - b.sn);
  return { meta, rows };
}

/**
 * Fetch both files; either may be missing. Returns {meta, rows, source, modified, problems}:
 * `modified` is the file's Last-Modified (the data age when there is no JSON `time`), `problems`
 * lists files that arrived but could not be read.
 */
export async function load(base = '.') {
  const get = async (name, parse) => {
    let res;
    try {
      res = await fetch(`${base}/${name}`, { cache: 'no-cache' });
    } catch {
      return null;
    }
    if (!res.ok) return null;
    try {
      return {
        body: parse(await res.text()), source: res.headers.get('X-Data-Source'),
        modified: Date.parse(res.headers.get('Last-Modified') ?? '') / 1000,
      };
    } catch (e) {
      return { problem: `${name}: ${e.message}` };
    }
  };
  let [j, c] = await Promise.all([get('dtaostats.json', JSON.parse), get('dtaostats.csv', parseCsv)]);
  const problems = [j, c].filter((f) => f?.problem).map((f) => f.problem);
  if (j?.problem) j = null;
  if (c?.problem) c = null;
  if (!j && !c) throw new Error(problems.join('; ') || 'no dtaostats.json or dtaostats.csv');
  // Never mix sources (a local JSON with an upstream or sample CSV): keep the better one only.
  const rank = (f) => { const i = ['local', 'upstream', 'sample'].indexOf(f.source); return i < 0 ? 3 : i; };
  if (j && c && rank(j) !== rank(c)) {
    if (rank(j) < rank(c)) c = null;
    else j = null;
  }
  const kept = j ?? c;
  return { ...merge(j?.body, c?.body), source: kept.source, modified: kept.modified, problems };
}
