// Values the reference page shows but the data files do not carry directly.
// Each helper only combines fields the backend already provides (no tokenomics
// model lives in the frontend), and an explicit backend field always wins.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** First finite numeric value among `keys` of `row`, else null. */
export function pick(row, keys) {
  for (const k of keys) if (isNum(row[k])) return row[k];
  return null;
}

/** Market cap in τ as shown in the reference tooltip: price × (α_in + α_held). */
export function marketCap(row) {
  const p = pick(row, ['trading_price', 'price']);
  return isNum(p) && isNum(row.alpha_in) && isNum(row.alpha_held) ? p * (row.alpha_in + row.alpha_held) : null;
}

/**
 * Equilibrium price between price and liquidation price. In a constant-product
 * pool the two meet when α_in == α_held after the trade, i.e. at
 * α* = (α_in + α_held) / 2 and p* = τ_in·α_in / α*². Matches eq_price of
 * dtaostats.csv to 1e-9 on the reference snapshot.
 */
export function eqPrice(row) {
  if (isNum(row.eq_price)) return row.eq_price;
  const { tao_in: t, alpha_in: a, alpha_held: h } = row;
  if (!isNum(t) || !isNum(a) || !isNum(h) || a + h <= 0) return null;
  const aEq = (a + h) / 2;
  return (t * a) / (aEq * aEq);
}

/**
 * Trade that moves the pool to the equilibrium price (tooltip of "liq price").
 * Trades of less than `minAlpha` α are reported as "roughly equal". Two
 * snapshots of the original pin the rule down: 0.96 and 0.74 kα were "equal",
 * the smallest trade it printed was 1.2 kα, and a τ-based cut cannot explain
 * both (1.75 τ "equal" vs a printed 4.3 τ trade).
 * Returns { action: 'selling'|'buying'|'equal', alpha, tao, price } or null.
 */
export function eqTrade(row, minAlpha = 1000) {
  const p = eqPrice(row);
  const { tao_in: t, alpha_in: a } = row;
  if (!isNum(p) || p <= 0 || !isNum(t) || !isNum(a)) return null;
  const k = t * a;
  const alphaAfter = Math.sqrt(k / p);
  const taoAfter = Math.sqrt(k * p);
  if (Math.abs(alphaAfter - a) < minAlpha) return { action: 'equal', alpha: 0, tao: 0, price: p };
  return alphaAfter > a
    ? { action: 'selling', alpha: alphaAfter - a, tao: t - taoAfter, price: p }
    : { action: 'buying', alpha: a - alphaAfter, tao: taoAfter - t, price: p };
}

/** Per-subnet backend fields that replace an inferred dereg rule, by rule. */
const DEREG_FIELDS = {
  age: 'age_days',
  immunity: 'immune_days_left',
  unfavorable: 'dereg_unfavorable',
  takeover: 'takeover_possible',
  order: 'dereg_rank',
};

/**
 * Rules the data does not decide itself, so deregInfo falls back to the
 * inferred ones for them (reported once in the console).
 */
export function inferredDeregRules(rows) {
  return Object.entries(DEREG_FIELDS)
    .filter(([, key]) => !rows.some((r) => r[key] !== null && r[key] !== undefined && typeof r[key] !== 'string'))
    .map(([rule]) => rule);
}

/**
 * Deregistration context per subnet, keyed by sn:
 *   ageDays, immuneDaysLeft (0 when not immune), immune, marker ('💀' | '+' | ''),
 *   markerTitle, rank (position in dereg order, 1 = next), now (next to go).
 *
 * Backend fields decide when present: age_days, immune / immune_days_left,
 * dereg_unfavorable (💀), takeover_possible (+), dereg_rank and the top-level
 * dereg_next. For data without them (the original dtaostats.json) the rules
 * read off the reference page are the fallback (verified on its snapshot):
 * - immunity: NetworkImmunityPeriod after registration (cfg.immunityBlocks);
 * - 💀 "UNFAVORABLE DEREG LOGIC": registered at/after cfg.unfavorableFromBlock;
 * - +  "not ready for takeover": younger than cfg.takeoverDays;
 * - dereg order: non-immune subnets by ascending moving price ("m.price").
 */
export function deregInfo(rows, meta, cfg) {
  const block = isNum(meta.block) ? meta.block : null;
  const perDay = 86400 / cfg.blockSeconds;
  const bool = (v) => (typeof v === 'boolean' ? v : null);
  const info = new Map();
  for (const r of rows) {
    const reg = isNum(r.registered_at) ? r.registered_at : null;
    let ageDays = null;
    if (isNum(r.age_days)) ageDays = r.age_days;
    else if (block !== null && reg !== null) ageDays = (block - reg) / perDay;
    let immuneLeft = null;
    if (isNum(r.immune_days_left)) immuneLeft = r.immune_days_left;
    else if (ageDays !== null) immuneLeft = Math.max(0, cfg.immunityBlocks / perDay - ageDays);
    const immune = bool(r.immune) ?? (immuneLeft !== null && immuneLeft > 0);
    const unfavorable = bool(r.dereg_unfavorable) ?? (reg !== null && isNum(cfg.unfavorableFromBlock) && reg >= cfg.unfavorableFromBlock);
    const young = bool(r.takeover_possible) !== null ? !r.takeover_possible : ageDays !== null && ageDays < cfg.takeoverDays;
    let marker = '';
    let markerTitle = '';
    if (unfavorable) {
      marker = '💀';
      const immunity = immune && immuneLeft ? `${immuneLeft.toFixed(1)} days of immunity left` : 'not immune';
      markerTitle = `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${immunity})`;
    } else if (young) {
      marker = '+';
      markerTitle = ageDays !== null ? `${ageDays.toFixed(1)} days old, not ready for takeover` : 'not ready for takeover';
    }
    info.set(r.sn, { ageDays, immuneDaysLeft: immune ? immuneLeft : 0, immune, marker, markerTitle, rank: null, now: false });
  }
  const explicit = rows.filter((r) => isNum(r.dereg_rank));
  const order = explicit.length
    ? explicit.sort((x, y) => x.dereg_rank - y.dereg_rank)
    : rows.filter((r) => !info.get(r.sn).immune && isNum(pick(r, cfg.movingPriceKeys)))
      .sort((x, y) => pick(x, cfg.movingPriceKeys) - pick(y, cfg.movingPriceKeys));
  order.forEach((r, i) => { info.get(r.sn).rank = explicit.length ? r.dereg_rank : i + 1; });
  // the backend may name the next subnet directly (possibly one not listed yet)
  const next = isNum(meta.dereg_next) ? meta.dereg_next : order[0]?.sn;
  if (info.has(next)) info.get(next).now = true;
  return info;
}
