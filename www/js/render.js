// Pure rendering: rows + view → the terminal screen as an HTML string (no DOM needed).
import { ascending, BY_SORT, COLUMNS } from './columns.js';
import { dateUtc, esc, fix, fixUnit, isNum } from './format.js';

// Chain constants, used when the backend does not export them (see README "Row markers").
export const CHAIN = {
  immunity: 432_000,             // NetworkImmunityPeriod on finney, block 9,645,574 (coinbase/root.rs)
  oneYear: 7200 * 365 + 1800,    // staking/lock.rs::ONE_YEAR, minimum age for an ownership takeover
  skullAge: 1_296_000,           // 180 days, as on the live page (= SubtensorInitialNetworkImmunity)
  blockTime: 12,
};
export const PROMPT = '(.venv) root@dtaostats.io:/var/www/html# ';
export const DEFAULT_VIEW = { sort: 'est_yield', dir: 'u', grep: '', pins: [], narrow: false };
const DISCLAIMER = 'The information presented here does not constitute financial advice, and may contain errors. ' +
  'Use at your own risk, do your own research. For detailed calculations please use the numbers in the CSV at ' +
  '<a href="https://dtaostats.io/dtaostats.csv">https://dtaostats.io/dtaostats.csv</a> or the JSON at ' +
  '<a href="https://dtaostats.io/dtaostats.json">https://dtaostats.io/dtaostats.json</a>, as they have more ' +
  'decimals than those presented here.';

const nbsp = (s) => s.replace(/_/g, '&nbsp;');
export const strip = (html) => html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

function chainOf(meta) {
  return {
    immunity: isNum(meta.network_immunity_period) ? meta.network_immunity_period : CHAIN.immunity,
    blockTime: isNum(meta.block_time) && meta.block_time > 0 ? meta.block_time : CHAIN.blockTime,
  };
}

const isImmune = (r, block, c) => isNum(block) && isNum(r.registered_at) && block < r.registered_at + c.immunity;

/** Row marker: 💀 younger than 180 days, + younger than ONE_YEAR (README "Row markers"). */
export function marker(r, block, c) {
  if (!isNum(block) || !isNum(r.registered_at)) return '&nbsp;&nbsp;';
  const age = block - r.registered_at;
  const days = (blocks) => fix((blocks * c.blockTime) / 86400, 0, 1);
  if (age < CHAIN.skullAge) {
    const left = r.registered_at + c.immunity - block;
    const why = left > 0 ? `${days(left)} days of immunity left` : 'not immune';
    return `<u title="UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${why})">💀</u>`;
  }
  if (age < CHAIN.oneYear) return `<u title="${days(age)} days old, not ready for takeover">+</u>&nbsp;`;
  return '&nbsp;&nbsp;';
}

/** coinbase/root.rs::get_network_to_prune: lowest moving price among non-immune, ties to oldest. */
export function pruneCandidate(rows, block, c) {
  let best = null;
  for (const r of rows) {
    if (!isNum(r.moving_price) || !isNum(block) || isImmune(r, block, c)) continue;
    if (!best || r.moving_price < best.moving_price ||
      (r.moving_price === best.moving_price && r.registered_at < best.registered_at)) best = r;
  }
  return best?.sn ?? null;
}

/**
 * Order rows for a view (see columns.js for what `d` and `u` mean); missing values last. Ties go
 * by SN, or by price for columns marked `tie: 'price'`, in both directions (measured on the pages).
 */
export function order(rows, view, block, c, columns = COLUMNS) {
  const col = columns.find((x) => x.sort === view.sort) ?? BY_SORT.get(DEFAULT_VIEW.sort);
  const sign = ascending(col, view.dir) ? 1 : -1;
  const price = BY_SORT.get('price').value;
  const byPrice = (a, b) => (isNum(price(a)) && isNum(price(b)) ? price(a) - price(b) : 0);
  const tie = (a, b) => (col.tie === 'price' && byPrice(a, b)) || a.sn - b.sn;
  let list = rows;
  if (col.sort === 'mprice') list = rows.filter((r) => !isImmune(r, block, c));   // dereg order
  return [...list].sort((a, b) => {
    const x = col.value(a), y = col.value(b);
    if (!isNum(x) || !isNum(y)) return isNum(x) ? -1 : isNum(y) ? 1 : tie(a, b);
    return sign * (x - y) || tie(a, b);
  });
}

