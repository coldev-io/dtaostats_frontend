'use strict';
// dtaostats frontend: renders dtaostats.json / dtaostats.csv as the classic
// terminal table. No dependencies, no build step.
//
// The pure functions (parsing, model building, rendering) work without a DOM so
// they can be tested under node; the browser glue lives at the bottom.

(function (root) {
  // ---------------------------------------------------------------- data model

  // Canonical field name -> names accepted in the data (CSV header, JSON key).
  const FIELDS = {
    sn: ['sn', 'netuid'],
    registered_at: ['registered_at', 'network_registered_at'],
    price: ['price'],
    moving_price: ['moving_price', 'mprice', 'm_price'],
    low_price: ['low_price'],
    low_ratio: ['low_price/price%', 'low_ratio'],
    eq_price: ['eq_price'],
    tao_in: ['tao_in'],
    alpha_in: ['alpha_in'],
    alpha_out: ['alpha_out'],
    alpha_held: ['alpha_held'],
    alpha_protocol: ['alpha_protocol'],
    alpha_burned: ['alpha_burned'],
    alpha_burned_pct: ['alpha_burned%', 'alpha_burned_pct'],
    alpha_ratio: ['alpha_in/alpha_held', 'alpha_ratio'],
    tao_locked: ['tao_locked'],
    tao_dereg_excess: ['tao_dereg_excess'],
    liq_price: ['liq_price'],
    liq_ratio: ['liq_price/price%', 'liq_ratio'],
    root_prop: ['root_prop'],
    yield_day: ['yield_per_day%', 'yield_day'],
    yield_week: ['yield_per_week%', 'yield_week'],
    yield_4week: ['yield_per_4week%', 'yield_4week'],
    yield_year: ['yield_per_year%', 'yield_year'],
    price_drop_day: ['price_drop_one_day%', 'price_drop_day'],
    price_drop_week: ['price_drop_one_week%', 'price_drop_week'],
    price_drop_4week: ['price_drop_four_weeks%', 'price_drop_4week'],
    net_yield_4week: ['net_yield_per_4week%', 'net_yield_4week'],
    miner_burn: ['miner_burn'], // % of miner emission burned (dtaostats.json `burnpct` is a share of total emission, not this)
    est_yield_4week: ['est_yield_per_4week%', 'yield_4wpct', 'est_yield_4week'],
  };
  const ALIAS = {};
  for (const [name, aliases] of Object.entries(FIELDS)) for (const a of aliases) ALIAS[a] = name;

  // Optional top-level JSON values shown in the summary line.
  const SUMMARY = [
    ['emission', 'emission %s τ/block'],
    ['root_selling', 'root selling %s τ/block'],
    ['alpha_burn', '%s τ/block burned (as alpha)'],
    ['locked_increase', '%s τ/block increase of locked τ'],
  ];

  function toNumber(v) {
    if (typeof v === 'number') return v;
    if (typeof v !== 'string') return undefined;
    const s = v.trim().toLowerCase();
    if (s === '' || s === 'none' || s === 'null') return undefined;
    if (s === 'nan') return NaN;
    if (s === 'inf' || s === 'infinity') return Infinity;
    if (s === '-inf' || s === '-infinity') return -Infinity;
    const n = Number(s);
    return Number.isNaN(n) ? undefined : n;
  }

  function parseCSV(text) {
    const records = [];
    let row = [], field = '', quoted = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"' && field === '') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.length > 1 || row[0] !== '') records.push(row);
        row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); records.push(row); }
    if (!records.length) return [];
    const header = records.shift();
    return records.map(r => Object.fromEntries(header.map((h, i) => [h.trim(), r[i]])));
  }

  // Merge the JSON (reference: block, time, its values win) and the CSV rows into
  // { block, time, summary, subnets: [{sn, <canonical fields>}] }.
  function buildModel(json, csvRows) {
    const bySn = new Map();
    const add = (sn, record) => {
      if (!record || typeof record !== 'object') return;
      sn = toNumber(String(sn));
      if (!Number.isInteger(sn)) return;
      const s = bySn.get(sn) || { sn };
      for (const [key, value] of Object.entries(record)) {
        const name = ALIAS[key];
        if (!name || name === 'sn') continue;
        const n = toNumber(value);
        if (n !== undefined) s[name] = n;
      }
      bySn.set(sn, s);
    };

    const id = r => (r && typeof r === 'object' ? r.sn ?? r.netuid : undefined);
    for (const r of csvRows || []) add(id(r), r);

    const model = { block: undefined, time: undefined, summary: {}, subnets: [] };
    if (json && typeof json === 'object') {
      model.block = toNumber(json.block);
      model.time = toNumber(json.time);
      for (const [key] of SUMMARY) if (toNumber(json[key]) !== undefined) model.summary[key] = toNumber(json[key]);
      for (const k of ['networkImmunityPeriod', 'taoInRefundDeploymentBlock', 'takeoverAge']) {
        if (toNumber(json[k]) !== undefined) model[k] = toNumber(json[k]);
      }
      // dtaostats.json: {"sn86": {...}, ...}; also accept {"subnets": [...]} or {"subnets": {"86": {...}}}.
      for (const [key, value] of Object.entries(json)) {
        const m = /^sn(\d+)$/.exec(key);
        if (m && value && typeof value === 'object') add(m[1], value);
      }
      const list = json.subnets;
      if (Array.isArray(list)) for (const r of list) add(id(r), r);
      else if (list && typeof list === 'object') for (const [k, r] of Object.entries(list)) add(id(r) ?? k, r);
    }

    for (const s of bySn.values()) derive(s);
    model.subnets = [...bySn.values()].filter(s => Object.keys(s).length > 1);
    return model;
  }

  // Fill in values that follow directly from others (as described in the column
  // titles), so a JSON-only or a reduced backend output still fills the table.
  function derive(s) {
    const has = k => s[k] !== undefined;
    if (!has('alpha_burned') && has('alpha_out') && has('alpha_held')) s.alpha_burned = s.alpha_out - s.alpha_held;
    if (!has('alpha_burned_pct') && has('alpha_burned') && s.alpha_out) s.alpha_burned_pct = 100 * s.alpha_burned / s.alpha_out;
    if (!has('alpha_ratio') && has('alpha_in') && s.alpha_held) s.alpha_ratio = s.alpha_in / s.alpha_held;
    if (!has('liq_price') && has('tao_in') && s.alpha_held) s.liq_price = s.tao_in / s.alpha_held;
    if (!has('low_ratio') && has('low_price') && s.price) s.low_ratio = 100 * s.low_price / s.price;
    if (!has('liq_ratio') && has('liq_price') && s.price) s.liq_ratio = 100 * s.liq_price / s.price;
    if (!has('eq_price') && has('tao_in') && has('alpha_in') && has('alpha_held')) {
      // Price at which selling/buying α makes pool price equal liquidation price:
      // the point where α in the pool equals α held.
      const a = (s.alpha_in + s.alpha_held) / 2;
      if (a) s.eq_price = s.tao_in * s.alpha_in / (a * a);
    }
  }

  // ---------------------------------------------------------------- formatting

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const esc = s => String(s).replace(/[&<>"]/g, c => ESC[c]);
  const nbsp = n => '&nbsp;'.repeat(n);

  // Python's "%{width}.{digits}f"; '-' for missing values.
  function fx(v, digits, width = 0) {
    let s;
    if (v === undefined || v === null) s = '-';
    else if (Number.isNaN(v)) s = 'nan';
    else if (!Number.isFinite(v)) s = v > 0 ? 'inf' : '-inf';
    else s = toFixedHalfEven(v, digits);
    return s.padStart(width);
  }

  // toFixed() rounds exact ties away from zero (-1.25 -> "-1.3"); Python rounds
  // them to even ("-1.2"). Both round everything else on the exact binary value.
  function toFixedHalfEven(v, digits) {
    const exact = Math.abs(v).toFixed(Math.min(100, digits + 40));
    const tie = new RegExp(`^\\d+\\.\\d{${digits}}50*$`).test(exact);
    if (!tie) return v.toFixed(digits);
    const scale = 10 ** digits;
    let m = Math.floor(Math.abs(v) * scale);
    if (m % 2) m += 1;
    return (v < 0 ? '-' : '') + (m / scale).toFixed(digits);
  }
  const int = v => (Number.isFinite(v) ? String(Math.round(v)) : '-');
  const u = (title, text) => `<u title="${esc(title)}">${text}</u>`;
  const mt = v => (v === undefined ? undefined : v * 1e3); // τ/α -> mτ/α
  const k = v => (v === undefined ? undefined : v / 1e3);  // α -> kα

  // Title of the liquidation column: the trade that brings price to eq_price.
  function equilibriumTitle(s) {
    const { tao_in: t, alpha_in: a, eq_price: eq } = s;
    if (!(t > 0 && a > 0 && eq > 0)) return '';
    const kk = t * a;
    const da = Math.sqrt(kk / eq) - a;
    const dt = t - Math.sqrt(kk * eq);
    if (Math.abs(da) < 1000) return 'price is (roughly) equal to liquidation price'; // less than 1 kα to trade
    const verb = da > 0 ? 'selling' : 'buying';
    return `${verb} ${fx(Math.abs(da) / 1e3, 1)} kα for ${fx(Math.abs(dt), 1)} τ would lead to equilibrium between price and liquidation price at ${fx(mt(eq), 2)} mτ/α`;
  }

  // Column heading titles, by sort name (the classic page's tooltips).
  const TITLES = {
    sn: 'subnet number',
    price: 'current price: alpha_sqrt',
    mprice: 'moving average price used for dereg order',
    low_price: 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α',
    low_ratio: 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held',
    eqprice: 'price at equilibrium',
    tao_in: 'τ in the LP',
    alpha_in: 'α in the LP, per 1000',
    alpha_held: 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha',
    alpha_burned: 'the amount of α burned (SubnetAlphaOut minus sum(holdings))',
    bratio: 'the amount of α burned as percentage of α out',
    ratio: 'the ratio between α in and α held',
    tao_locked: 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α',
    dereg_excess: 'dereg excess in τ',
    liq_price: 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved',
    liq_ratio: 'liquidation price : current price',
    root_prop: 'root proportion for this subnet',
    apy: 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!',
    price_drop: 'simulated price drop due to root selling in 1, 7 and 28 days',
    net_yield: 'combined result of 4 week yield and price drop, excludes other sell pressure',
    miner_burn: 'miner burn %',
    est_yield: 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)',
  };

  // Columns. `width` is the width of the cell text in characters, as the classic
  // page prints it; `head` lists the heading's labels with their widths, adding up
  // to the same width (a label with `sort` links to that sort). Cells and labels
  // are drawn in boxes of their width, right-aligned like the numbers, so each
  // heading sits exactly over its column. `need` lists the fields a column shows
  // (columns nobody has data for are left out); `sort.asc` is the direction of the
  // "d" variant (priced.html, ...). Width 0: sort only, shown by its neighbour.
  const h = (text, w, sort, left) => ({ text, w, sort, left });
  const COLUMNS = [
    { id: 'sn', width: 5, head: [h('SN', 3, 'sn'), h('', 2)],
      sort: { value: s => s.sn, asc: true },
      cell: (s, c) => `<a href="#sn${s.sn}">${String(s.sn).padStart(3)}</a>${box(2, marker(s, c), true)}` },
    { id: 'price', need: ['price'], width: 12, head: [h('tr.price', 12, 'price')],
      sort: { value: s => s.price, asc: true },
      cell: (s, c) => {
        const mcap = Number.isFinite(s.price) && s.alpha_in !== undefined && s.alpha_held !== undefined ? `mcap: ${fx(s.price * (s.alpha_in + s.alpha_held) / 1e3, 1)}kτ` : '';
        return `<a href="${esc(c.chartUrl.replace('{sn}', s.sn))}" title="${esc(mcap)}">${fx(mt(s.price), 3)} mτ/α</a>`;
      } },
    { id: 'mprice', need: ['moving_price'], width: 17, head: [h('m.price', 11, 'mprice'), h('dereg', 6)],
      sort: { value: s => s.moving_price, asc: true },
      cell: (s, c) => ` ${fx(mt(s.moving_price), 3, 6)} mτ/α${s.sn === c.deregCandidate ? ' now' : '    '}` },
    { id: 'low_price', need: ['low_price', 'low_ratio'], width: 12, head: [h('low price', 12, 'low_price')],
      sort: { value: s => s.low_price, asc: true },
      cell: s => `${fx(mt(s.low_price), 1, 7)} mτ/α` },
    { id: 'low_ratio', need: ['low_price', 'low_ratio'], width: 6, head: [h('low%', 6, 'low_ratio')],
      sort: { value: s => s.low_ratio, asc: true },
      cell: s => `=${fx(s.low_ratio, 1, 4)}%` },
    { id: 'eqprice', need: ['eq_price'], width: 9, head: [h('eqpr', 9, 'eqprice')],
      sort: { value: s => s.eq_price, asc: true },
      cell: s => fx(mt(s.eq_price), 4, 9) },
    { id: 'tao_in', need: ['tao_in'], width: 9, head: [h('τ in', 9, 'tao_in')],
      sort: { value: s => s.tao_in, asc: true },
      cell: s => fx(s.tao_in, 1, 9) },
    { id: 'alpha_in', need: ['alpha_in'], width: 8, head: [h('kαin', 8, 'alpha_in')],
      sort: { value: s => s.alpha_in, asc: true },
      cell: s => fx(k(s.alpha_in), 1, 8) },
    { id: 'alpha_held', need: ['alpha_held'], width: 14, head: [h('kαheld', 8, 'alpha_held'), h('/prot', 6, null, true)],
      sort: { value: s => s.alpha_held, asc: true },
      // The classic page prints protocol α unpadded ("/17.2", "/618.6"): a box keeps it 6 wide.
      cell: s => fx(k(s.alpha_held), 1, 8) + box(6, s.alpha_protocol > 0 ? '/' + fx(k(s.alpha_protocol), 1, 4) : ' '.repeat(5), true) },
    { id: 'alpha_burned', need: ['alpha_burned', 'alpha_burned_pct'], width: 13, head: [h('kαbrnd', 7, 'alpha_burned'), h('burn%', 6, 'bratio')],
      sort: { value: s => s.alpha_burned, asc: true },
      cell: s => ' ' + u(`${int(s.alpha_out)} α out - ${int(s.alpha_held)} α held = ${int(s.alpha_burned)} α burned`,
        fx(k(s.alpha_burned), 1, 6) + '=' + fx(s.alpha_burned_pct, 1, 4) + '%') },
    { id: 'bratio', width: 0, head: [],
      sort: { value: s => s.alpha_burned_pct, asc: true } },
    { id: 'ratio', need: ['alpha_ratio'], width: 10, head: [h('αin:αheld', 10, 'ratio')],
      sort: { value: s => s.alpha_ratio, asc: false },
      cell: s => ' ' + (!(s.alpha_ratio > 0) ? fx(s.alpha_ratio, 2, 9) : s.alpha_ratio >= 1 ? `${fx(s.alpha_ratio, 2, 4)}:1.00` : `1.00:${fx(1 / s.alpha_ratio, 2, 4)}`) },
    { id: 'tao_locked', need: ['tao_locked'], width: 10, head: [h('τlocked', 10, 'tao_locked')],
      sort: { value: s => s.tao_locked, asc: true },
      cell: s => fx(s.tao_locked, 1, 10) },
    { id: 'dereg_excess', need: ['tao_dereg_excess'], width: 7, head: [h('τde', 7, 'dereg_excess')],
      sort: { value: s => s.tao_dereg_excess, asc: true },
      cell: s => fx(s.tao_dereg_excess, 1, 7) },
    { id: 'liq_price', need: ['liq_price', 'liq_ratio'], width: 19, head: [h('liq price', 12, 'liq_price'), h('ratio', 7, 'liq_ratio')],
      sort: { value: s => s.liq_price, asc: true },
      cell: s => ' ' + u(equilibriumTitle(s), `${fx(mt(s.liq_price), 2, 6)} mτ/α=${fx(s.liq_ratio, 1, 5)}%`) },
    { id: 'liq_ratio', width: 0, head: [],
      sort: { value: s => s.liq_ratio, asc: true } },
    { id: 'root_prop', need: ['root_prop'], width: 6, head: [h('prop', 6, 'root_prop')],
      sort: { value: s => s.root_prop, asc: true },
      cell: s => ' ' + fx(s.root_prop, 3, 5) },
    { id: 'apy', need: ['yield_day', 'yield_week', 'yield_4week', 'yield_year'], width: 23,
      head: [h('DPY', 5, 'apy'), h('WPY', 5, 'apy'), h('FPY', 6, 'apy'), h('APY', 7, 'apy')],
      sort: { value: s => s.yield_year, asc: true },
      cell: s => ' ' + u('DPY; daily percentage yield of α', fx(s.yield_day, 1, 3) + '%') +
        u('WPY; weekly percentage yield of α', fx(s.yield_week, 1, 4) + '%') +
        u('FPY; 4-weekly percentage yield of α', fx(s.yield_4week, 1, 5) + '%') +
        u('APY; annual percentage yield of α', fx(s.yield_year, 1, 6) + '%') },
    { id: 'price_drop', need: ['price_drop_day', 'price_drop_week', 'price_drop_4week'], width: 18, head: [h('d/w/4w pricedrop', 18, 'price_drop')],
      sort: { value: s => s.price_drop_week, asc: true },
      cell: s => `${fx(s.price_drop_day, 1, 5)}%${fx(s.price_drop_week, 1, 5)}%${fx(s.price_drop_4week, 1, 5)}%` },
    { id: 'net_yield', need: ['net_yield_4week'], width: 7, head: [h('4w yld', 7, 'net_yield')],
      sort: { value: s => s.net_yield_4week, asc: true },
      cell: s => ` ${fx(s.net_yield_4week, 1, 5)}%` },
    { id: 'miner_burn', need: ['miner_burn'], width: 7, head: [h('burn%', 7, 'miner_burn')],
      sort: { value: s => s.miner_burn, asc: true },
      cell: s => ` ${fx(s.miner_burn, 1, 5)}%` },
    { id: 'est_yield', need: ['est_yield_4week'], width: 7, head: [h('4w est', 7, 'est_yield')],
      sort: { value: s => s.est_yield_4week, asc: true },
      cell: s => ` ${fx(s.est_yield_4week, 1, 5)}%` },
  ];

  // A box of `w` characters (class names: see boxStyles), right-aligned unless `left`.
  const box = (w, html, left) => `<span class="b w${w}${left ? ' l' : ''}">${html}</span>`;
  // CSS for the box widths the columns use.
  function boxStyles() {
    const widths = new Set(COLUMNS.flatMap(c => [c.width, ...c.head.map(l => l.w)]).concat(2, 6));
    return [...widths].filter(Boolean).sort((a, b) => a - b).map(w => `.w${w}{min-width:${w}ch}`).join('\n');
  }

  const DEFAULT_SORT = { id: 'est_yield', variant: 'u' };

  // Marker after the subnet number:
  //  💀  α holders lose out on deregistration: registered after
  //      TaoInRefundDeploymentBlock, so the pool's α_in counts in the dereg payout.
  //  +   younger than a year, so ownership cannot be taken over yet
  //      (ONE_YEAR in the subtensor lock module).
  function marker(s, c) {
    if (s.registered_at === undefined) return nbsp(2);
    if (s.registered_at > c.taoInRefundDeploymentBlock) {
      const left = s.registered_at + c.networkImmunityPeriod - c.block;
      const immunity = c.block === undefined ? 'immunity unknown'
        : left > 0 ? `${fx(left / c.blocksPerDay, 1)} days of immunity left` : 'not immune';
      return `<u class="skull" title="${esc(`UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${immunity})`)}">💀</u>`;
    }
    const age = c.block - s.registered_at;
    if (age < c.takeoverAge) return u(`${fx(age / c.blocksPerDay, 1)} days old, not ready for takeover`, '+') + nbsp(1);
    return nbsp(2);
  }

  // Next subnet to be pruned: lowest moving price among non-immune subnets,
  // earliest registration on a tie (SubtensorModule::get_network_to_prune).
  function deregCandidate(subnets, c) {
    let best;
    for (const s of subnets) {
      if (s.moving_price === undefined || s.registered_at === undefined || c.block === undefined) return undefined;
      if (c.block < s.registered_at + c.networkImmunityPeriod) continue;
      if (!best || s.moving_price < best.moving_price ||
          (s.moving_price === best.moving_price && s.registered_at < best.registered_at)) best = s;
    }
    return best && best.sn;
  }

  // "priced" -> price ascending, "est_yieldu" -> 4w est descending, ...
  function parseSort(name) {
    const m = /^([a-z_]+?)([du])?$/.exec(name || '');
    const col = m && COLUMNS.find(c => c.id === m[1] && c.sort);
    return col ? { id: col.id, variant: m[2] || 'd' } : DEFAULT_SORT;
  }

  function sortSubnets(subnets, sort) {
    const col = COLUMNS.find(c => c.id === sort.id);
    const sign = (col.sort.asc ? 1 : -1) * (sort.variant === 'u' ? -1 : 1);
    const missing = v => v === undefined || Number.isNaN(v);
    return subnets.slice().sort((a, b) => {
      const x = col.sort.value(a), y = col.sort.value(b);
      if (missing(x) || missing(y)) return missing(x) - missing(y) || a.sn - b.sn;
      return sign * (x - y) || a.sn - b.sn;
    });
  }

  // Filter: subnet numbers separated by spaces or commas; empty shows all.
  function parseFilter(text) {
    const sns = String(text || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(Number.isInteger);
    return sns.length ? new Set(sns) : null;
  }

  // Render the table (header, rows, summary) as HTML.
  function render(model, cfg, opts = {}) {
    const sort = opts.sort || DEFAULT_SORT;
    const ctx = {
      ...cfg,
      block: model.block,
      networkImmunityPeriod: model.networkImmunityPeriod ?? cfg.networkImmunityPeriod,
      taoInRefundDeploymentBlock: model.taoInRefundDeploymentBlock ?? cfg.taoInRefundDeploymentBlock,
      takeoverAge: model.takeoverAge ?? cfg.takeoverAge,
    };
    ctx.deregCandidate = deregCandidate(model.subnets, ctx);
    const columns = COLUMNS.filter(c => !c.need || c.need.some(f => model.subnets.some(s => s[f] !== undefined)));

    // A heading label padded with spaces to its width (so the heading also reads
    // right as plain text), linked to its sort.
    const label = l => {
      const pad = ' '.repeat(Math.max(0, l.w - l.text.length));
      return l.left ? link(l) + pad : pad + link(l);
    };
    const link = l => {
      if (!l.sort) return esc(l.text);
      const active = l.sort === sort.id;
      const next = active && sort.variant === 'd' ? 'u' : 'd';
      return `<a href="?${l.sort}${next}" data-sort="${l.sort}${next}"${active ? ' class="sorted"' : ''} title="${esc(TITLES[l.sort])}">${esc(l.text)}</a>`;
    };
    const visible = columns.filter(c => c.width);
    const header = visible.map(c => box(c.width, c.head.map(l => box(l.w, label(l), l.left)).join(''))).join('');

    const filter = opts.filter || null;
    const rows = sortSubnets(model.subnets, sort)
      .filter(s => !filter || filter.has(s.sn))
      .map(s => `<i id="sn${s.sn}">${visible.map(c => box(c.width, c.cell(s, ctx))).join('')}</i>`);
    if (!rows.length) rows.push(`<span class="problem">no subnet ${esc([...(filter || [])].join(' '))}</span>`);

    // The heading row is a block of its own so it can stick to the top.
    return `<div class="thead">${header}</div>${rows.join('\n')}\n${summaryLine(model)}`;
  }

  function summaryLine(model) {
    // Sum of a field over the subnets that have it; undefined when none has it.
    const sum = key => model.subnets.reduce((t, s) => (Number.isFinite(s[key]) ? (t ?? 0) + s[key] : t), undefined);
    const total = sum('tao_in'), locked = sum('tao_locked');
    const pct = total && locked !== undefined ? 100 * locked / total : undefined;
    const parts = [`τ in pools: ${fx(total, 1)} total, ${fx(locked, 1)} locked (${fx(pct, 1)}%)`];
    for (const [key, text] of SUMMARY) if (model.summary[key] !== undefined) parts.push(text.replace('%s', fx(model.summary[key], 3)));
    return `<b>block #${model.block ?? '?'}: ${parts.join(', ')}</b>`;
  }

  // `date --utc` style: "Fri Dec  4 01:32:41 AM UTC 2026".
  function formatDate(seconds) {
    const d = new Date(seconds * 1000);
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
    const two = n => String(n).padStart(2, '0');
    const h = d.getUTCHours();
    return `${day} ${mon} ${String(d.getUTCDate()).padStart(2)} ${two(h % 12 || 12)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'} UTC ${d.getUTCFullYear()}`;
  }

  const api = { parseCSV, buildModel, render, parseSort, parseFilter, sortSubnets, formatDate, fx, boxStyles, COLUMNS, FIELDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  // ---------------------------------------------------------------- browser

  const cfg = root.DTAOSTATS_CONFIG || {};
  const $ = id => document.getElementById(id);
  const state = { model: null, json: null, error: null, selected: null };

  // Sort from ?priced, or from a classic page path such as /priced.html.
  function currentSort() {
    const q = location.search.slice(1);
    if (q) return parseSort(q.split('&')[0]);
    const page = /([a-z_]+)\.html$/.exec(location.pathname);
    return parseSort(page && page[1] !== 'index' ? page[1] : '');
  }

  // 'no-cache' revalidates with the server, so an unchanged file costs a 304.
  async function fetchText(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url}: ${r.status} ${r.statusText}`);
    return { text: await r.text(), modified: r.headers.get('Last-Modified') };
  }

  // Fetch the JSON; fetch the CSV only when the JSON changed or the last load
  // had a problem. Returns null when nothing changed.
  async function load() {
    const errors = [];
    let json = null, jsonText = null, modified = null;
    if (cfg.json) {
      try {
        const r = await fetchText(cfg.json);
        if (state.model && !state.error && r.text === state.json) return null;
        jsonText = r.text;
        json = JSON.parse(r.text);
        modified = r.modified;
      } catch (e) { errors.push(e.message); }
    }
    let rows = null;
    if (cfg.csv) {
      try {
        const r = await fetchText(cfg.csv);
        rows = parseCSV(r.text);
        modified = modified || r.modified;
      } catch (e) { errors.push(e.message); }
    }
    const model = buildModel(json, rows);
    if (model.time === undefined && modified) model.time = Date.parse(modified) / 1000;
    if (!model.subnets.length) throw new Error(errors.join('; ') || 'no subnet data found');
    return { model, jsonText, warning: errors.join('; ') };
  }

  // Live regions: only touch them when the text changes, so it is announced once.
  function setText(id, text) {
    if ($(id).textContent !== text) $(id).textContent = text;
  }

  function showStatus() {
    const m = state.model;
    if (m) {
      $('date').textContent = m.time !== undefined ? formatDate(m.time) : '?';
      const age = m.time !== undefined ? Date.now() / 1000 - m.time : 0;
      setText('stale', cfg.stale && age > cfg.stale ? `  # data is ${Math.round(age / 60)} minutes old` : '');
    }
    setText('error', state.error ? `bash: ${state.error}` : '');
  }

  // Selector for the focused table link, to focus its replacement after a redraw.
  function focused() {
    const el = document.activeElement;
    if (!el || el.tagName !== 'A' || !$('out').contains(el)) return null;
    if (el.dataset.sort) {
      const id = el.dataset.sort.slice(0, -1);
      return `a[data-sort="${id}d"], a[data-sort="${id}u"]`;
    }
    return `a[href="${CSS.escape(el.getAttribute('href'))}"]`;
  }

  function show() {
    if (state.model) {
      const focus = focused();
      $('out').innerHTML = render(state.model, cfg, { sort: currentSort(), filter: parseFilter($('grep').value) });
      if (state.selected) document.getElementById(state.selected)?.classList.add('selected');
      if (focus) $('out').querySelector(focus)?.focus();
    }
    showStatus();
  }

  // One refresh at a time, so a slow response cannot overwrite a newer one.
  let refreshing = false;
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      const result = await load();
      if (result) {
        state.model = result.model;
        state.json = result.jsonText;
        state.error = result.warning || null;
        show();
      }
    } catch (e) {
      state.error = e.message;
      if (!state.model) $('out').textContent = ''; // not loading any more; the error line says why
      showStatus();
    } finally {
      refreshing = false;
    }
  }

  // Header links re-sort in place; the URL keeps the classic page name (?priced).
  $('out').addEventListener('click', e => {
    const a = e.target.closest('a[data-sort]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    history.pushState(null, '', `?${a.dataset.sort}${location.hash}`);
    show();
  });
  window.addEventListener('popstate', show);
  $('grep').addEventListener('input', show);
  document.addEventListener('keydown', e => {
    const grep = $('grep');
    const editing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    if (e.key === '/' && !editing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); grep.focus(); }
    else if (e.key === 'Escape' && document.activeElement === grep) { grep.value = ''; show(); }
    else if (!editing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'j' || e.key === 'k')) {
      const rows = [...$('out').querySelectorAll('i[id]')];
      if (!rows.length) return;
      const current = rows.findIndex(row => row.id === state.selected);
      const index = current < 0 ? (e.key === 'j' ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, current + (e.key === 'j' ? 1 : -1)));
      rows.forEach(row => row.classList.remove('selected'));
      rows[index].classList.add('selected');
      state.selected = rows[index].id;
      rows[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      e.preventDefault();
    }
  });

  const style = document.createElement('style');
  style.textContent = boxStyles();
  document.head.append(style);
  $('out').textContent = `loading ${cfg.json || cfg.csv} ...`;
  refresh().then(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  });
  if (cfg.refresh > 0) setInterval(() => { if (!document.hidden) refresh(); }, cfg.refresh * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  setInterval(showStatus, 60000); // keep the staleness note current
})(typeof window !== 'undefined' ? window : globalThis);
