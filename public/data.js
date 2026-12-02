// Turns the published files (dtaostats.json and/or dtaostats.csv) into one record per subnet
// with the field names the table uses. Pure functions: no fetch, no DOM.
//
// Today's JSON has the pool numbers but few derived columns; the CSV has every column but no
// block or time. Both are merged by subnet number. Fields that neither file carries yet
// (moving price, dereg rank, marker) are read when present so a newer backend can add them.

const MINER_SHARE = 0.41;
const num = (v) => (v === undefined || v === null || v === '' ? NaN : Number(v));

// Today's CSV is plain numbers and words: no quoted fields, no commas inside values.
// A quoted field would need a real CSV parser here.
export function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const head = lines.shift().split(',');
  return lines.map((line) => {
    const cells = line.split(',');
    return Object.fromEntries(head.map((h, i) => [h, cells[i]]));
  });
}

// One CSV row to record fields.
function fromCsv(c) {
  return {
    sn: num(c.sn),
    registered_at: num(c.registered_at),
    price: num(c.price),
    low_price: num(c.low_price),
    low_ratio: num(c['low_price/price%']),
    eq_price: num(c.eq_price),
    tao_in: num(c.tao_in),
    alpha_in: num(c.alpha_in),
    alpha_out: num(c.alpha_out),
    alpha_held: num(c.alpha_held),
    alpha_protocol: num(c.alpha_protocol),
    alpha_burned: num(c.alpha_burned),
    burn_ratio: num(c['alpha_burned%']),
    tao_locked: num(c.tao_locked),
    tao_dereg_excess: num(c.tao_dereg_excess),
    liq_price: num(c.liq_price),
    liq_ratio: num(c['liq_price/price%']),
    root_prop: num(c.root_prop),
    yield_day: num(c['yield_per_day%']),
    yield_week: num(c['yield_per_week%']),
    yield_4week: num(c['yield_per_4week%']),
    yield_year: num(c['yield_per_year%']),
    drop_day: num(c['price_drop_one_day%']),
    drop_week: num(c['price_drop_one_week%']),
    drop_4week: num(c['price_drop_four_weeks%']),
    net_yield: num(c['net_yield_per_4week%']),
    miner_burn: num(c.miner_burn),
    est_yield: num(c['est_yield_per_4week%']),
  };
}

// One JSON subnet object to record fields. Unknown keys are ignored; optional newer keys
// (moving_price, dereg, marker, and any CSV-named field) are passed through.
function fromJson(sn, j) {
  const r = { sn };
  const copy = {
    price: 'price', low_price: 'low_price', tao_in: 'tao_in', alpha_in: 'alpha_in', alpha_out: 'alpha_out',
    alpha_held: 'alpha_held', alpha_burned: 'alpha_burned', tao_locked: 'tao_locked',
    tao_dereg_excess: 'tao_dereg_excess', liq_price: 'liq_price', root_prop: 'root_prop',
    est_yield: 'yield_4wpct', miner_burn_share: 'burnpct', eq_price: 'eq_price', alpha_protocol: 'alpha_protocol',
    registered_at: 'registered_at', moving_price: 'moving_price',
    yield_day: 'yield_per_day', yield_week: 'yield_per_week', yield_4week: 'yield_per_4week',
    yield_year: 'yield_per_year', drop_day: 'price_drop_day', drop_week: 'price_drop_week',
    drop_4week: 'price_drop_4week', net_yield: 'net_yield_4wpct',
  };
  for (const [to, from] of Object.entries(copy)) if (from in j) r[to] = num(j[from]);
  // The table shows the trading price (the pool's sqrt price) when the file has it.
  if ('trading_price' in j) r.price = num(j.trading_price);
  if ('dereg' in j) r.dereg = j.dereg;
  if (j.marker && typeof j.marker === 'object') r.marker = { symbol: String(j.marker.symbol ?? ''), title: String(j.marker.title ?? '') };
  return r;
}

// Fill ratios that can be worked out from the pool numbers when a file leaves them out.
function complete(r) {
  const has = (k) => Number.isFinite(r[k]);
  if (!has('low_ratio') && has('low_price')) r.low_ratio = (r.low_price / r.price) * 100;
  if (!has('liq_ratio') && has('liq_price')) r.liq_ratio = (r.liq_price / r.price) * 100;
  if (!has('burn_ratio') && has('alpha_burned')) r.burn_ratio = (r.alpha_burned / r.alpha_out) * 100;
  // burnpct in the JSON is the burned share of all emission; miners get 41%, so 0.41 = 100%.
  if (!has('miner_burn') && has('miner_burn_share')) r.miner_burn = (r.miner_burn_share / MINER_SHARE) * 100;
  if (!has('alpha_protocol')) r.alpha_protocol = 0;
  return r;
}

// Subnet age markers, worked out from registered_at the same way the live page shows them
// (checked against all 24 skulls and 15 plus signs at block 9,632,198):
//  - skull: registered at or after SKULL_FROM_BLOCK, where the newer dereg rules apply.
//    Text gives the days of the 60-day immunity left, or "not immune".
//  - plus: younger than a year, "N days old, not ready for takeover".
// SKULL_FROM_BLOCK is the oldest skull subnet seen; the true switch block lies between
// 8,238,082 (newest plus) and 8,409,860, and no subnet registered in that gap exists today.
export const SKULL_FROM_BLOCK = 8_409_860;
const BLOCKS_PER_DAY = 7200;
const IMMUNITY_DAYS = 60;
const TAKEOVER_DAYS = 365;

function ageMarker(r, block) {
  if (r.marker || !Number.isFinite(block) || !Number.isFinite(r.registered_at)) return;
  const age = (block - r.registered_at) / BLOCKS_PER_DAY;
  if (r.registered_at >= SKULL_FROM_BLOCK) {
    const left = IMMUNITY_DAYS - age;
    const when = left > 0 ? `${left.toFixed(1)} days of immunity left` : 'not immune';
    r.marker = { symbol: '\u{1F480}', title: `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${when})` };
  } else if (age < TAKEOVER_DAYS) {
    r.marker = { symbol: '+', title: `${age.toFixed(1)} days old, not ready for takeover` };
  }
}

// json: parsed dtaostats.json or null; csvText: CSV text or null.
// Returns { block, time, totals, rows }.
export function normalise(json, csvText) {
  const bySn = new Map();
  if (csvText) for (const c of parseCsv(csvText)) bySn.set(num(c.sn), fromCsv(c));
  let block = null;
  let time = null;
  let totals = null;
  if (json) {
    block = Number.isFinite(num(json.block)) ? num(json.block) : null;
    time = Number.isFinite(num(json.time)) ? num(json.time) : null;
    totals = json.totals && typeof json.totals === 'object' ? json.totals : null;
    for (const [k, v] of Object.entries(json)) {
      const m = /^sn(\d+)$/.exec(k);
      if (!m || !v || typeof v !== 'object') continue;
      const sn = Number(m[1]);
      bySn.set(sn, { ...(bySn.get(sn) || { sn }), ...fromJson(sn, v) });
    }
  }
  const rows = [...bySn.values()].filter((r) => Number.isFinite(r.sn) && Number.isFinite(r.price)).map(complete);
  for (const r of rows) ageMarker(r, block);
  return { block, time, totals, rows };
}
