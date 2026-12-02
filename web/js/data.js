// Data loading and normalisation.
//
// The page renders one internal model, whatever the source:
//
//   { source, block, time, generator, totals, subnets: [row, ...] }
//
// Two sources are understood:
//   * "schema 2" - a single JSON document with `schema_version: 2` and a
//     `subnets` array (see docs/schema.md). This is what a new backend should
//     publish: it carries every column of the page, including the ones the
//     legacy files lack (moving price, dereg status, network totals).
//   * "legacy"  - the current dtaostats.io files: dtaostats.json (15 fields per
//     subnet, keyed "sn<netuid>") and/or dtaostats.csv (about 50 columns).
//     Both are merged when available; either alone is enough to render.
//
// Everything here is free of DOM access so it can be unit tested with
// `node --test`.

import { isNum } from './format.js';

// Share of a subnet's alpha emission that goes to miners. The legacy JSON
// reports miner burn as a fraction of the *total* emission (burnpct = 0.41
// when all miner emission is burned); the CSV reports it as a percentage of
// the miner share. Used only to convert the former into the latter.
export const LEGACY_MINER_SHARE = 0.41;

// Chain parameters needed to derive the deregistration markers from legacy
// data, read from finney storage at block 9,630,798 (runtime spec 497).
// Schema 2 data carries the markers themselves, computed from live values.
export const LEGACY_CHAIN = {
  // SubtensorModule::TaoInRefundDeploymentBlock: subnets registered later
  // add the pool's alpha to the dissolution payout denominator.
  taoInRefundDeploymentBlock: 8_334_450,
  // SubtensorModule::NetworkImmunityPeriod (60 days).
  networkImmunityPeriod: 432_000,
  // ONE_YEAR in pallets/subtensor/src/staking/lock.rs: minimum subnet age for
  // a conviction (ownership) takeover.
  oneYear: 7200 * 365 + 1800,
};
const BLOCKS_PER_DAY = 7200;

// ---------------------------------------------------------------- CSV --

// Minimal RFC 4180 parser: quoted fields, escaped quotes, CRLF. Numbers and
// Python booleans ("True"/"False") are converted; everything else stays text.
export function parseCsv(text) {
  const records = [];
  let field = '';
  let record = [];
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { record.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      record.push(field); field = '';
      if (record.length > 1 || record[0] !== '') records.push(record);
      record = [];
    } else field += ch;
  }
  if (field !== '' || record.length) { record.push(field); records.push(record); }
  if (!records.length) return [];
  const header = records[0].map((h) => h.trim());
  return records.slice(1).map((cells) => {
    const row = {};
    header.forEach((key, idx) => { row[key] = convert(cells[idx]); });
    return row;
  });
}

function convert(raw) {
  if (raw === undefined) return null;
  const s = raw.trim();
  if (s === '') return null;
  if (s === 'True') return true;
  if (s === 'False') return false;
  const n = Number(s);
  return Number.isNaN(n) ? s : n;
}

// ------------------------------------------------------- helpers --

const num = (...candidates) => {
  for (const v of candidates) if (isNum(v)) return v;
  return null;
};

const percentOf = (part, whole) => (isNum(part) && isNum(whole) && whole !== 0
  ? (part / whole) * 100 : null);

// Market cap as shown in the price tooltip: price × (α in pool + α held).
export function marketCap(row) {
  return isNum(row.price) && isNum(row.alpha_in) && isNum(row.alpha_held)
    ? row.price * (row.alpha_in + row.alpha_held) : null;
}

// Trade that brings the pool price to the liquidation price, on a constant
// product pool (x·y = k): after selling (or buying) `alpha`, alpha in the pool
// equals alpha held, so price and liquidation price meet. Mirrors the tooltip
// "selling 772.6 kα for 7212.0 τ would lead to equilibrium between price and
// liquidation price at 6.23 mτ/α".
export function equilibrium(row) {
  const { tao_in: tao, alpha_in: ain, alpha_held: held } = row;
  if (![tao, ain, held].every(isNum) || tao <= 0 || ain <= 0) return null;
  const k = tao * ain;
  const delta = (held - ain) / 2; // > 0: holders sell into the pool
  const newAlpha = ain + delta;
  if (newAlpha <= 0) return null;
  const newTao = k / newAlpha;
  return {
    action: delta > 0 ? 'sell' : 'buy',
    alpha: Math.abs(delta),
    tao: Math.abs(tao - newTao),
    price: newTao / newAlpha,
  };
}

