// Values the page shows that the files do not hold directly, worked out from
// the fields they do hold. Each one is undefined when an input is missing.

import { MINER_SHARE } from './data.js';
import { fixed } from './fmt.js';

// Share of each block's α emission that goes to the validators (and so to root stakers).
export const VALIDATOR_SHARE = 0.41;

export const BLOCKS_PER_DAY = 7200; // 12 s blocks
// A subnet is immune from deregistration for its first 60 days.
export const IMMUNITY_DAYS = 60;
// Subnets registered from this block on are under the newer, unfavourable
// deregistration rules (💀 on dtaostats.io). The live page puts the switch
// between blocks 8,238,082 (last subnet without 💀) and 8,409,860 (first with).
export const UNFAVORABLE_FROM_BLOCK = 8409860;
// Older subnets younger than this get a "+": not ready for takeover yet.
export const TAKEOVER_AGE_DAYS = 365;

// Below this trade size (α) the liquidation tooltip says "roughly equal";
// the live page shows 0.8 kα that way and 1.2 kα as a trade.
const CLOSE_ALPHA = 1000;

const ok = (...xs) => xs.every((x) => Number.isFinite(x));

/** Days since registration at the snapshot's block. */
export function ageDays(r, snap) {
  return ok(r.registered_at, snap.block) ? (snap.block - r.registered_at) / BLOCKS_PER_DAY : undefined;
}

export function isImmune(r, snap) {
  const age = ageDays(r, snap);
  return age !== undefined && age < IMMUNITY_DAYS;
}

/**
 * The marker after the subnet number: {sign: '💀'|'+', title} or null.
 */
export function marker(r, snap) {
  const age = ageDays(r, snap);
  if (age === undefined) return null;
  if (r.registered_at >= UNFAVORABLE_FROM_BLOCK) {
    const left = IMMUNITY_DAYS - age;
    const imm = left > 0 ? `${fixed(left, 1)} days of immunity left` : 'not immune';
    return { sign: '💀', title: `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${imm})` };
  }
  if (age < TAKEOVER_AGE_DAYS) return { sign: '+', title: `${fixed(age, 1)} days old, not ready for takeover` };
  return null;
}

/**
 * The equilibrium of the pool: the trade after which the α left in the pool
 * equals the α held, so price and liquidation price meet. The trade is
 * priced like a full-range liquidity position, L = √(τ_in·α_in), moving the
 * square-root price from √(trading price) to √(equilibrium price):
 * τ = L·(√p0 − √p1), α = L·(1/√p1 − 1/√p0). This matches the live tooltips
 * to the last digit; plain τ_in·α_in = k arithmetic is off by 0.1 τ on a few.
 * {alpha: α traded, tao: τ traded, buying: bool, price: τ/α after the trade,
 *  close: true when under 1 kα, which dtaostats.io calls "roughly equal"}
 */
export function equilibrium(r) {
  if (!ok(r.tao_in, r.alpha_in, r.alpha_held)) return undefined;
  const L = Math.sqrt(r.tao_in * r.alpha_in);
  const s0 = Math.sqrt(r.trading_price ?? r.price ?? r.tao_in / r.alpha_in);
  const s1 = L / ((r.alpha_in + r.alpha_held) / 2);
  const alpha = Math.abs(L * (1 / s1 - 1 / s0));
  return {
    alpha,
    tao: Math.abs(L * (s0 - s1)),
    buying: s1 > s0,
    price: s1 * s1,
    close: alpha < CLOSE_ALPHA,
  };
}

// The CSV gives the four yields of one daily rate x as x, 7x, 28x and
// 365.25x, each rounded to 4 decimals. The annual figure carries x with the
// most digits, so the shorter ones are taken from it when they agree; this
// keeps "%.1f" from going the wrong way on a value like 0.3500 (was 0.35004).
const YIELD_DAYS = { dpy: 1, wpy: 7, fpy: 28 };
const DAYS_PER_YEAR = 365.25;
const CSV_ROUNDING = 0.00005;

function refineYields(d) {
  if (!ok(d.apy)) return;
  for (const [k, days] of Object.entries(YIELD_DAYS)) {
    const x = (d.apy * days) / DAYS_PER_YEAR;
    if (ok(d[k]) && Math.abs(x - d[k]) <= CSV_ROUNDING * 1.2) d[k] = x;
  }
}

/** A copy of the record with the derived fields filled in. */
export function derive(r) {
  const d = { ...r };
  refineYields(d);
  const eq = equilibrium(r);
  if (d.eq_price === undefined && eq) d.eq_price = eq.price;
  d.equilibrium = eq;
  if (ok(r.low_price, r.price)) d.low_ratio = (r.low_price / r.price) * 100;
  if (ok(r.liq_price, r.price)) d.liq_ratio = (r.liq_price / r.price) * 100;
  if (ok(r.alpha_burned, r.alpha_out)) d.burn_ratio = (r.alpha_burned / r.alpha_out) * 100;
  if (ok(r.alpha_in, r.alpha_held)) d.alpha_ratio = r.alpha_in / r.alpha_held;
  if (ok(r.price, r.alpha_in, r.alpha_held)) d.mcap = r.price * (r.alpha_in + r.alpha_held);
  return d;
}

/**
 * The totals of the line under the table. Rates the files do not carry
 * (emission, increase of locked τ) come from the JSON's top-level fields
 * when a backend writes them.
 */
export function totals(rows, snap) {
  const sum = (fn) => {
    let t = 0;
    for (const r of rows) {
      const v = fn(r);
      if (!Number.isFinite(v)) return undefined;
      t += v;
    }
    return t;
  };
  const s = snap.summary || {};
  const taoIn = sum((r) => r.tao_in);
  const locked = sum((r) => r.tao_locked);
  return {
    taoIn,
    locked,
    lockedPct: ok(taoIn, locked) && taoIn ? (locked / taoIn) * 100 : undefined,
    emission: s.emission,
    // Root stakers get root_prop of the validators' α and sell it; burned α
    // is the burned part of the miners' α. Both in τ at the current price.
    rootSelling: s.root_selling ?? sum((r) => r.price * r.root_prop * VALIDATOR_SHARE),
    burned: s.burned ?? sum((r) => (r.price * r.miner_burn * MINER_SHARE) / 100),
    lockedIncrease: s.locked_increase,
  };
}
