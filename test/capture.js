// Captured dtaostats.io snapshots (test/fixtures/b<block>/): the data files
// and the pages the site served at the same block, some gzipped.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { merge } from '../www/dtaostats.js';

const ROOT = new URL('fixtures/', import.meta.url).pathname;

export const captures = () => fs.readdirSync(ROOT).sort();

export function read(cap, file) {
  const p = path.join(ROOT, cap, file);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : zlib.gunzipSync(fs.readFileSync(p + '.gz')).toString();
}

export const pages = (cap) =>
  fs.readdirSync(path.join(ROOT, cap)).filter((f) => /\.html(\.gz)?$/.test(f)).map((f) => f.replace(/\.gz$/, '')).sort();

export const body = (html) => html.split('<body>\n')[1].split('</body>')[0];

export const files = (cap) => merge(JSON.parse(read(cap, 'dtaostats.json')), read(cap, 'dtaostats.csv'));

/**
 * The files plus what only the live page shows (moving price, dereg column,
 * emission, increase of locked τ, the date), read off a captured page.
 */
export function complete(cap, page) {
  const html = read(cap, page);
  const snap = files(cap);
  const bySn = new Map(snap.subnets.map((r) => [r.sn, r]));
  for (const [, sn, row] of html.matchAll(/<i id="sn(\d+)"[^>]*>(.*?)<\/i>/g)) {
    const text = row.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
    const [, mp, dereg] = /mτ\/α +([\d.]+) mτ\/α (\S*) /.exec(text);
    bySn.get(+sn).moving_price = mp / 1000;
    if (dereg.trim()) bySn.get(+sn).dereg = dereg.trim();
  }
  const [, emission, increase] = /emission ([\d.]+) .* ([\d.]+) τ\/block increase/.exec(html);
  snap.extra = { ...snap.extra, emission: +emission, locked_increase: +increase };
  const [, d] = /<b>(\w+ \w+ +\d+ [\d:]+ [AP]M UTC \d+)<\/b>/.exec(html);
  const [, mon, day, hh, mm, ss, ampm, year] = /\w+ (\w+) +(\d+) (\d+):(\d+):(\d+) ([AP])M UTC (\d+)/.exec(d);
  snap.time = Date.UTC(+year, 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(mon) / 3, +day, (hh % 12) + (ampm === 'P' ? 12 : 0), +mm, +ss) / 1000;
  return snap;
}
