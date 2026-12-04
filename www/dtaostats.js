// dtaostats.io, drawn in the browser from dtaostats.json and dtaostats.csv.
//
// One module, no dependencies. The functions down to render() are pure and
// tested in node against captured pages; main() at the bottom is the browser
// part: fetch, draw, sort on header clicks, check for new data every minute.

// ---- numbers as Python prints them ------------------------------------------

/** Python "%.{p}f": like toFixed, but exact halves round to even and -0.0 keeps its sign. */
export function fixed(x, p) {
  if (!Number.isFinite(x)) return x !== x ? 'nan' : x > 0 ? 'inf' : '-inf';
  const a = Math.abs(x);
  let out = a.toFixed(p);
  if (/50{29}$/.test(a.toFixed(Math.min(p + 30, 100))) && Number(out.at(-1)) % 2) out = (a - 0.5 * 10 ** -p).toFixed(p);
  return (x < 0 || Object.is(x, -0) ? '-' : '') + out;
}

const ok = (...xs) => xs.every(Number.isFinite);
/** "%{w}.{p}f" of x*scale, or "-" in the same width when x is unknown. */
const num = (x, w, p, scale = 1) => (ok(x) ? fixed(x * scale, p) : '-').padStart(w);
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const tip = (title, text) => `<u title="${esc(title)}">${text}</u>`;

// ---- the files --------------------------------------------------------------

// CSV column -> field. The CSV's ratio columns are recomputed from full precision.
const CSV = {
  sn: 'sn', registered_at: 'registered_at', price: 'price', trading_price: 'trading_price', moving_price: 'moving_price', dereg: 'dereg',
  low_price: 'low_price', eq_price: 'eq_price', tao_in: 'tao_in', alpha_in: 'alpha_in', alpha_out: 'alpha_out',
  alpha_held: 'alpha_held', alpha_protocol: 'alpha_protocol', alpha_burned: 'alpha_burned', tao_locked: 'tao_locked',
  tao_dereg_excess: 'tao_dereg_excess', liq_price: 'liq_price', root_prop: 'root_prop',
  'yield_per_day%': 'dpy', 'yield_per_week%': 'wpy', 'yield_per_4week%': 'fpy', 'yield_per_year%': 'apy',
  'price_drop_one_day%': 'drop1', 'price_drop_one_week%': 'drop7', 'price_drop_four_weeks%': 'drop28',
  'net_yield_per_4week%': 'net_yield', miner_burn: 'miner_burn', 'est_yield_per_4week%': 'est_yield',
};
const SHARE = 0.41; // of each block's α: to miners, and to validators (root sells its part)
const value = (k, v) => (k === 'dereg' ? (v === '' || v == null ? undefined : String(v)) : v === '' || v == null || !Number.isFinite(+v) ? undefined : +v);

/**
 * Merge the parsed files: {block, time, extra, subnets: [record]} in file
 * order (by price), which is the order equal values keep when sorting.
 * json: the parsed object or null; csv: the text or null. The JSON wins.
 */
export function merge(json, csv) {
  const by = new Map();
  const rec = (sn) => by.get(sn) ?? by.set(sn, { sn }).get(sn);
  for (const [key, v] of Object.entries(json ?? {})) {
    const sn = /^sn(\d+)$/.exec(key)?.[1];
    if (!sn || typeof v !== 'object' || !v) continue;
    const r = rec(+sn);
    for (const [k, x] of Object.entries(v)) {
      if (k === 'yield_4wpct') r.est_yield = value(k, x);
      else if (k === 'burnpct') r.miner_burn = ok(+x) ? (x / SHARE) * 100 : undefined;
      else r[k] = value(k, x);
    }
  }
  const lines = (csv ?? '').split(/\r?\n/).filter((l) => l.trim());
  const head = (lines[0] ?? '').split(',').map((h) => CSV[h.trim().replace(/^"|"$/g, '')]);
  for (const line of lines.slice(1)) {
    const cells = line.split(',').map((c) => c.replace(/^"|"$/g, ''));
    const sn = value('sn', cells[head.indexOf('sn')]);
    if (sn === undefined) continue;
    const r = rec(sn);
    head.forEach((k, i) => { if (k && r[k] === undefined) r[k] = value(k, cells[i]); });
  }
  const j = json ?? {};
  return { block: value('block', j.block), time: value('time', j.time), extra: j, subnets: [...by.values()] };
}

