// The header line, a subnet's line (as lists of parts) and the totals line. A part is plain text
// or {text, title, href, ...}; joined, the parts are the exact line dtaostats.io
// prints. Every value has the original's fixed width (see format.js) and a
// missing value leaves blanks of that width, so the columns line up under the
// header the same way, and a value wider than its slot pushes the rest of its
// row, as it does on the original.

import { blank, fixed, isNum, kilo, mtao, pct, ratio } from './format.js';

const TAOSTATS = (sn) => `https://taostats.io/subnets/${sn}/chart`;

/** Header link: `key` is its sort key (sort.js), named after the original's pre-sorted page. */
const link = (key, text, title) => ({ key, text, title });

export const HEADER = [
  ' ', link('sn', 'SN', 'subnet number'),
  '    ', link('price', 'tr.price', 'current price: alpha_sqrt'),
  '    ', link('mprice', 'm.price', 'moving average price used for dereg order'),
  '  dereg  ', link('low_price', 'low price', 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α'),
  ' ', link('low_ratio', 'low%', 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held'),
  '   ', link('eqprice', 'eqpr', 'price at equilibrium'),
  '       ', link('tao_in', 'τ in', 'τ in the LP'),
  '    ', link('alpha_in', 'kαin', 'α in the LP, per 1000'),
  '  ', link('alpha_held', 'kαheld', 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha'),
  '/prot ', link('alpha_burned', 'kαbrnd', 'the amount of α burned (SubnetAlphaOut minus sum(holdings))'),
  ' ', link('bratio', 'burn%', 'the amount of α burned as percentage of α out'),
  ' ', link('ratio', 'αin:αheld', 'the ratio between α in and α held'),
  '   ', link('tao_locked', 'τlocked', 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α'),
  '    ', link('dereg_excess', 'τde', 'dereg excess in τ'),
  '  ', link('liq_price', 'liq price', 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved'),
  '   ', link('liq_ratio', 'ratio', 'liquidation price : current price'),
  ' ', link('root_prop', 'prop', 'root proportion for this subnet'),
  '  ', link('apy', 'DPY  WPY   FPY  APY', 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!'),
  '   ', link('price_drop', 'd/w/4w pricedrop', 'simulated price drop due to root selling in 1, 7 and 28 days'),
  '  ', link('net_yield', '4w yld', 'combined result of 4 week yield and price drop, excludes other sell pressure'),
  '  ', link('miner_burn', 'burn%', 'miner burn %'),
  ' ', link('est_yield', '4w est', 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)'),
  ' ',
];

/** Text with a tooltip; plain text when there is nothing to explain. */
const tip = (text, title) => (title && text.trim() ? { text, title } : text);

/** "value=ratio%", e.g. "  1.8 mτ/α=13.6%"; blanks when the value is missing. */
function pair(value, text, ratioPct, width) {
  return isNum(value) ? `${text}=${pct(ratioPct, width)}` : blank(text.length + width + 2);
}

function deregTitle(r, blockSeconds) {
  let when = '';
  if (isNum(r.immunity_left)) {
    when = r.immunity_left > 0
      ? ` (${fixed((r.immunity_left * blockSeconds) / 86400, 1)} days of immunity left)`
      : ' (not immune)';
  }
  return `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH${when}`;
}

/**
 * Subnet ownership can pass to the lock-conviction leader only once the subnet is
 * this many blocks old (subtensor staking/lock.rs: ONE_YEAR = 7200 * 365 + 1800).
 */
export const TAKEOVER_AGE_BLOCKS = 7200 * 365 + 1800;

/**
 * The two character cells after the subnet number: 💀 (two cells wide) for the
 * unfavorable deregistration rule, else + while the subnet is too young for an
 * ownership takeover, else blank.
 */
function marker(r, ctx) {
  if (r.dereg_unfavorable) return [{ text: '💀', title: deregTitle(r, ctx.blockSeconds) }];
  if (isNum(r.age_blocks) && r.age_blocks >= 0 && r.age_blocks < TAKEOVER_AGE_BLOCKS) {
    const days = (r.age_blocks * ctx.blockSeconds) / 86400;
    return [{ text: '+', title: `${fixed(days, 1)} days old, not ready for takeover` }, ' '];
  }
  return ['  '];
}

/** tr.price links to the subnet's chart; the only value printed without padding. */
function price(r) {
  if (!isNum(r.price)) return blank(10);
  return {
    text: mtao(r.price, 3),
    href: TAOSTATS(r.sn),
    title: isNum(r.mcap) ? `mcap: ${fixed(r.mcap / 1000, 1)}kτ` : undefined,
    external: true,
  };
}

/** m.price, and "now" in the dereg slot for the subnet next in line for deregistration. */
function movingPrice(r) {
  const title = isNum(r.dereg_rank) ? `next in line for deregistration: #${r.dereg_rank}` : undefined;
  return [tip(mtao(r.mprice, 3, 6), title), ' ', (r.dereg_next ? 'now' : '').padEnd(4)];
}

/** αin:αheld from the two amounts, or from the ready-made ratio when the data only has that. */
const poolRatio = (r) => (isNum(r.alpha_in) && isNum(r.alpha_held) ? ratio(r.alpha_in, r.alpha_held) : ratio(r.alpha_ratio, 1));

/** "held/prot": protocol alpha in 4 characters, its slot blank when there is none. */
function held(r) {
  return kilo(r.alpha_held, 7) + (r.alpha_protocol > 0 ? `/${kilo(r.alpha_protocol, 4)}` : blank(5));
}

function burned(r) {
  const known = isNum(r.alpha_out) && isNum(r.alpha_held) && isNum(r.alpha_burned);
  return tip(
    pair(r.alpha_burned, kilo(r.alpha_burned, 6), r.bratio, 4),
    known && `${fixed(r.alpha_out, 0)} α out - ${fixed(r.alpha_held, 0)} α held = ${fixed(r.alpha_burned, 0)} α burned`,
  );
}

/** A trade to the equilibrium price below this much alpha is not named: the original then calls the prices equal. */
const SMALL_TRADE_ALPHA = 1000;

/** The liq price tooltip: the trade that would bring the price to the equilibrium price. */
function tradeTitle(t, eqPrice) {
  if (t.alpha < SMALL_TRADE_ALPHA) return 'price is (roughly) equal to liquidation price';
  return `${t.sell ? 'selling' : 'buying'} ${fixed(t.alpha / 1000, 1)} kα for ${fixed(t.tao, 1)} τ `
    + `would lead to equilibrium between price and liquidation price at ${fixed(eqPrice * 1000, 2)} mτ/α`;
}

function liquidation(r) {
  return tip(pair(r.liq_price, mtao(r.liq_price, 2, 6), r.liq_ratio, 5), r.eq_trade && tradeTitle(r.eq_trade, r.eq_price));
}

function yields(r) {
  return [
    tip(pct(r.dpy, 3), 'DPY; daily percentage yield of α'),
    tip(pct(r.wpy, 4), 'WPY; weekly percentage yield of α'),
    tip(pct(r.fpy, 5), 'FPY; 4-weekly percentage yield of α'),
    tip(pct(r.apy, 6), 'APY; annual percentage yield of α'),
  ];
}

/** One subnet's line. `ctx` = {blockSeconds}. */
export function rowParts(r, ctx) {
  return [
    { text: String(r.sn).padStart(3), href: `#sn${r.sn}` }, ...marker(r, ctx), price(r),
    ' ', ...movingPrice(r),
    ' ', pair(r.low_price, mtao(r.low_price, 1, 5), r.low_ratio, 4),
    ' ', fixed(isNum(r.eq_price) ? r.eq_price * 1000 : undefined, 4, 8),
    ' ', fixed(r.tao_in, 1, 8),
    ' ', kilo(r.alpha_in, 7),
    ' ', held(r),
    ' ', burned(r),
    ' ', poolRatio(r),
    ' ', fixed(r.tao_locked, 1, 9),
    ' ', fixed(r.dereg_excess, 1, 6),
    ' ', liquidation(r),
    ' ', fixed(r.root_prop, 3, 5),
    ' ', ...yields(r),
    pct(r.drop_1d, 5), pct(r.drop_1w, 5), pct(r.price_drop, 5),
    pct(r.net_yield, 6), pct(r.miner_burn, 6), pct(r.est_yield, 6),
  ];
}

/** Per-block network totals a backend can add (`summary`), worded as on the original's line. */
const PER_BLOCK = [
  ['emission_per_block', (v) => `emission ${v} τ/block`],
  ['injected_per_block', (v) => `${v} τ/block injected`],
  ['chain_buys_per_block', (v) => `${v} τ/block chain buys`],
  ['root_selling_per_block', (v) => `root selling ${v} τ/block`],
  ['burned_per_block', (v) => `${v} τ/block burned (as alpha)`],
  ['locked_increase_per_block', (v) => `${v} τ/block increase of locked τ`],
];

/** The line under the rows: the block, the τ in all pools and how much of it is locked, then the per-block totals. */
export function totalsLine(meta, rows) {
  const sum = (field) => rows.reduce((total, r) => total + (isNum(r[field]) ? r[field] : 0), 0);
  const taoIn = sum('tao_in');
  const locked = taoIn > 0 ? `, ${fixed(sum('tao_locked'), 1)} locked (${fixed((100 * sum('tao_locked')) / taoIn, 1)}%)` : '';
  const summary = meta.summary ?? {};
  const perBlock = PER_BLOCK.filter(([key]) => isNum(summary[key])).map(([key, text]) => text(fixed(summary[key], 3)));
  return [`block #${meta.block ?? '?'}: τ in pools: ${fixed(taoIn, 1)} total${locked}`, ...perBlock].join(', ');
}

/** The text of a list of parts, as it reads on the page. */
export const lineText = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.text)).join('');
