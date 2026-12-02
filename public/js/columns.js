// Column registry. The known columns mirror dtaostats.io left to right, with
// the same labels and header tooltips; every field the registry does not know
// becomes a generic column, so fields added by a newer backend show up as is.
//
// Column shape:
//   id      stable key (URL state, filters, sorting)
//   label   header text;  title: header tooltip
//   legacy  name of the reference site's per-column page (<legacy>d.html / u.html)
//   src     data keys holding the value (first numeric one wins)
//   derive  fallback (row, ctx) => raw value when no src key is present
//   scale   display unit = raw × scale (filters compare in display units)
//   fmt     raw value => cell text
//   tip     (row, value, ctx) => cell tooltip;  href: (row, ctx) => link
//   glue    cell continues the previous one ("=13.1%", "/367.5")
//   group   'classic' (reference page), 'extra' (added here), 'generic' (unknown field)

import { auto, fixed, kilo, ktao, mtao, pct, ratio } from './format.js';
import { eqPrice, eqTrade, marketCap, pick } from './derive.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const div = (a, b, f = 1) => (isNum(a) && isNum(b) && b !== 0 ? (a / b) * f : null);
const tipText = (col) => () => col.title;

const YIELD_NOTE = ' (ignores α depreciation due to root sell pressure!)';

