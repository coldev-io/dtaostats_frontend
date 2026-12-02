// Loading and normalising dtaostats.json / dtaostats.csv.
//
// Everything except loadSources() is pure, so the parsing rules are unit-tested.
// The output of normalisation is always the same shape, whatever the input:
//   { meta: { block, time, ...other top-level scalars }, rows: [{ sn, ...fields }] }

const SN_KEY = /^sn(\d+)$/;

/** Convert CSV cell text into a JS value: number, boolean, null or string. */
export function coerce(text) {
  const t = text.trim();
  if (t === '') return null;
  if (t === 'True' || t === 'true') return true;
  if (t === 'False' || t === 'false') return false;
  if (/^(nan|NaN|inf|-inf|Infinity|-Infinity|None|null)$/.test(t)) return null;
  const n = Number(t);
  return Number.isNaN(n) ? t : n;
}

/** Minimal RFC 4180 parser (quoted fields, escaped quotes, CRLF). Returns rows of strings. */
export function parseCsvText(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const toSn = (v) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/^sn/, ''));
  return Number.isInteger(n) && n >= 0 ? n : null;
};

/** dtaostats.csv -> normalised dataset. The CSV has no block/time; those stay unset. */
export function parseCsv(text) {
  const [header, ...body] = parseCsvText(text);
  if (!header) throw new Error('empty CSV');
  const keys = header.map((h) => h.trim());
  const snCol = keys.findIndex((k) => k === 'sn' || k === 'netuid');
  if (snCol < 0) throw new Error('CSV has no "sn" column');
  const rows = [];
  for (const cells of body) {
    const sn = toSn(cells[snCol]);
    if (sn === null) continue;
    const row = { sn };
    keys.forEach((k, i) => { if (i !== snCol && k) row[k] = coerce(cells[i] ?? ''); });
    rows.push(row);
  }
  return { meta: {}, rows };
}

/**
 * dtaostats.json -> normalised dataset. Accepts the current layout
 * ({time, block, sn1: {...}, sn2: {...}}) and, to be robust against a
 * backend refactor, also {subnets: [...]} or {subnets: {sn1: ...}} or a bare array.
 */
export function parseJson(obj) {
  const meta = {};
  const rows = [];
  const addRow = (sn, rec) => {
    if (sn === null || !rec || typeof rec !== 'object') return;
    const row = { ...rec, sn };
    delete row.netuid;
    rows.push(row);
  };
  const addContainer = (c) => {
    if (Array.isArray(c)) c.forEach((r) => addRow(toSn(r?.sn ?? r?.netuid), r));
    else for (const [k, v] of Object.entries(c)) addRow(toSn(k), v);
  };
  if (Array.isArray(obj)) addContainer(obj);
  else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (SN_KEY.test(k) && v && typeof v === 'object') addRow(Number(k.slice(2)), v);
      else if (k === 'subnets' && v && typeof v === 'object') addContainer(v);
      else if (v === null || typeof v !== 'object') meta[k] = v;
    }
  } else throw new Error('JSON root is not an object');
  return { meta, rows };
}

/** Pick a parser from the URL / content type. */
export function parseBody(url, contentType, text) {
  const isCsv = /\.csv(\?|$)/i.test(url) || /text\/csv/i.test(contentType || '');
  return isCsv ? parseCsv(text) : parseJson(JSON.parse(text));
}

/**
 * Do two datasets describe the same snapshot? Compared on fields present in both
 * (the JSON and the CSV are written by one backend run, but may be fetched a few
 * seconds apart around an update). Returns the share of matching subnets.
 */
