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
  price: ['trading_price', 'price'], // tr.price; the CSV only has the spot price, see deriveTradingPrice
  trading_price: ['trading_price'],
  spot_price: ['price'], // tao_in / alpha_in
  w2: ['w2'], // alpha weight of the pool (CSV)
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
  burnpct: ['burnpct'],
  est_yield: ['est_yield_4week_pct', 'est_yield_per_4week%', 'yield_4wpct'],
  dereg_unfavorable: ['dereg_unfavorable'],
  immunity_left: ['immunity_left_blocks'],
  dereg_rank: ['dereg_rank'], // 1 = next in line for deregistration
  dereg: ['dereg'], // or a column that says "now" for that subnet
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
 * tr.price is the pool's trading price, (w1 / w2) * tao_in / alpha_in. The JSON
 * has it; the CSV has the spot price and the alpha weight w2 instead.
 */
function deriveTradingPrice(r) {
  if (r.trading_price === undefined && r.spot_price > 0 && r.w2 > 0 && r.w2 < 1) {
    r.price = (r.spot_price * (1 - r.w2)) / r.w2;
  }
}

/**
 * r[key] = 100 * r[part] / r[whole] whenever the parts are there. The CSV has
 * these percentages too, but rounded to 4 decimals, which can print 0.1 apart
 * from dtaostats.io (18.9500 -> "18.9%" where the page says "19.0%").
 */
function percentOf(r, key, part, whole) {
  if (Number.isFinite(r[part]) && r[whole] > 0) r[key] = (100 * r[part]) / r[whole];
}

/** low%, burn%, liq ratio (both against the spot price, as on dtaostats.io) and αin:αheld. */
function deriveRatios(r) {
  percentOf(r, 'low_ratio', 'low_price', 'spot_price');
  percentOf(r, 'bratio', 'alpha_burned', 'alpha_out');
  percentOf(r, 'liq_ratio', 'liq_price', 'spot_price');
  if (r.alpha_ratio === undefined && r.alpha_in > 0 && r.alpha_held > 0) r.alpha_ratio = r.alpha_in / r.alpha_held;
}

/** The JSON's burnpct is 0.41 * miner burn / 100; the CSV has the percentage itself. */
function deriveMinerBurn(r) {
  if (r.miner_burn === undefined && Number.isFinite(r.burnpct)) r.miner_burn = (100 * r.burnpct) / 0.41;
}

/** Market cap: every alpha (pool and held) at the current price. */
function deriveMcap(r) {
  if (r.price > 0 && r.alpha_in >= 0 && r.alpha_held >= 0) r.mcap = r.price * (r.alpha_in + r.alpha_held);
}

/**
 * Subnets on the newer deregistration rule get a liquidation price of
 * tao_in / (alpha_in + alpha_held) instead of tao_in / alpha_held. When the
 * data has no explicit flag, recognise the rule from how liq_price was computed.
 */
function deriveDeregRule(r) {
  const { tao_in: tao, alpha_in: ain, alpha_held: held } = r;
  if (r.dereg_unfavorable !== undefined || r.liq_price === undefined || !(tao > 0 && held > 0)) return;
  r.dereg_unfavorable = close(r.liq_price, tao / (ain + held)) && !close(r.liq_price, tao / held);
}

/** Blocks of network immunity left (negative once it has ended). */
function deriveImmunity(r, block, immunityPeriod) {
  if (r.immunity_left === undefined && Number.isFinite(r.registered_at) && Number.isFinite(block)) {
    r.immunity_left = r.registered_at + immunityPeriod - block;
  }
}

/** Age of the subnet in blocks (needs registered_at, which the CSV has, and the block, from the JSON). */
function deriveAge(r, block) {
  if (r.age_blocks === undefined && Number.isFinite(r.registered_at) && Number.isFinite(block)) {
    r.age_blocks = block - r.registered_at;
  }
}

/**
 * The trade that moves the trading price p to the equilibrium price, the way
 * dtaostats.io states it in the liq price tooltip: afterwards the pool holds
 * alpha_in * sqrt(p / eq) alpha and tao_in * sqrt(eq / p) tao.
 */
function deriveEquilibriumTrade(r) {
  const { tao_in: tao, alpha_in: ain, eq_price: eq, price } = r;
  if (!(eq > 0 && tao > 0 && ain > 0 && price > 0)) return;
  r.eq_trade = {
    sell: price > eq,
    alpha: ain * Math.abs(Math.sqrt(price / eq) - 1),
    tao: tao * Math.abs(1 - Math.sqrt(eq / price)),
  };
}

/**
 * Mark the subnet next in line for deregistration (`dereg_next`, shown as "now").
 * When the data has the order (dereg_rank, or a dereg column) it is taken from
 * there; else it is the subnet out of network immunity with the lowest moving
 * price, the chain's rule. Without moving prices nothing is marked.
 */
function markDeregNext(rows) {
  const told = rows.some((r) => r.dereg_rank !== undefined || r.dereg !== undefined);
  const next = told
    ? rows.filter((r) => r.dereg_rank === 1 || r.dereg === 'now')
    : rows.filter((r) => Number.isFinite(r.mprice) && r.immunity_left <= 0)
      .sort((a, b) => a.mprice - b.mprice).slice(0, 1);
  for (const r of next) r.dereg_next = true;
}

/**
 * dtaostats.io's price page highlights each subnet whose liquidation ratio beats
 * that of every cheaper subnet: the best liquidation value for its price or less.
 * Mark those rows (`liq_record`).
 */
function markLiqRecords(rows) {
  const priced = rows.filter((r) => Number.isFinite(r.price) && Number.isFinite(r.liq_ratio));
  let best = -Infinity;
  for (const r of priced.sort((a, b) => a.price - b.price)) {
    if (r.liq_ratio > best) {
      best = r.liq_ratio;
      r.liq_record = true;
    }
  }
}

/**
 * Fill in values that can be computed from other fields.
 * `context` = {block, immunityPeriod} (immunity in blocks).
 */
function derive(row, { block, immunityPeriod }) {
  deriveTradingPrice(row);
  deriveRatios(row);
  deriveMinerBurn(row);
  deriveMcap(row);
  deriveDeregRule(row);
  deriveImmunity(row, block, immunityPeriod);
  deriveAge(row, block);
  deriveEquilibriumTrade(row);
  return row;
}

/** Derive every row, then the marks that depend on the other rows. */
export function deriveAll(rows, context) {
  rows.forEach((row) => derive(row, context));
  markDeregNext(rows);
  markLiqRecords(rows);
  return rows;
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