const KNOWN = [
  { id: 'sn', label: 'SN', title: 'subnet number', legacy: 'sn', src: ['sn'], fmt: (v) => String(v), href: (r) => `#sn${r.sn}` },
  {
    id: 'price', label: 'tr.price', title: 'current price: alpha_sqrt', legacy: 'price',
    src: ['trading_price', 'price'], scale: 1000, fmt: (v) => mtao(v, 3),
    href: (r, ctx) => ctx.cfg.chartUrl.replace('{sn}', String(r.sn)),
    tip: (r) => { const m = marketCap(r); return m === null ? '' : `mcap: ${ktao(m)}`; },
  },
  {
    id: 'mprice', label: 'm.price', title: 'moving average price used for dereg order',
    srcFromConfig: 'movingPriceKeys', scale: 1000, fmt: (v) => mtao(v, 3),
    cls: (r, ctx) => (ctx.dereg.get(r.sn)?.now ? 'problem' : ''),
  },
  {
    // the original's mpriced.html lists non-immune subnets by m.price, i.e. the dereg order
    id: 'dereg', label: 'dereg', legacy: 'mprice',
    title: 'dereg: "now" = next in line for deregistration (lowest m.price among non-immune subnets); '
      + '💀 = unfavorable dereg logic; + = not ready for takeover. Sorts in dereg order.',
    derive: (r, ctx) => ctx.dereg.get(r.sn)?.rank ?? null,
    fmt: (v, r, ctx) => { const d = ctx.dereg.get(r.sn); return d ? `${d.marker}${d.now ? ' now' : ''}` : ''; },
    tip: (r, v, ctx) => {
      const d = ctx.dereg.get(r.sn);
      return d ? [d.markerTitle, d.rank ? `#${d.rank} in dereg order` : ''].filter(Boolean).join('; ') : '';
    },
    cls: (r, ctx) => (ctx.dereg.get(r.sn)?.now ? 'problem' : ''),
    available: (ctx) => ['registered_at', 'dereg_rank', 'dereg_unfavorable', 'age_days', ...ctx.cfg.movingPriceKeys].some(ctx.hasKey),
    sortNulls: 'last',
  },
  {
    id: 'low_price', label: 'low price',
    title: 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α', legacy: 'low_price',
    src: ['low_price'], scale: 1000, fmt: (v) => mtao(v, 1),
  },
  {
    id: 'low_ratio', label: 'low%',
    title: 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held',
    legacy: 'low_ratio', preferDerive: true,
    src: ['low_price/price%'], derive: (r) => div(r.low_price, pick(r, ['price', 'trading_price']), 100), fmt: (v) => pct(v, 1), glue: '=',
  },
  {
    id: 'eq_price', label: 'eqpr', title: 'price at equilibrium', legacy: 'eqprice', src: ['eq_price'], derive: eqPrice,
    scale: 1000, fmt: (v) => fixed(v * 1000, 4),
  },
  { id: 'tao_in', label: 'τ in', title: 'τ in the LP', legacy: 'tao_in', legacyDesc: true, src: ['tao_in'], fmt: (v) => fixed(v, 1) },
  {
    id: 'alpha_in', label: 'kαin', title: 'α in the LP, per 1000', legacy: 'alpha_in', src: ['alpha_in'], scale: 1e-3,
    fmt: (v) => kilo(v),
  },
  {
    id: 'alpha_held', label: 'kαheld',
    title: 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha', legacy: 'alpha_held',
    src: ['alpha_held'], scale: 1e-3, fmt: (v) => kilo(v),
  },
  {
    id: 'alpha_protocol', label: '/prot', title: 'protocol α (part of α held), per 1000', src: ['alpha_protocol'],
    scale: 1e-3, fmt: (v) => (v ? kilo(v) : ''), glue: '/',
  },
  {
    id: 'alpha_burned', label: 'kαbrnd', title: 'the amount of α burned (SubnetAlphaOut minus sum(holdings))',
    legacy: 'alpha_burned', src: ['alpha_burned'],
    derive: (r) => (isNum(r.alpha_out) && isNum(r.alpha_held) ? r.alpha_out - r.alpha_held : null), scale: 1e-3, fmt: (v) => kilo(v),
    tip: (r, v) => {
      if (!isNum(r.alpha_out) || !isNum(r.alpha_held) || !isNum(v)) return '';
      return `${fixed(r.alpha_out, 0)} α out - ${fixed(r.alpha_held, 0)} α held = ${fixed(v, 0)} α burned`;
    },
  },
  {
    id: 'burn_ratio', label: 'burn%', title: 'the amount of α burned as percentage of α out', legacy: 'bratio',
    src: ['alpha_burned%'], derive: (r) => div(r.alpha_burned ?? (r.alpha_out - r.alpha_held), r.alpha_out, 100),
    fmt: (v) => pct(v, 1), glue: '=',
  },
  {
    id: 'alpha_ratio', label: 'αin:αheld', title: 'the ratio between α in and α held', legacy: 'ratio', legacyDesc: true,
    src: ['alpha_ratio', 'alpha_in/alpha_held'], derive: (r) => div(r.alpha_in, r.alpha_held), fmt: ratio,
  },
  {
    id: 'tao_locked', label: 'τlocked',
    title: 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α',
    legacy: 'tao_locked', src: ['tao_locked'], fmt: (v) => fixed(v, 1),
  },
  {
    id: 'tao_dereg_excess', label: 'τde', title: 'dereg excess in τ', legacy: 'dereg_excess', src: ['tao_dereg_excess'],
    fmt: (v) => fixed(v, 1), then: 'price', // most subnets have 0; the original orders those by price
  },
  {
    id: 'liq_price', label: 'liq price',
    title: 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved',
    legacy: 'liq_price', src: ['liq_price'], scale: 1000, fmt: (v) => mtao(v, 2),
    tip: (r) => {
      const t = eqTrade(r);
      if (!t) return '';
      if (t.action === 'equal') return 'price is (roughly) equal to liquidation price';
      return `${t.action} ${fixed(t.alpha / 1000, 1)} kα for ${fixed(t.tao, 1)} τ would lead to equilibrium`
        + ` between price and liquidation price at ${fixed(t.price * 1000, 2)} mτ/α`;
    },
  },
  {
    id: 'liq_ratio', label: 'ratio', title: 'liquidation price : current price', legacy: 'liq_ratio', legacyDesc: true,
    src: ['liq_price/price%'], derive: (r) => div(r.liq_price, pick(r, ['price', 'trading_price']), 100),
    fmt: (v) => pct(v, 1), glue: '=',
  },
  {
    id: 'root_prop', label: 'prop', title: 'root proportion for this subnet', legacy: 'root_prop', src: ['root_prop'],
    fmt: (v) => fixed(v, 3),
  },
  {
    id: 'dpy', label: 'DPY', title: `DPY; daily percentage yield of α${YIELD_NOTE}`, legacy: 'dpy',
    src: ['yield_per_day%', 'yield_per_day'], fmt: (v) => pct(v, 1), tip: 'title',
  },
  {
    id: 'wpy', label: 'WPY', title: `WPY; weekly percentage yield of α${YIELD_NOTE}`, legacy: 'wpy',
    src: ['yield_per_week%', 'yield_per_week'], fmt: (v) => pct(v, 1), tip: 'title',
  },
  {
    id: 'fpy', label: 'FPY', title: `FPY; 4-weekly percentage yield of α${YIELD_NOTE}`, legacy: 'fpy',
    src: ['yield_per_4week%', 'yield_per_4week'], fmt: (v) => pct(v, 1), tip: 'title',
  },
  {
    id: 'apy', label: 'APY', title: `APY; annual percentage yield of α${YIELD_NOTE}`, legacy: 'apy',
    src: ['yield_per_year%', 'yield_per_year'], fmt: (v) => pct(v, 1), tip: 'title',
  },
  {
    id: 'drop_1d', label: 'd/', title: 'simulated price drop due to root selling in 1 day',
    src: ['price_drop_one_day%', 'price_drop_one_day'], fmt: (v) => pct(v, 1),
  },
  {
    // the original's price_drop pages sort by the 7-day drop
    id: 'drop_7d', label: 'w/', title: 'simulated price drop due to root selling in 7 days', legacy: 'price_drop',
    src: ['price_drop_one_week%', 'price_drop_one_week'], fmt: (v) => pct(v, 1),
  },
  {
    id: 'drop_28d', label: '4w drop', title: 'simulated price drop due to root selling in 28 days',
    src: ['price_drop_four_weeks%', 'price_drop_four_weeks'], fmt: (v) => pct(v, 1),
  },
  {
    id: 'net_yield', label: '4w yld',
    title: 'combined result of 4 week yield and price drop, excludes other sell pressure', legacy: 'net_yield',
    src: ['net_yield_per_4week%', 'net_yield_per_4week'], fmt: (v) => pct(v, 1),
  },
  { id: 'miner_burn', label: 'burn%', title: 'miner burn %', legacy: 'miner_burn', src: ['miner_burn'], fmt: (v) => pct(v, 1) },
  {
    id: 'est_yield', label: '4w est',
    title: 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)',
    legacy: 'est_yield', src: ['est_yield_per_4week%', 'est_yield_per_4week', 'yield_4wpct'], fmt: (v) => pct(v, 1),
  },
  // --- not on the reference page: derived from existing fields or added by newer backends
  {
    id: 'emission_burn', label: 'em.burn',
    title: 'share of the subnet\'s α emission that reaches nobody (burned miner share, burn and recycle); JSON field burnpct',
    group: 'extra',
    src: ['burnpct'], scale: 100, fmt: (v) => pct(v * 100, 1),
  },
  {
    id: 'drop_28d_nrs', label: '4w drop/nrs', title: 'simulated 28-day price drop without root selling', group: 'extra',
    src: ['price_drop_four_weeks_no_root_sell%', 'price_drop_four_weeks_no_root_sell'], fmt: (v) => pct(v, 1),
  },
  {
    id: 'net_yield_nrs', label: '4w yld/nrs', title: '4 week yield and price drop without root selling', group: 'extra',
    src: ['net_yield_per_4week_no_root_sell%', 'net_yield_per_4week_no_root_sell'], fmt: (v) => pct(v, 1),
  },
  {
    id: 'age', label: 'age', title: 'days since registration', group: 'extra', src: ['age_days'],
    derive: (r, ctx) => ctx.dereg.get(r.sn)?.ageDays ?? null, fmt: (v) => fixed(v, 0),
    available: (ctx) => ctx.hasKey('age_days') || ctx.hasKey('registered_at'),
  },
  {
    id: 'underwater', label: 'uw',
    title: 'underwater: α debt exceeds α bought back by the chain (backend flag "underwater")', group: 'extra',
    src: ['underwater'],
    fmt: (v) => (v ? 'yes' : ''), bool: true, cls: (r) => (r._v.underwater === true ? 'warn' : ''),
  },
];