export function snapshotAgreement(a, b, fields = ['tao_in', 'alpha_in', 'price']) {
  const bySn = new Map(b.rows.map((r) => [r.sn, r]));
  let compared = 0;
  let matching = 0;
  for (const ra of a.rows) {
    const rb = bySn.get(ra.sn);
    if (!rb) continue;
    const f = fields.filter((k) => typeof ra[k] === 'number' && typeof rb[k] === 'number');
    if (!f.length) continue;
    compared++;
    if (f.every((k) => Math.abs(ra[k] - rb[k]) <= 1e-9 * Math.max(1, Math.abs(ra[k])))) matching++;
  }
  return compared ? matching / compared : 1;
}

/**
 * Merge datasets; earlier ones take precedence field by field. A later dataset
 * that does not belong to the same snapshot as the first is skipped (and
 * reported), because mixing numbers of two blocks would show inconsistent rows.
 */
export function mergeDatasets(datasets, { minAgreement = 0.9 } = {}) {
  const [base, ...rest] = datasets;
  const notes = [];
  const meta = { ...base.dataset.meta };
  const bySn = new Map(base.dataset.rows.map((r) => [r.sn, { ...r }]));
  for (const { url, dataset } of rest) {
    const agreement = snapshotAgreement(base.dataset, dataset);
    if (agreement < minAgreement) {
      const msg = `${url} is from a different snapshot than ${base.url} (${Math.round(agreement * 100)}% of subnets agree);`
        + ' its extra fields are not shown until both are in sync';
      notes.push({ level: 'warn', key: `mismatch:${url}`, msg });
      continue;
    }
    for (const [k, v] of Object.entries(dataset.meta)) if (!(k in meta)) meta[k] = v;
    for (const r of dataset.rows) {
      const cur = bySn.get(r.sn);
      if (cur) { for (const [k, v] of Object.entries(r)) if (cur[k] === undefined || cur[k] === null) cur[k] = v; }
      else bySn.set(r.sn, { ...r });
    }
  }
  return { meta, rows: [...bySn.values()], notes };
}

/**
 * Fetch all configured sources in parallel. Uses `cache: 'no-cache'` so the
 * browser revalidates with ETag / Last-Modified: an unchanged file costs a 304.
 * Returns the successful datasets plus per-source errors.
 */
export async function loadSources(urls, { fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const results = await Promise.all(urls.map(async (url) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { cache: 'no-cache', signal: ctl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const dataset = parseBody(url, res.headers.get('content-type'), text);
      if (!dataset.rows.length) throw new Error('no subnets in file');
      const lmHeader = res.headers.get('last-modified') || '';
      const lm = Date.parse(lmHeader);
      return { url, dataset, lastModified: Number.isNaN(lm) ? null : lm / 1000, version: res.headers.get('etag') || lmHeader };
    } catch (e) {
      return { url, error: e.name === 'AbortError' ? `timeout after ${timeoutMs / 1000}s` : e.message };
    } finally {
      clearTimeout(timer);
    }
  }));
  return { ok: results.filter((r) => r.dataset), failed: results.filter((r) => r.error) };
}

/**
 * Load every source and merge what loaded into one snapshot (sources[0]
 * wins on conflicts). Returns { snapshot, failed, notes }; snapshot is null
 * when nothing loaded. snapshot.signature names what was merged in which
 * version, so a source that recovers within the same block still counts
 * as new data.
 */
export async function loadSnapshot(sources, opts) {
  const { ok, failed } = await loadSources(sources, opts);
  if (!ok.length) return { snapshot: null, failed, notes: [] };
  ok.sort((a, b) => sources.indexOf(a.url) - sources.indexOf(b.url));
  const { notes, ...merged } = mergeDatasets(ok);
  const lastModified = Math.max(0, ...ok.map((o) => o.lastModified || 0)) || null;
  const time = typeof merged.meta.time === 'number' ? merged.meta.time : lastModified;
  const signature = [merged.meta.block, time, ...ok.map((o) => `${o.url}@${o.version}`), ...notes.map((n) => n.key)].join('|');
  return { snapshot: { ...merged, time, signature, loaded: ok.map((o) => o.url) }, failed, notes };
}
