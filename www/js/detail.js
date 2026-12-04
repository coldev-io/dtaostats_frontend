// `show N`: everything known about one subnet, at full precision, with
// where each number comes from.

import { ageDays, isImmune, marker, IMMUNITY_DAYS } from './derive.js';

// [field, unit, meaning]; derived fields say how they are worked out.
const FIELDS = [
  ['price', 'τ/α', 'current price (alpha_sqrt²)'],
  ['moving_price', 'τ/α', 'moving average price, dereg order'],
  ['low_price', 'τ/α', 'τ_locked / (α_in + α_held)'],
  ['low_ratio', '%', 'low_price / price'],
  ['eq_price', 'τ/α', 'τ_in·α_in / ((α_in + α_held)/2)²'],
  ['tao_in', 'τ', 'SubnetTAO, τ in the pool'],
  ['alpha_in', 'α', 'SubnetAlphaIn, α in the pool'],
  ['alpha_out', 'α', 'SubnetAlphaOut'],
  ['alpha_held', 'α', 'held by stakers, protocol α included'],
  ['alpha_protocol', 'α', 'protocol α'],
  ['alpha_burned', 'α', 'α_out - α_held'],
  ['burn_ratio', '%', 'α_burned / α_out'],
  ['alpha_ratio', '', 'α_in / α_held'],
  ['mcap', 'τ', 'price · (α_in + α_held)'],
  ['tao_locked', 'τ', 'left in the pool if all holders sell'],
  ['tao_dereg_excess', 'τ', 'dereg excess'],
  ['liq_price', 'τ/α', 'τ_in / α_held'],
  ['liq_ratio', '%', 'liq_price / price'],
  ['root_prop', '', 'root proportion'],
  ['dpy', '%', 'yield per day, in α'],
  ['wpy', '%', 'yield per week'],
  ['fpy', '%', 'yield per 4 weeks'],
  ['apy', '%', 'yield per year (365.25 days)'],
  ['drop_1d', '%', 'price drop from root selling, 1 day'],
  ['drop_7d', '%', '7 days'],
  ['drop_28d', '%', '28 days'],
  ['net_yield', '%', '4-week yield and price drop'],
  ['miner_burn', '%', 'share of miner emission burned'],
  ['est_yield', '%', 'net yield with miners selling'],
];

/** Lines of text about subnet `sn` in a prepared snapshot, or an error line. */
export function detail(prepared, sn) {
  const r = prepared.rows.find((x) => x.sn === sn);
  if (!r) return [`show: sn${sn}: no such subnet`];
  const out = [];
  const age = ageDays(r, prepared);
  const mk = marker(r, prepared);
  out.push(`sn${sn}` + (age !== undefined
    ? `: registered at block ${r.registered_at}, ${age.toFixed(1)} days ago, ${isImmune(r, prepared) ? `immune for ${(IMMUNITY_DAYS - age).toFixed(1)} more days` : 'not immune'}`
    : ''));
  if (mk) out.push(`  ${mk.sign} ${mk.title}`);
  if (r.dereg) out.push(`  dereg: ${r.dereg}`);
  for (const [k, unit, meaning] of FIELDS) {
    const v = r[k];
    out.push(`  ${k.padEnd(17)}${(Number.isFinite(v) ? String(Number(v.toPrecision(15))) : '-').padStart(24)} ${unit.padEnd(4)}${meaning}`);
  }
  const eq = r.equilibrium;
  if (eq) out.push(`  equilibrium: ${eq.buying ? 'buy' : 'sell'} ${eq.alpha.toFixed(1)} α for ${eq.tao.toFixed(1)} τ, price ${eq.price}`);
  out.push(`  https://taostats.io/subnets/${sn}/chart`);
  return out;
}