for (const c of KNOWN) {
  c.group ??= 'classic';
  if (c.tip === 'title') c.tip = tipText(c);
}

export const KNOWN_IDS = new Set(KNOWN.map((c) => c.id));

/** Map a reference-site page name (e.g. "priced.html") to a sort state. */
export function legacySort(pathname) {
  const m = /([a-z_]+?)([du])\.html$/.exec(pathname || '');
  if (!m) return null;
  const col = KNOWN.find((c) => c.legacy === m[1]);
  // "d" pages are ascending, except a few columns the original lists largest first
  const first = col?.legacyDesc ? 'desc' : 'asc';
  const other = first === 'asc' ? 'desc' : 'asc';
  return col ? { key: col.id, dir: m[2] === 'd' ? first : other } : null;
}

// Descriptions of fields that have no column of their own but are known to
// come from backends (the original's takeover block, the Python backend's
// additions). They become the header tooltip of the generic column.
const FIELD_NOTES = {
  TH: 'takeover budget in τ', TH0f: 'takeover budget / τ in', w2: 'balancer τ weight', phi: 'φ = min(0.05, TH0f)',
  stakef: 'TH0f - φ', adebt: 'α debt: φ · α in', abought: 'α bought back by the chain with the takeover budget',
  X1: 'takeover intermediate a / (a + stakef)', X2: 'takeover intermediate (1 + stakef) / (a + stakef)',
  F: 'takeover factor (original only)', gain: 'takeover gain at TH (original only)',
  balancer_weight_tao: 'balancer τ weight w', alpha_staked: 'α staked (part of α held)',
  alpha_pending: 'α pending distribution (part of α held)',
  alpha_burned_counter: 'chain counter AlphaBurned', tao_emission: 'τ emission to the subnet this block',
  tao_in_emission: 'τ injected into the pool this block', chain_buy_tao: 'τ spent on a chain buy this block',
  alpha_emission: 'α emission per block', alpha_in_emission: 'α injected into the pool per block',
  burn_share: 'emission share burned', recycle_share: 'emission share recycled', owner_share: 'emission share of the owner',
  validator_share: 'emission share of validators', miner_share: 'emission share of miners', root_share: 'share of α emission paid to root',
  gamma_share: 'gamma emission share (total)', gamma_targets: 'gamma emission per target netuid',
  dividend_stake: 'stake the yields are computed on', validator_take: 'validator take',
  emitting: 'receives emission this block', owner_lock_refund: 'owner lock refunded on dissolution',
  takeover_alpha: 'α conviction needed for an ownership takeover', takeover_tao: 'τ needed to buy the takeover α now',
  owner: 'owner coldkey',
};

