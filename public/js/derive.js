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
 * Trades below `minTao` are reported as "roughly equal", as on the reference
 * page (its snapshot puts the cut between 4.9 τ and 9.1 τ).
 * Returns { action: 'selling'|'buying'|'equal', alpha, tao, price } or null.
 */
export function eqTrade(row, minTao = 5) {
  const p = eqPrice(row);
  const { tao_in: t, alpha_in: a } = row;
  if (!isNum(p) || p <= 0 || !isNum(t) || !isNum(a)) return null;
  const k = t * a;
  const alphaAfter = Math.sqrt(k / p);
  const taoAfter = Math.sqrt(k * p);
  if (Math.abs(t - taoAfter) < minTao) return { action: 'equal', alpha: 0, tao: 0, price: p };
  return alphaAfter > a
    ? { action: 'selling', alpha: alphaAfter - a, tao: t - taoAfter, price: p }
    : { action: 'buying', alpha: a - alphaAfter, tao: taoAfter - t, price: p };
}

/**
 * Deregistration context per subnet, keyed by sn:
 *   ageDays, immuneDaysLeft (0 when not immune), marker ('💀' | '+' | ''),
 *   markerTitle, rank (position in dereg order, 1 = next), now (rank === 1).
 *
 * Rules reproduce the reference page (verified on its snapshot):
 * - immunity: NetworkImmunityPeriod after registration (immunityBlocks);
 * - 💀 "UNFAVORABLE DEREG LOGIC": registered at/after cfg.unfavorableFromBlock;
 * - +  "not ready for takeover": younger than cfg.takeoverDays;
 * - dereg order: non-immune subnets by ascending moving price ("m.price").
 * Backend fields `dereg_rank` / `immune` override the derivation if present.
 */
export function deregInfo(rows, meta, cfg) {
  const block = isNum(meta.block) ? meta.block : null;
  const perDay = 86400 / cfg.blockSeconds;
  const info = new Map();
  for (const r of rows) {
    const reg = isNum(r.registered_at) ? r.registered_at : null;
    const ageDays = block !== null && reg !== null ? (block - reg) / perDay : null;
    const immuneLeft = ageDays !== null ? Math.max(0, cfg.immunityBlocks / perDay - ageDays) : null;
    const immune = typeof r.immune === 'boolean' ? r.immune : immuneLeft !== null && immuneLeft > 0;
    let marker = '';
    let markerTitle = '';
    if (reg !== null && isNum(cfg.unfavorableFromBlock) && reg >= cfg.unfavorableFromBlock) {
      marker = '💀';
      markerTitle = `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${immune && immuneLeft ? `${immuneLeft.toFixed(1)} days of immunity left` : 'not immune'})`;
    } else if (ageDays !== null && ageDays < cfg.takeoverDays) {
      marker = '+';
      markerTitle = `${ageDays.toFixed(1)} days old, not ready for takeover`;
    }
    info.set(r.sn, { ageDays, immuneDaysLeft: immune ? immuneLeft ?? null : 0, immune, marker, markerTitle, rank: null, now: false });
  }
  const explicit = rows.filter((r) => isNum(r.dereg_rank));
  const order = explicit.length
    ? explicit.sort((x, y) => x.dereg_rank - y.dereg_rank)
    : rows.filter((r) => !info.get(r.sn).immune && isNum(pick(r, cfg.movingPriceKeys)))
      .sort((x, y) => pick(x, cfg.movingPriceKeys) - pick(y, cfg.movingPriceKeys));
  order.forEach((r, i) => { const d = info.get(r.sn); d.rank = i + 1; d.now = i === 0; });
  return info;
}