// ---- what the files do not hold, worked out -------------------------------

const DAY = 7200; // blocks
const IMMUNE_DAYS = 60;
const UNFAVORABLE_FROM = 8409860; // first 💀 on the live page; the last subnet without is 8238082
const YOUNG_DAYS = 365;
const ROUGHLY_EQUAL = 1000; // α: smaller trades read "roughly equal"

const age = (r, s) => (ok(r.registered_at, s.block) ? (s.block - r.registered_at) / DAY : undefined);
const immune = (r, s) => age(r, s) < IMMUNE_DAYS;

function derive(r) {
  const d = { ...r };
  if (ok(r.apy)) for (const [k, days] of [['dpy', 1], ['wpy', 7], ['fpy', 28]]) {
    // The CSV rounds to 4 decimals; APY = 365.25 x carries the daily rate x best.
    const x = (r.apy * days) / 365.25;
    if (ok(r[k]) && Math.abs(x - r[k]) <= 6e-5) d[k] = x;
  }
  if (ok(r.low_price, r.price)) d.low_pct = (r.low_price / r.price) * 100;
  if (ok(r.liq_price, r.price)) d.liq_pct = (r.liq_price / r.price) * 100;
  if (ok(r.alpha_burned, r.alpha_out)) d.burn_pct = (r.alpha_burned / r.alpha_out) * 100;
  if (ok(r.alpha_in, r.alpha_held)) d.ratio = r.alpha_in / r.alpha_held;
  if (ok(r.tao_in, r.alpha_in, r.alpha_held)) {
    // The trade that leaves as much α in the pool as is held, priced as a
    // full-range position L = √(τ_in·α_in) moving √price from s0 to s1.
    const L = Math.sqrt(r.tao_in * r.alpha_in);
    const s0 = Math.sqrt(r.trading_price ?? r.price ?? r.tao_in / r.alpha_in);
    const s1 = L / ((r.alpha_in + r.alpha_held) / 2);
    d.eq = { alpha: Math.abs(L * (1 / s1 - 1 / s0)), tao: Math.abs(L * (s0 - s1)), buying: s1 > s0, price: s1 * s1 };
    d.eq_price ??= d.eq.price;
  }
  return d;
}

// ---- the page -------------------------------------------------------------