/**
 * Decimals for a column of unknown numbers: one precision per column (so the
 * decimal points line up), chosen from the largest magnitude. null = no common
 * precision fits (tiny values), fall back to per-value formatting.
 */
export function autoDecimals(values) {
  const nums = values.filter(isNum);
  if (!nums.length || nums.every(Number.isInteger)) return 0;
  const max = Math.max(...nums.map(Math.abs));
  if (max >= 1e5) return 0;
  if (max >= 100) return 1;
  if (max >= 1) return 3;
  if (max >= 1e-3) return 4;
  return null;
}

function genericColumn(key, rows) {
  const vals = rows.map((r) => r[key]).filter((v) => v !== null && v !== undefined);
  const bool = vals.length > 0 && vals.every((v) => typeof v === 'boolean');
  const decimals = autoDecimals(vals);
  let fmt = auto;
  if (bool) fmt = (v) => (v ? 'yes' : '');
  else if (decimals !== null) fmt = (v) => (isNum(v) ? fixed(v, decimals) : auto(v));
  // a data field may share its name with a built-in column (e.g. "age"):
  // give it its own id so the two never overwrite each other
  const id = KNOWN_IDS.has(key) ? `field:${key}` : key;
  return {
    id,
    label: key,
    title: `${key}: ${FIELD_NOTES[key] || 'field from the data file without a description in this frontend yet'}`,
    src: [key], group: 'generic', bool, available: true, fmt,
  };
}