/** Price pages only: rows whose alpha_in/alpha_held beats every row above them. */
export function highlights(ordered) {
  const out = new Set();
  let best = -Infinity;
  for (const r of ordered) {
    if (isNum(r.alpha_ratio) && r.alpha_ratio > best) { best = r.alpha_ratio; out.add(r.sn); }
  }
  return out;
}

const clamp = (v, lo, hi, dflt) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

/** Backend columns (`meta.columns`). The key becomes a URL, so only plain identifiers are taken. */
export function extraColumns(meta) {
  if (!Array.isArray(meta.columns)) return [];
  const known = new Set(COLUMNS.map((c) => c.sort));
  const ok = (s) => typeof s?.key === 'string' && /^[a-z][a-z0-9_]{0,39}$/i.test(s.key) && !known.has(s.key);
  return meta.columns.filter(ok).map((s) => {
    const w = clamp(s.width, 1, 20, 9), p = clamp(s.decimals, 0, 10, 2);
    const text = (v, dflt) => (typeof v === 'string' ? v.slice(0, 200) : dflt);
    return {
      id: s.key, sort: s.key, head: [text(s.header, s.key), '_'], title: text(s.title, s.key),
      value: (r) => r[s.key], formula: text(s.formula, 'from the backend'),
      cell: (r) => ' ' + fixUnit(isNum(r[s.key]) ? r[s.key] : null, w, p, esc(text(s.unit, ''))),
    };
  });
}

/** Everything the screen needs, derived once per data load and view. */
export function table(data, view) {
  const { meta, rows } = data;
  const c = chainOf(meta);
  const block = meta.block;
  const prune = pruneCandidate(rows, block, c);
  const all = [...COLUMNS, ...extraColumns(meta)];
  const columns = all.filter((col) => !view.narrow || col.narrow);
  const ordered = order(rows, view, block, c, all);
  const lit = view.sort === 'price' ? highlights(ordered) : new Set();
  const lines = ordered.map((r) => {
    const mcap = isNum(r.price) && isNum(r.alpha_in) && isNum(r.alpha_held)
      ? `${fix((r.price * (r.alpha_in + r.alpha_held)) / 1000, 0, 1)}kτ` : '-';
    const x = { marker: marker(r, block, c), dereg: r.sn === prune, mcap };
    const cells = columns.map((col) => col.cell(r, x));
    return { sn: r.sn, r, highlight: lit.has(r.sn), cells, html: cells.join('') };
  });
  if (view.grep) {
    let re;                                               // an invalid regex greps as plain text
    try {
      re = new RegExp(view.grep, 'i');
    } catch {
      re = { test: (s) => s.toLowerCase().includes(view.grep.toLowerCase()) };
    }
    lines.splice(0, lines.length, ...lines.filter((l) => view.pins.includes(l.sn) || re.test(strip(l.html))));
  }
  const pinned = view.pins.map((sn) => lines.find((l) => l.sn === sn)).filter(Boolean);
  const list = [...pinned, ...lines.filter((l) => !view.pins.includes(l.sn))];
  return { meta, block, columns, lines: list, pinned: new Set(pinned.map((l) => l.sn)) };
}

function header(t, view, query) {
  const dir = view.dir === 'd' ? 'u' : 'd';
  const link = (col, label) => `<a href="${col.sort}${dir}.html${query}" title="${esc(col.title)}">${label}</a>`;
  if (!view.narrow) return ' ' + t.columns.map((col) => link(col, esc(col.head[0])) + nbsp(col.head[1])).join('');
  // Phone layout: each label right-aligned over its column (SN left-aligned).
  return t.columns.map((col, i) => {
    const width = Math.max(1, ...t.lines.map((l) => strip(l.cells[i]).length));
    const label = i === 0 ? ` ${col.head[0]}`.padEnd(width) : col.head[0].padStart(width);
    return link(col, esc(label).replace(/ /g, '&nbsp;'));
  }).join('');
}

