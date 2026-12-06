// Reads dtaostats.json and/or dtaostats.csv into one list of subnet records.
//
// Record fields (all numbers; a field the files do not carry is undefined):
//   sn, price, trading_price, moving_price, registered_at, low_price, eq_price,
//   tao_in, alpha_in, alpha_out, alpha_held, alpha_protocol, alpha_burned,
//   tao_locked, tao_dereg_excess, liq_price, root_prop, dpy, wpy, fpy, apy,
//   drop_1d, drop_7d, drop_28d, net_yield, miner_burn, est_yield
// plus `dereg` (text for the dereg column, e.g. "now" or "16H") when given.
//
// Today's dtaostats.io writes only part of this in each file: the CSV has
// every column except block and time, the JSON has block, time and the pool
// numbers. Where both have a value the JSON wins.

// CSV column -> record field. Ratio columns of the CSV (low%, burn%,
// αin:αheld, liq%) are not read: they are rounded to 4 decimals there and are
// recomputed from the full-precision inputs instead.
const CSV_FIELDS = {
  sn: 'sn',
  registered_at: 'registered_at',
  price: 'price',
  trading_price: 'trading_price',
  moving_price: 'moving_price',
  low_price: 'low_price',
  eq_price: 'eq_price',
  tao_in: 'tao_in',
  alpha_in: 'alpha_in',
  alpha_out: 'alpha_out',
  alpha_held: 'alpha_held',
  alpha_protocol: 'alpha_protocol',
  alpha_burned: 'alpha_burned',
  tao_locked: 'tao_locked',
  tao_dereg_excess: 'tao_dereg_excess',
  liq_price: 'liq_price',
  root_prop: 'root_prop',
  'yield_per_day%': 'dpy',
  'yield_per_week%': 'wpy',
  'yield_per_4week%': 'fpy',
  'yield_per_year%': 'apy',
  'price_drop_one_day%': 'drop_1d',
  'price_drop_one_week%': 'drop_7d',
  'price_drop_four_weeks%': 'drop_28d',
  'net_yield_per_4week%': 'net_yield',
  miner_burn: 'miner_burn',
  'est_yield_per_4week%': 'est_yield',
  dereg: 'dereg',
};

// JSON key -> record field, for keys whose name differs from the field.
const JSON_ALIASES = {
  yield_4wpct: 'est_yield',
  // burnpct is the burned share of all α emission (miners get 41%); the page
  // shows it as a share of the miners' part. Converted in fromJson().
  burnpct: null,
};

// Share of each block's α emission that goes to miners.
export const MINER_SHARE = 0.41;

const TEXT_FIELDS = new Set(['dereg']);

function num(v) {
  if (v === null || v === undefined || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}

const SUMMARY = ['emission', 'root_selling', 'burned', 'locked_increase'];

/**
 * The per-subnet objects of a JSON document as [sn, object] pairs. Today's
 * file has them as "sn93": {...}; a list under "subnets" (with "netuid" or
 * "sn") or an object under "subnets" keyed by number is read as well.
 */
function subnetEntries(doc) {
  const isObj = (v) => typeof v === 'object' && v !== null;
  const out = [];
  for (const [key, val] of Object.entries(doc)) {
    const m = /^sn(\d+)$/.exec(key);
    if (m && isObj(val)) out.push([Number(m[1]), val]);
  }
  const list = doc.subnets;
  if (Array.isArray(list)) {
    for (const val of list) if (isObj(val) && num(val.netuid ?? val.sn) !== undefined) out.push([num(val.netuid ?? val.sn), val]);
  } else if (isObj(list)) {
    for (const [key, val] of Object.entries(list)) if (isObj(val) && /^(sn)?\d+$/.test(key)) out.push([Number(key.replace('sn', '')), val]);
  }
  return out;
}

/** Parse dtaostats.json text. Returns {block, time, summary, subnets: [record]} */
export function fromJson(text) {
  const doc = typeof text === 'string' ? JSON.parse(text) : text;
  const out = { block: num(doc.block), time: num(doc.time), summary: {}, subnets: [] };
  for (const key of SUMMARY) if (num(doc[key]) !== undefined) out.summary[key] = num(doc[key]);
  for (const [sn, val] of subnetEntries(doc)) {
    const rec = { sn };
    for (const [k, v] of Object.entries(val)) {
      if (k in JSON_ALIASES) {
        if (JSON_ALIASES[k]) rec[JSON_ALIASES[k]] = num(v);
        continue;
      }
      const field = CSV_FIELDS[k] ?? k; // CSV column names are understood too
      if (field === 'sn' || field === 'netuid') continue;
      if (TEXT_FIELDS.has(field)) {
        if (v !== null && v !== undefined) rec[field] = String(v);
      } else {
        const n = num(v);
        if (n !== undefined) rec[field] = n;
      }
    }
    if (rec.miner_burn === undefined && num(val.burnpct) !== undefined) {
      rec.miner_burn = (num(val.burnpct) / MINER_SHARE) * 100;
    }
    out.subnets.push(rec);
  }
  return out;
}

/** Split one CSV line (RFC 4180 quoting, which dtaostats.csv does not need but may get). */
function splitCsvLine(line) {
  const cells = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}

/** Parse dtaostats.csv text. Returns {subnets: [record]} */
export function fromCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return { subnets: [] };
  const head = splitCsvLine(lines[0]).map((h) => h.trim());
  const subnets = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const rec = {};
    head.forEach((h, i) => {
      const field = CSV_FIELDS[h];
      if (!field) return;
      if (TEXT_FIELDS.has(field)) {
        if (cells[i]) rec[field] = cells[i];
      } else {
        const n = num(cells[i]);
        if (n !== undefined) rec[field] = n;
      }
    });
    if (rec.sn !== undefined) subnets.push(rec);
  }
  return { subnets };
}

/**
 * Merge the parsed files into one snapshot:
 * {block, time, summary, subnets: [record] in file order}.
 * The file order is the order the rows are written in (by price today); it
 * decides the order of equal values when sorting, as on dtaostats.io.
 */
export function merge(json, csv) {
  const bySn = new Map();
  const order = [];
  const add = (rec) => {
    if (!bySn.has(rec.sn)) { bySn.set(rec.sn, {}); order.push(rec.sn); }
    return bySn.get(rec.sn);
  };
  if (json) for (const r of json.subnets) Object.assign(add(r), r);
  if (csv) for (const r of csv.subnets) {
    const rec = add(r);
    for (const [k, v] of Object.entries(r)) if (rec[k] === undefined) rec[k] = v;
  }
  return {
    block: json?.block,
    time: json?.time,
    summary: json?.summary ?? {},
    subnets: order.map((sn) => bySn.get(sn)),
  };
}