/**
 * Columns for a dataset: known columns with `available` resolved, then one
 * generic column per unknown field. Also reports schema drift for logging.
 */
export function buildColumns(rows, ctxBase) {
  const keys = new Set();
  for (const r of rows) for (const k of Object.keys(r)) keys.add(k);
  const hasKey = (k) => keys.has(k) && rows.some((r) => r[k] !== null && r[k] !== undefined);
  const ctx = { ...ctxBase, hasKey };
  // inputs of the dereg column (derive.js) have no column of their own
  const used = new Set(['sn', 'registered_at', 'dereg_rank', 'immune', 'immune_days_left', 'dereg_unfavorable', 'takeover_possible']);
  const known = KNOWN.map((c) => {
    const src = c.srcFromConfig ? ctx.cfg[c.srcFromConfig] : c.src || [];
    src.forEach((k) => used.add(k));
    const available = c.available ? c.available(ctx) : src.some(hasKey) || (c.derive ? rows.some((r) => c.derive(r, ctx) !== null) : false);
    return { ...c, src, available };
  });
  // inputs consumed by derivations are "known" too, they just have no own column
  ['alpha_out', 'price', 'trading_price'].forEach((k) => used.add(k));
  const unknown = [...keys].filter((k) => !used.has(k) && !k.startsWith('_'));
  const generic = unknown.map((k) => genericColumn(k, rows));
  return {
    columns: [...known, ...generic],
    missing: known.filter((c) => !c.available && c.group === 'classic'),
    unknown,
  };
}

/** Raw value of a column for a row (null when absent). */
export function rawValue(col, row, ctx) {
  if (col.preferDerive) {
    // a ratio of full-precision fields beats the CSV's percentage rounded to 4 decimals
    const v = col.derive(row, ctx);
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  for (const k of col.src) {
    const v = row[k];
    if (v !== null && v !== undefined && (col.bool || typeof v !== 'number' || Number.isFinite(v))) return v;
  }
  return col.derive ? col.derive(row, ctx) : null;
}

/**
 * Precompute raw values and cell texts for all rows. Rows are decorated with
 * `_v` (raw values by column id) and `_t` (display texts) so sorting, filtering
 * and rendering do not recompute anything.
 */
export function prepareRows(rows, columns, ctx) {
  const typeIssues = new Map();
  for (const row of rows) {
    row._v = {};
    row._t = {};
    for (const col of columns) {
      let v = rawValue(col, row, ctx);
      if (col.group !== 'generic' && !col.bool && v !== null && typeof v !== 'number') {
        if (!typeIssues.has(col.id)) typeIssues.set(col.id, []);
        typeIssues.get(col.id).push(row.sn);
        v = null;
      }
      row._v[col.id] = v;
      row._t[col.id] = v === null && col.id !== 'dereg' ? '' : col.fmt(v, row, ctx);
    }
  }
  return typeIssues;
}

/**
 * Cells whose display text differs between two prepared snapshots, as
 * "sn:column" keys. Columns without data in the previous snapshot are skipped:
 * a column that appears is not a change of every one of its cells.
 */
export function changedCells(prevRows, rows, columns, prevColumns = columns) {
  const old = new Map(prevRows.map((r) => [r.sn, r]));
  const before = new Set(prevColumns.filter((c) => c.available).map((c) => c.id));
  const compared = columns.filter((c) => c.available && before.has(c.id));
  const changed = new Set();
  for (const r of rows) {
    const o = old.get(r.sn);
    if (!o) continue;
    for (const c of compared) {
      if (o._t[c.id] !== undefined && o._t[c.id] !== r._t[c.id]) changed.add(`${r.sn}:${c.id}`);
    }
  }
  return changed;
}