// Fill derived fields a source may omit. Values supplied by the source win.
export function completeRow(row) {
  const r = { ...row };
  r.low_pct = num(r.low_pct, percentOf(r.low_price, r.price));
  r.liq_pct = num(r.liq_pct, percentOf(r.liq_price, r.price));
  r.burn_pct = num(r.burn_pct, percentOf(r.alpha_burned, r.alpha_out));
  r.alpha_ratio = num(r.alpha_ratio,
    isNum(r.alpha_in) && isNum(r.alpha_held) && r.alpha_held > 0
      ? r.alpha_in / r.alpha_held : null);
  r.mcap = num(r.mcap, marketCap(r));
  if (r.equilibrium === undefined) r.equilibrium = equilibrium(r);
  r.yield = { day: null, week: null, four_weeks: null, year: null, ...(r.yield || {}) };
  r.price_drop = { day: null, week: null, four_weeks: null, ...(r.price_drop || {}) };
  r.dereg = r.dereg || null;
  return r;
}

// Network-wide footer numbers that can be derived from the rows alone.
export function deriveTotals(subnets, given = {}) {
  const sum = (key) => subnets.reduce((acc, s) => acc + (isNum(s[key]) ? s[key] : 0), 0);
  const totals = { ...given };
  totals.tao_in = num(totals.tao_in, sum('tao_in'));
  totals.tao_locked = num(totals.tao_locked, sum('tao_locked'));
  return totals;
}

// Deregistration marker of a legacy row (see LEGACY_CHAIN): unfavorable
// dissolution rule (💀, with immunity left), or too young for a takeover (+).
export function legacyDereg(registeredAt, block, chain = LEGACY_CHAIN) {
  if (!isNum(registeredAt) || !isNum(block)) return null;
  if (registeredAt > chain.taoInRefundDeploymentBlock) {
    const left = (registeredAt + chain.networkImmunityPeriod - block) / BLOCKS_PER_DAY;
    return { next: false, status: 'unfavorable', immune_days_left: Math.max(left, 0) };
  }
  if (block - registeredAt < chain.oneYear) {
    return { next: false, status: 'young', age_days: (block - registeredAt) / BLOCKS_PER_DAY };
  }
  return { next: false, status: null };
}

// Footer rates of the original page, from the published rows: root selling
// is 41% (the validator share) of each subnet's root proportion of its
// 1 α/block emission, burned is the burned part of the miner share; both
// valued at the pool price.
export function legacyRates(subnets) {
  let rootSell = 0;
  let burned = 0;
  for (const s of subnets) {
    if (!isNum(s.price)) continue;
    if (isNum(s.root_prop)) rootSell += LEGACY_MINER_SHARE * s.root_prop * s.price;
    if (isNum(s.miner_burn)) burned += LEGACY_MINER_SHARE * (s.miner_burn / 100) * s.price;
  }
  return { root_sell_per_block: rootSell, burned_per_block: burned };
}

// ------------------------------------------------------- schema 2 --

export function fromSchema2(doc) {
  const subnets = (doc.subnets || []).map(completeRow);
  return {
    source: 'schema 2',
    block: num(doc.block),
    time: doc.generated_at ? new Date(doc.generated_at) : null,
    generator: doc.generator || null,
    simulation: doc.simulation || null,
    totals: deriveTotals(subnets, doc.totals || {}),
    subnets,
  };
}

// --------------------------------------------------------- legacy --