// [page key, header label, tooltip, spacing before it, sort value, first direction, ties]
const COLUMNS = [
  ['sn', 'SN', 'subnet number', ' ', (r) => r.sn],
  ['price', 'tr.price', 'current price: alpha_sqrt', '    ', (r) => r.price],
  ['mprice', 'm.price', 'moving average price used for dereg order', '    ', (r) => r.moving_price],
  ['low_price', 'low price', 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α', '  dereg  ', (r) => r.low_price],
  ['low_ratio', 'low%', 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held', ' ', (r) => r.low_pct],
  ['eqprice', 'eqpr', 'price at equilibrium', '   ', (r) => r.eq_price],
  ['tao_in', 'τ in', 'τ in the LP', '       ', (r) => r.tao_in, 'desc'],
  ['alpha_in', 'kαin', 'α in the LP, per 1000', '    ', (r) => r.alpha_in],
  ['alpha_held', 'kαheld', 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha', '  ', (r) => r.alpha_held],
  ['alpha_burned', 'kαbrnd', 'the amount of α burned (SubnetAlphaOut minus sum(holdings))', '/prot ', (r) => r.alpha_burned],
  ['bratio', 'burn%', 'the amount of α burned as percentage of α out', ' ', (r) => r.burn_pct],
  ['ratio', 'αin:αheld', 'the ratio between α in and α held', ' ', (r) => r.ratio, 'desc'],
  ['tao_locked', 'τlocked', 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α', '   ', (r) => r.tao_locked],
  ['dereg_excess', 'τde', 'dereg excess in τ', '    ', (r) => r.tao_dereg_excess],
  ['liq_price', 'liq price', 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved', '  ', (r) => r.liq_price],
  ['liq_ratio', 'ratio', 'liquidation price : current price', '   ', (r) => r.liq_pct, 'desc'],
  ['root_prop', 'prop', 'root proportion for this subnet', ' ', (r) => r.root_prop],
  ['apy', 'DPY  WPY   FPY  APY', 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!', '  ', (r) => r.apy],
  ['price_drop', 'd/w/4w pricedrop', 'simulated price drop due to root selling in 1, 7 and 28 days', '   ', (r) => r.drop7],
  ['net_yield', '4w yld', 'combined result of 4 week yield and price drop, excludes other sell pressure', '  ', (r) => r.net_yield],
  ['miner_burn', 'burn%', 'miner burn %', '  ', (r) => r.miner_burn, 'asc', 'sn'],
  ['est_yield', '4w est', 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)', ' ', (r) => r.est_yield],
].map(([key, label, title, pre, get, first = 'asc', ties = 'file']) => ({ key, label, title, pre, get, first, ties }));
const COLUMN = new Map(COLUMNS.map((c) => [c.key, c]));

/** "/priced.html" -> {key: 'price', d: true}; anything else is the front page, est_yieldu. */
export function view(path) {
  const m = /([a-z_]+)([du])\.html$/.exec(path ?? '');
  return m && COLUMN.has(m[1]) ? { key: m[1], d: m[2] === 'd' } : { key: 'est_yield', d: false };
}

/** Python's stable sorted(rows, key, reverse); unknown values last; m.price pages skip immune subnets. */
function order(rows, v, snap) {
  const c = COLUMN.get(v.key);
  const desc = (c.first === 'desc') === v.d;
  let base = v.key === 'mprice' ? rows.filter((r) => !immune(r, snap)) : rows.slice();
  if (c.ties === 'sn') base.sort((a, b) => a.sn - b.sn);
  const known = base.filter((r) => ok(c.get(r))).sort((a, b) => (desc ? c.get(b) - c.get(a) : c.get(a) - c.get(b)));
  return known.concat(base.filter((r) => !ok(c.get(r))));
}

function line(r, snap) {
  const a = age(r, snap);
  let out = `<a href="#sn${r.sn}">${String(r.sn).padStart(3)}</a>`;
  if (a !== undefined && r.registered_at >= UNFAVORABLE_FROM) {
    const left = IMMUNE_DAYS - a;
    out += tip(`UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${left > 0 ? fixed(left, 1) + ' days of immunity left' : 'not immune'})`, '💀');
  } else if (a < YOUNG_DAYS) out += tip(`${fixed(a, 1)} days old, not ready for takeover`, '+') + '&nbsp;';
  else out += '&nbsp;&nbsp;';
  const mcap = ok(r.price, r.alpha_in, r.alpha_held) ? fixed((r.price * (r.alpha_in + r.alpha_held)) / 1000, 1) + 'kτ' : '-';
  out += `<a href="https://taostats.io/subnets/${r.sn}/chart" class="" title="mcap: ${mcap}">${num(r.trading_price ?? r.price, 0, 3, 1000)} mτ/α</a>`;
  out += ` ${num(r.moving_price, 6, 3, 1000)} mτ/α ${(r.dereg ?? '').padEnd(4)}`; // "now", "16H", "9.3H"
  out += `${num(r.low_price, 6, 1, 1000)} mτ/α=${num(r.low_pct, 4, 1)}%`;
  out += ` ${num(r.eq_price, 8, 4, 1000)} ${num(r.tao_in, 8, 1)} ${num(r.alpha_in, 7, 1, 1e-3)} ${num(r.alpha_held, 7, 1, 1e-3)}`;
  out += r.alpha_protocol ? '/' + num(r.alpha_protocol, 4, 1, 1e-3) : '     ';
  const burned = `${num(r.alpha_burned, 6, 1, 1e-3)}=${num(r.burn_pct, 4, 1)}%`;
  out += ' ' + (ok(r.alpha_out, r.alpha_held, r.alpha_burned)
    ? tip(`${fixed(r.alpha_out, 0)} α out - ${fixed(r.alpha_held, 0)} α held = ${fixed(r.alpha_burned, 0)} α burned`, burned)
    : burned);
  out += ' ' + (!ok(r.ratio) ? '-'.padStart(9) : r.ratio >= 1 ? `${num(r.ratio, 4, 2)}:1.00` : `1.00:${num(1 / r.ratio, 4, 2)}`);
  out += ` ${num(r.tao_locked, 9, 1)} ${num(r.tao_dereg_excess, 6, 1)}`;
  const liq = `${num(r.liq_price, 6, 2, 1000)} mτ/α=${num(r.liq_pct, 5, 1)}%`;
  const e = r.eq;
  out += ' ' + (!e ? liq : e.alpha < ROUGHLY_EQUAL ? tip('price is (roughly) equal to liquidation price', liq)
    : tip(`${e.buying ? 'buying' : 'selling'} ${fixed(e.alpha / 1000, 1)} kα for ${fixed(e.tao, 1)} τ would lead to equilibrium between price and liquidation price at ${fixed(e.price * 1000, 2)} mτ/α`, liq));
  out += ` ${num(r.root_prop, 5, 3)} `;
  out += [['DPY', 'daily', r.dpy, 3], ['WPY', 'weekly', r.wpy, 4], ['FPY', '4-weekly', r.fpy, 5], ['APY', 'annual', r.apy, 6]]
    .map(([n, t, x, w]) => tip(`${n}; ${t} percentage yield of α`, num(x, w, 1) + '%')).join('');
  out += [[r.drop1, 5], [r.drop7, 5], [r.drop28, 5], [r.net_yield, 6], [r.miner_burn, 6], [r.est_yield, 6]]
    .map(([x, w]) => num(x, w, 1) + '%').join('');
  return out;
}

/** `date --utc`: "Fri Dec  4 09:25:52 PM UTC 2026" */
export function date(t) {
  if (!ok(t)) return '-';
  const d = new Date(t * 1000);
  const two = (n) => String(n).padStart(2, '0');
  const h = d.getUTCHours();
  return `${'SunMonTueWedThuFriSat'.substr(d.getUTCDay() * 3, 3)} ${'JanFebMarAprMayJunJulAugSepOctNovDec'.substr(d.getUTCMonth() * 3, 3)} ` +
    `${String(d.getUTCDate()).padStart(2)} ${two(h % 12 || 12)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'} UTC ${d.getUTCFullYear()}`;
}

const PROMPT = '(.venv) root@dtaostats.io:/var/www/html# ';

/** The page body as dtaostats.io serves it for this view: {html, rows: [{sn, cls}]}. */
export function render(snap, v, origin = 'https://dtaostats.io') {
  const all = snap.subnets.map(derive);
  if (!all.some((r) => r.dereg) && all.filter((r) => !immune(r, snap)).every((r) => ok(r.moving_price))) {
    const next = all.filter((r) => !immune(r, snap)).sort((a, b) => a.moving_price - b.moving_price)[0];
    if (next) next.dereg = 'now'; // lowest moving price outside immunity goes next
  }
  const sorted = order(all, v, snap);
  // price pages mark each new high of α in : α held
  let best = -Infinity;
  const rows = sorted.map((r) => {
    const high = v.key === 'price' && r.ratio > best;
    if (high) best = r.ratio;
    return { sn: r.sn, cls: high ? 'highlight' : '', r };
  });
  const sum = (f) => all.reduce((t, r) => t + f(r), 0);
  const x = snap.extra;
  const tot = [sum((r) => r.tao_in), sum((r) => r.tao_locked)];
  const n = (y, p) => (ok(y) ? fixed(y, p) : '-');
  const other = v.d ? 'u' : 'd';
  const html = [
    `<span>${PROMPT}date --utc</span>`,
    `<b>${date(snap.time)}</b>`,
    `<span>${PROMPT}python tokenomics.py --step 20</span>`,
    COLUMNS.map((c) => (c.key === 'sn' ? c.pre : c.pre.replace(/ /g, '&nbsp;')) + `<a href="${c.key}${other}.html" title="${esc(c.title)}">${c.label}</a>`).join('') + '&nbsp;',
    ...rows.map(({ r, cls }) => `<i id="sn${r.sn}" class="${cls}">${line(r, snap)}</i>`),
    `<b>block #${snap.block ?? '-'}: τ in pools: ${n(tot[0], 1)} total, ${n(tot[1], 1)} locked (${n((tot[1] / tot[0]) * 100, 1)}%), ` +
      `emission ${n(x.emission, 3)} τ/block, root selling ${n(x.root_selling ?? sum((r) => r.price * r.root_prop * SHARE), 3)} τ/block, ` +
      `${n(x.burned ?? sum((r) => (r.price * r.miner_burn * SHARE) / 100), 3)} τ/block burned (as alpha), ${n(x.locked_increase, 3)} τ/block increase of locked τ</b>`,
    `<span>${PROMPT}echo "$DISCLAIMER"</span>`,
    `<i style="width:100%;white-space:pre-line;">The information presented here does not constitute financial advice, and may contain errors. Use at your own risk, do your own research. For detailed calculations please use the numbers in the CSV at <a href="${origin}/dtaostats.csv">${origin}/dtaostats.csv</a> or the JSON at <a href="${origin}/dtaostats.json">${origin}/dtaostats.json</a>, as they have more decimals than those presented here.</i>`,
    `<span>${PROMPT}</span>`,
  ].join('\n') + '\n';
  return { html, rows: rows.map(({ sn, cls }) => ({ sn, cls })) };
}

// ---- the browser ------------------------------------------------------------

const EVERY = 60; // s between checks for new data
const STALE = 15 * 60; // s: older data turns the date red

async function get(name) {
  try {
    const res = await fetch(name, { cache: 'no-cache' });
    return res.ok ? { text: await res.text(), from: (res.headers.get('X-Data-Source') ?? '').split(' ')[0], date: Date.parse(res.headers.get('Last-Modified')) / 1000 } : null;
  } catch {
    return null;
  }
}

export async function main() {
  let snap = null;
  let failed = false;
  let first = true;
  let page = location.pathname; // the page drawn, to tell page changes from #snN changes
  const mark = () => {
    const b = document.querySelector('body > b');
    if (!snap || !b) return;
    const age = Date.now() / 1000 - snap.time;
    b.title = `block #${snap.block ?? '-'}, data ${ok(age) ? Math.round(age) + ' s old' : 'of unknown age'}${failed ? ', last check failed' : ''}`;
    b.className = failed || age > STALE ? 'problem' : '';
  };
  const draw = () => {
    page = location.pathname;
    const y = scrollY;
    document.body.innerHTML = snap
      ? render(snap, view(location.pathname), location.origin).html
      : `<span>${PROMPT}python tokenomics.py --step 20</span>\n<b class="problem">dtaostats.json, dtaostats.csv: not found</b>\n<span>${PROMPT}</span>\n`;
    mark();
    target(first);
    if (!first) scrollTo(0, y);
    first = false;
  };
  // The #snN row is a new element after a draw, which :target does not
  // follow: the class "target" (styled in index.html) stands in for it.
  const target = (scroll) => {
    document.querySelector('i.target')?.classList.remove('target');
    const el = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    el?.classList.add('target');
    if (scroll) el?.scrollIntoView();
  };
  addEventListener('hashchange', () => target(false));
  let busy = false;
  const load = async () => {
    if (busy) return;
    busy = true;
    let [j, c] = await Promise.all([get('dtaostats.json'), get('dtaostats.csv')]);
    // never mix a local file with an upstream one
    if (j && c && j.from !== c.from) [j, c] = j.from === 'local' ? [j, null] : c.from === 'local' ? [null, c] : [j, c];
    let next = null;
    try {
      next = j || c ? merge(j && JSON.parse(j.text), c?.text) : null;
    } catch { /* a half-written file: try again next time */ }
    busy = false;
    failed = !next;
    if (next) next.time ??= c?.date;
    if (next && (!snap || next.block > snap.block || (next.block === snap.block && next.time !== snap.time) || !ok(next.block))) {
      snap = next;
      draw();
    } else if (snap) mark();
    else draw();
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href$=".html"]');
    if (!a || a.origin !== location.origin || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    history.pushState(null, '', a.pathname + location.search);
    draw();
  });
  addEventListener('popstate', () => {
    if (location.pathname !== page) draw(); // not for a #snN change
  });
  await load();
  setInterval(() => document.hidden || load(), EVERY * 1000);
}

if (typeof document !== 'undefined') main();
