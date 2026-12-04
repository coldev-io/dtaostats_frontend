// Turns dtaostats.json (+ optional dtaostats.csv) into one list of subnet records
// with canonical field names, filling in values that can be derived.

/** CSV column -> canonical field. Columns not listed keep their own name. */
const CSV_FIELDS = {
  sn: 'netuid',
  'low_price/price%': 'low_pct',
  'alpha_in/alpha_held': 'alpha_ratio',
  'alpha_burned%': 'burned_pct',
  'liq_price/price%': 'liq_pct',
  'yield_per_day%': 'yield_day',
  'yield_per_week%': 'yield_week',
  'yield_per_4week%': 'yield_4w',
  'yield_per_year%': 'yield_year',
  'price_drop_one_day%': 'drop_day',
  'price_drop_one_week%': 'drop_week',
  'price_drop_four_weeks%': 'drop_4w',
  'net_yield_per_4week%': 'net_yield_4w',
  'est_yield_per_4week%': 'est_yield_4w',
};

/** Legacy dtaostats.json keys whose meaning has a canonical name. */
const LEGACY_JSON_FIELDS = { yield_4wpct: 'est_yield_4w' };

/** Chain constants used when the data does not carry dereg fields itself. */
export const DEFAULT_CHAIN = {
  taoInRefundDeploymentBlock: 8334450, // subnets registered later pay pool alpha on dissolution
  networkImmunityPeriod: 432000,       // blocks (60 days)
  blocksPerDay: 7200,
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const div = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? a / b : undefined);

function renameKeys(record, mapping) {
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [mapping[k] ?? k, v]));
}

/**
 * Precedence: CSV values first; canonical JSON keys override them (full precision,
 * newer fields); legacy JSON aliases only fill fields that are still missing.
 */
function mergeSubnet(fromCsv, fromJson, netuid) {
  const merged = { ...fromCsv, netuid };
  for (const [key, value] of Object.entries(fromJson)) {
    const canonical = LEGACY_JSON_FIELDS[key];
    if (canonical === undefined) merged[key] = value;
    else if (merged[canonical] === undefined) merged[canonical] = value;
  }
  return merged;
}

/**
 * Trade that brings spot price and liquidation price together on a Balancer pool.
 * Spot p = (w1/w2)·y/x, liquidation L = y/held; selling Δ alpha moves both.
 * Returns { alpha, tao, price } with alpha > 0 meaning "sell" and < 0 "buy".
 */
export function equilibriumTrade({ tao_in: y, alpha_in: x, alpha_held: held, w2 }) {
  if (![y, x, held].every(isNum) || x <= 0 || held <= 0) return undefined;
  const wQuote = isNum(w2) && w2 > 0 && w2 < 1 ? w2 : 0.5;
  const r = (1 - wQuote) / wQuote;
  const alpha = (r * held - x) / (1 + r);
  const x2 = x + alpha;
  if (x2 <= 0) return undefined;
  const y2 = y * (x / x2) ** r;
  return { alpha, tao: y - y2, price: (r * y2) / x2 };
}

/** Dereg status from registration block and chain constants (legacy data path). */
export function deregStatus(registeredAt, block, chain = DEFAULT_CHAIN) {
  if (!isNum(registeredAt) || !isNum(block)) return undefined;
  const immunityLeft = registeredAt + chain.networkImmunityPeriod - block;
  return {
    unfavorable: registeredAt > chain.taoInRefundDeploymentBlock,
    immunity_left_blocks: immunityLeft,
  };
}

function derive(s, block, chain) {
  const eq = s.eq_trade ?? equilibriumTrade(s);
  const dereg = s.dereg_unfavorable !== undefined
    ? { unfavorable: s.dereg_unfavorable, immunity_left_blocks: s.immunity_left_blocks }
    : deregStatus(s.registered_at, block, chain);
  return {
    ...s,
    low_pct: s.low_pct ?? div(s.low_price * 100, s.price),
    liq_pct: s.liq_pct ?? div(s.liq_price * 100, s.price),
    burned_pct: s.burned_pct ?? div(s.alpha_burned * 100, s.alpha_out),
    alpha_ratio: s.alpha_ratio ?? div(s.alpha_in, s.alpha_held),
    mcap: s.mcap ?? (isNum(s.price) ? s.price * ((s.alpha_in ?? 0) + (s.alpha_held ?? 0)) : undefined),
    eq_price: s.eq_price ?? eq?.price,
    eq_trade: eq,
    dereg,
  };
}

/**
 * Build the view model.
 * @param {object} json parsed dtaostats.json
 * @param {object[]} [csvRows] parsed dtaostats.csv rows
 * @param {object} [chain] chain constants for derived dereg status
 */
export function buildModel(json, csvRows = [], chain = DEFAULT_CHAIN) {
  if (!json || typeof json !== 'object') throw new Error('dtaostats.json is not an object');
  const block = isNum(json.block) ? json.block : undefined;
  const bySubnet = new Map();
  for (const row of csvRows) {
    const rec = renameKeys(row, CSV_FIELDS);
    if (isNum(rec.netuid)) bySubnet.set(rec.netuid, rec);
  }
  for (const [key, value] of Object.entries(json)) {
    const match = /^sn(\d+)$/.exec(key);
    if (!match || !value || typeof value !== 'object') continue;
    const netuid = Number(match[1]);
    bySubnet.set(netuid, mergeSubnet(bySubnet.get(netuid) ?? {}, value, netuid));
  }
  const subnets = [...bySubnet.values()].map((s) => derive(s, block, chain));
  return {
    block,
    time: isNum(json.time) ? json.time : undefined,
    summary: json.summary && typeof json.summary === 'object' ? json.summary : null,
    subnets,
  };
}

/** True when at least one subnet has a finite value (or value) for `field`. */
export function hasField(subnets, field) {
  return subnets.some((s) => s[field] !== undefined && s[field] !== null && s[field] !== '');
}