export function fromLegacy(json, csvRows) {
  const byNetuid = new Map();
  for (const row of csvRows || []) if (isNum(row.sn)) byNetuid.set(row.sn, row);
  const netuids = new Set(byNetuid.keys());
  for (const key of Object.keys(json || {})) {
    const m = /^sn(\d+)$/.exec(key);
    if (m) netuids.add(Number(m[1]));
  }

  const block = num(json && json.block);
  const subnets = [...netuids].map((netuid) => {
    const j = (json && json[`sn${netuid}`]) || {};
    const c = byNetuid.get(netuid) || {};
    return completeRow({
      netuid,
      registered_at: num(c.registered_at),
      dereg: legacyDereg(num(c.registered_at), block),
      price: num(j.trading_price, c.price, j.price),
      moving_price: null, // not published by the legacy files
      low_price: num(j.low_price, c.low_price),
      low_pct: num(c['low_price/price%']),
      eq_price: num(c.eq_price),
      tao_in: num(j.tao_in, c.tao_in),
      alpha_in: num(j.alpha_in, c.alpha_in),
      alpha_out: num(j.alpha_out, c.alpha_out),
      alpha_held: num(j.alpha_held, c.alpha_held),
      alpha_protocol: num(c.alpha_protocol),
      alpha_burned: num(j.alpha_burned, c.alpha_burned),
      burn_pct: num(c['alpha_burned%']),
      alpha_ratio: num(j.alpha_ratio, c['alpha_in/alpha_held']),
      tao_locked: num(j.tao_locked, c.tao_locked),
      tao_dereg_excess: num(j.tao_dereg_excess, c.tao_dereg_excess),
      liq_price: num(j.liq_price, c.liq_price),
      liq_pct: num(c['liq_price/price%']),
      root_prop: num(j.root_prop, c.root_prop),
      yield: {
        day: num(c['yield_per_day%']),
        week: num(c['yield_per_week%']),
        four_weeks: num(c['yield_per_4week%']),
        year: num(c['yield_per_year%']),
      },
      price_drop: {
        day: num(c['price_drop_one_day%']),
        week: num(c['price_drop_one_week%']),
        four_weeks: num(c['price_drop_four_weeks%']),
      },
      net_yield_4w: num(c['net_yield_per_4week%']),
      miner_burn: num(c.miner_burn,
        isNum(j.burnpct) ? (j.burnpct / LEGACY_MINER_SHARE) * 100 : null),
      est_yield_4w: num(c['est_yield_per_4week%'], j.yield_4wpct),
    });
  });

  return {
    source: csvRows && json ? 'legacy json+csv' : (json ? 'legacy json' : 'legacy csv'),
    block,
    time: json && isNum(json.time) ? new Date(json.time * 1000) : null,
    generator: null,
    simulation: null,
    totals: deriveTotals(subnets, legacyRates(subnets)),
    subnets,
  };
}

// Pick the adapter for whatever was downloaded.
export function normalize(json, csvText) {
  if (json && json.schema_version === 2) return fromSchema2(json);
  const csvRows = csvText ? parseCsv(csvText) : null;
  if (!json && !csvRows) throw new Error('no data');
  return fromLegacy(json, csvRows);
}

// ------------------------------------------------------- fetching --

// Fetch JSON (required unless the CSV is available) and, for legacy data,
// the CSV. `fetchImpl` is injectable for tests. Browser HTTP caching does the
// rest: `no-cache` revalidates with ETag/Last-Modified, so an unchanged file
// costs a 304 and no download.
export async function load(config, fetchImpl = fetch) {
  const get = async (url, kind) => {
    const res = await fetchImpl(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return kind === 'json' ? res.json() : res.text();
  };
  let json = null;
  let jsonError = null;
  try { json = await get(config.jsonUrl, 'json'); } catch (err) { jsonError = err; }
  if (json && json.schema_version === 2) return normalize(json);

  let csv = null;
  if (config.csvUrl) {
    try { csv = await get(config.csvUrl, 'text'); } catch (err) {
      if (!json) throw new Error(`${jsonError.message}; ${err.message}`);
    }
  }
  if (!json && !csv) throw jsonError || new Error('no data source configured');
  return normalize(json, csv);
}
