// Shared fixture access for the tests.
import { readFileSync } from 'node:fs';
import { merge, parseCsv } from '../www/js/data.js';
import { strip } from '../www/js/render.js';

const FIXTURES = new URL('./fixtures/', import.meta.url);
export const read = (name) => readFileSync(new URL(name, FIXTURES), 'utf8');

/** The lines between <body> and </body> of a saved live page. */
export function liveLines(name) {
  const html = read(name);
  return html.slice(html.indexOf('<body>\n') + 7, html.indexOf('</body>')).split('\n').filter((l) => l !== '');
}

export const liveRows = (name) => liveLines(name).filter((l) => l.startsWith('<i id="sn'));

/** Fixture data as the page would load it (both files), block 9,645,574. */
export function fixtureData({ json = true, csv = true } = {}) {
  return merge(json ? JSON.parse(read('dtaostats.json')) : null, csv ? parseCsv(read('dtaostats.csv')) : null);
}

/**
 * The values the live page shows but the data files do not carry: the moving price per subnet
 * and four footer figures. Read back from the saved page so the golden test can compare whole lines.
 */
export function liveOnlyValues(name) {
  const lines = liveLines(name);
  const moving = new Map();
  for (const l of lines) {
    const m = /^<i id="sn(\d+)".*?mτ\/α<\/a>\s+([\d.]+) mτ\/α/.exec(l);
    if (m) moving.set(Number(m[1]), Number(m[2]) / 1000);
  }
  const f = /emission ([\d.]+) τ\/block, root selling ([\d.]+) τ\/block, ([\d.]+) τ\/block burned \(as alpha\), ([\d.]+) τ\/block/
    .exec(lines.find((l) => l.startsWith('<b>block #')));
  return { moving, footer: { emission: +f[1], root_sell: +f[2], burn_as_alpha: +f[3], locked_increase: +f[4] } };
}

/** The numbers of one row, by sort key, read back from its text. */
export function values(html) {
  const text = strip(html).replace(/💀|\+|now/g, ' ');
  const hasProt = /\d\/ *\d/.test(text);
  const n = text.match(/-?\d+(?:\.\d+)?/g).map(Number);
  let i = 0;
  const v = {};
  for (const k of ['sn', 'price', 'mprice', 'low_price', 'low_ratio', 'eqprice', 'tao_in', 'alpha_in', 'alpha_held']) v[k] = n[i++];
  if (hasProt) i++;
  v.alpha_burned = n[i++]; v.bratio = n[i++];
  v.ratio = n[i++] / n[i++];
  for (const k of ['tao_locked', 'dereg_excess', 'liq_price', 'liq_ratio', 'root_prop']) v[k] = n[i++];
  i += 3; v.apy = n[i++];                                  // DPY, WPY, FPY, then APY
  v.drop_1d = n[i++]; v.price_drop = n[i++]; i++;          // 1 d, 7 d (the sort key), 28 d
  for (const k of ['net_yield', 'miner_burn', 'est_yield']) v[k] = n[i++];
  return v;
}