function footer(t, rows) {
  const sum = (k) => rows.reduce((s, r) => s + (isNum(r[k]) ? r[k] : 0), 0);
  const total = sum('tao_in'), locked = sum('tao_locked'), m = t.meta;
  const f3 = (v) => fix(isNum(v) ? v : null, 0, 3);
  return `block #${isNum(t.block) ? t.block : '-'}: τ in pools: ${fix(total, 0, 1)} total, ${fix(locked, 0, 1)} locked ` +
    `(${fix(total ? (locked / total) * 100 : null, 0, 1)}%), emission ${f3(m.emission)} τ/block, ` +
    `root selling ${f3(m.root_sell)} τ/block, ${f3(m.burn_as_alpha)} τ/block burned (as alpha), ` +
    `${f3(m.locked_increase)} τ/block increase of locked τ`;
}

/** The command line, carrying the current flags: it doubles as the permalink. */
export function command(view) {
  const flags = [];
  if (view.sort !== DEFAULT_VIEW.sort || view.dir !== DEFAULT_VIEW.dir) {
    flags.push(`--sort ${view.sort}`, ascending(BY_SORT.get(view.sort), view.dir) ? '--asc' : '--desc');
  }
  if (view.grep) flags.push(`--grep '${view.grep}'`);
  if (view.pins.length) flags.push(`--pin ${view.pins.join(',')}`);
  if (view.narrow) flags.push('--narrow');
  return ['python tokenomics.py --step 20', ...flags].join(' ');
}

/**
 * Shell comments under the command line, for backends that say where the forecast comes from:
 * `horizons` (array or object of {days|label, from_block, run_s}), `settings`, `block_time`.
 */
export function comments(meta) {
  const out = [];
  const c = chainOf(meta);
  const h0 = meta.horizons;
  const list = Array.isArray(h0) ? h0
    : h0 && typeof h0 === 'object' ? Object.entries(h0).map(([label, h]) => ({ label, ...h })) : [];
  const parts = list.filter((h) => h && typeof h === 'object').map((h) => {
    const name = h.label ?? (isNum(h.days) ? `${h.days}d` : '?');
    if (!isNum(h.from_block)) return name;
    const age = isNum(meta.block) ? ` (${fix(((meta.block - h.from_block) * c.blockTime) / 60, 0, 0)} min old)` : '';
    return `${name} from block #${h.from_block}${age}${isNum(h.run_s) ? `, ${fix(h.run_s, 0, 1)} s run` : ''}`;
  });
  if (parts.length) out.push(`# forecast: ${parts.join('; ')}`);
  if (meta.settings && typeof meta.settings === 'object') {
    const pairs = Object.entries(meta.settings).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`);
    out.push(`# settings: ${pairs.join(' ')}`);
  }
  if (isNum(meta.block_time) && meta.block_time !== CHAIN.blockTime) out.push(`# block time: ${meta.block_time} s`);
  if (meta.spec_version !== undefined) out.push(`# runtime spec_version ${meta.spec_version}`);
  return out.map((l) => `<span>${esc(l)}</span>`);
}

/** The whole screen above the interactive prompt. */
export function screen(data, view, { query = '', sticky = false } = {}) {
  const t = table(data, view);
  const time = data.meta.time;
  const rows = t.lines.map((l) => {
    const cls = [l.highlight ? 'highlight' : '', t.pinned.has(l.sn) ? 'pinned' : ''].filter(Boolean).join(' ');
    return `<i id="sn${l.sn}" class="${cls}">${l.html}</i>`;
  });
  return [
    `<span>${PROMPT}date --utc</span>`,
    `<b>${isNum(time) ? dateUtc(time) : '-'}</b>`,
    `<span>${PROMPT}${esc(command(view))}</span>`,
    ...comments(data.meta),
    sticky ? `<div class="head">${header(t, view, query)}</div>${rows.shift() ?? ''}` : header(t, view, query),
    ...rows,
    `<b>${footer(t, data.rows)}</b>`,
    `<span>${PROMPT}echo "$DISCLAIMER"</span>`,
    `<i style="width:100%;white-space:pre-line;">${DISCLAIMER}</i>`,
  ].join('\n') + '\n';
}

