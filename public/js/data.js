// Loading and normalising dtaostats data.
//
// Two sources are understood and can be combined:
//   - dtaostats.json: {"time": <unix s>, "block": <n>, "sn<N>": {...}, ...}
//   - dtaostats.csv:  one row per subnet, first column "sn"
// Field names differ between the two (and newer backends may add more), so
// every metric is looked up through ALIASES and stored under one internal name.
// Values that can be computed from other fields are derived when missing.

/** Internal name -> source field names, first match wins. */
export const ALIASES = {
  name: ['name', 'subnet_name'],
  price: ['trading_price', 'price'],
  mprice: ['moving_price', 'mprice', 'm_price'],
  registered_at: ['registered_at'],
  low_price: ['low_price'],
  low_ratio: ['low_ratio_pct', 'low_price/price%'],
  eq_price: ['eq_price'],
  tao_in: ['tao_in'],
  alpha_in: ['alpha_in'],
  alpha_out: ['alpha_out'],
  alpha_held: ['alpha_held'],
  alpha_protocol: ['alpha_protocol'],
  alpha_burned: ['alpha_burned'],
  bratio: ['alpha_burned_pct', 'alpha_burned%'],
  alpha_ratio: ['alpha_ratio', 'alpha_in/alpha_held'],
  tao_locked: ['tao_locked'],
  dereg_excess: ['tao_dereg_excess'],
  liq_price: ['liq_price'],
  liq_ratio: ['liq_ratio_pct', 'liq_price/price%'],
  root_prop: ['root_prop'],
  dpy: ['yield_day_pct', 'yield_per_day%'],
  wpy: ['yield_week_pct', 'yield_per_week%'],
  fpy: ['yield_4week_pct', 'yield_per_4week%'],
  apy: ['yield_year_pct', 'yield_per_year%'],
  drop_1d: ['price_drop_day_pct', 'price_drop_one_day%'],
  drop_1w: ['price_drop_week_pct', 'price_drop_one_week%'],
  price_drop: ['price_drop_4week_pct', 'price_drop_four_weeks%'],
  net_yield: ['net_yield_4week_pct', 'net_yield_per_4week%'],
  miner_burn: ['miner_burn_pct', 'miner_burn'],
  est_yield: ['est_yield_4week_pct', 'est_yield_per_4week%', 'yield_4wpct'],
  dereg_unfavorable: ['dereg_unfavorable'],
  immunity_left: ['immunity_left_blocks'],
  dereg_rank: ['dereg_rank'],
};

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;

/** CSV cell -> number / boolean / null / string. */
export function parseValue(raw) {
  const s = raw.trim();
  if (s === '') return null;
  if (NUMBER.test(s)) return Number(s);
  if (s === 'True' || s === 'true') return true;
  if (s === 'False' || s === 'false') return false;
  return s;
}

/** Minimal RFC 4180 parser: quoted fields, escaped quotes, CRLF. */
export function parseCSV(text) {
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { record.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      record.push(field); field = '';
      if (record.some((f) => f !== '')) records.push(record);
      record = [];
    } else field += c;
  }
  record.push(field);
  if (record.some((f) => f !== '')) records.push(record);
  if (records.length === 0) return [];
  const header = records[0].map((h) => h.trim());
  return records.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, parseValue(r[i] ?? '')])));
}

/** Pick the aliased fields out of one source record. */
function normalise(record) {
  const out = {};
  for (const [name, keys] of Object.entries(ALIASES)) {
    for (const key of keys) {
      if (record[key] !== undefined && record[key] !== null) { out[name] = record[key]; break; }
    }
  }
  return out;
}

const SUBNET_KEY = /^sn(\d+)$/;

/**
 * Combine a parsed JSON document and/or parsed CSV rows into
 * {meta, rows}. JSON values win when both sources have a field.
 */
export function combine(json, csvRows) {
  const meta = {};
  const bySn = new Map();
  const get = (sn) => {
    if (!bySn.has(sn)) bySn.set(sn, { sn });
    return bySn.get(sn);
  };
  for (const row of csvRows ?? []) {
    if (typeof row.sn === 'number') Object.assign(get(row.sn), normalise(row));
  }
  for (const [key, value] of Object.entries(json ?? {})) {
    const m = SUBNET_KEY.exec(key);
    if (m && value && typeof value === 'object') Object.assign(get(Number(m[1])), normalise(value));
    else meta[key] = value;
  }
  return { meta, rows: [...bySn.values()] };
}

const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-6 * Math.abs(b);

/**
 * Fill in values that can be computed from other fields.
 * `context` = {block, immunityPeriod} (immunity in blocks).
 */
export function derive(row, { block, immunityPeriod }) {
  const r = row;
  const { price, tao_in: tao, alpha_in: ain, alpha_held: held } = r;
  if (r.low_ratio === undefined && r.low_price !== undefined && price > 0) r.low_ratio = (100 * r.low_price) / price;
  if (r.bratio === undefined && r.alpha_burned !== undefined && r.alpha_out > 0) r.bratio = (100 * r.alpha_burned) / r.alpha_out;
  if (r.alpha_ratio === undefined && ain > 0 && held > 0) r.alpha_ratio = ain / held;
  if (r.liq_ratio === undefined && r.liq_price !== undefined && price > 0) r.liq_ratio = (100 * r.liq_price) / price;
  if (price > 0 && ain >= 0 && held >= 0) r.mcap = price * (ain + held);

  // Subnets on the newer deregistration rule get a liquidation price of
  // tao_in / (alpha_in + alpha_held) instead of tao_in / alpha_held. When the
  // data has no explicit flag, recognise the rule from how liq_price was computed.
  if (r.dereg_unfavorable === undefined && r.liq_price !== undefined && tao > 0 && held > 0) {
    r.dereg_unfavorable = close(r.liq_price, tao / (ain + held)) && !close(r.liq_price, tao / held);
  }
  if (r.immunity_left === undefined && Number.isFinite(r.registered_at) && Number.isFinite(block)) {
    r.immunity_left = r.registered_at + immunityPeriod - block;
  }

  // The trade that moves the pool price to the equilibrium price
  // (constant-product approximation of the pool).
  if (r.eq_price > 0 && tao > 0 && ain > 0) {
    const k = tao * ain;
    const alphaAfter = Math.sqrt(k / r.eq_price);
    r.eq_trade = { sell: alphaAfter > ain, alpha: Math.abs(alphaAfter - ain), tao: Math.abs(tao - k / alphaAfter) };
  }
  return r;
}

/** Network-wide totals for the footer line. */
export function totals(rows) {
  let taoIn = 0;
  let taoLocked = 0;
  for (const r of rows) {
    if (Number.isFinite(r.tao_in)) taoIn += r.tao_in;
    if (Number.isFinite(r.tao_locked)) taoLocked += r.tao_locked;
  }
  return { taoIn, taoLocked };
}
