// Test helpers: load a captured dtaostats.io snapshot and read off the live
// page the few values dtaostats.json/.csv do not carry (moving price, dereg
// column, emission, increase of locked τ, the time of `date --utc`), so a
// render of the files plus these can be compared with the page byte for byte.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fromJson, fromCsv, merge } from '../../www/js/data.js';

export const FIXTURES = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'fixtures');

export function captures() {
  return fs.readdirSync(FIXTURES).filter((d) => fs.existsSync(path.join(FIXTURES, d, 'dtaostats.json'))).sort();
}

/** A capture is a directory name under test/fixtures, or an absolute path. */
const dir = (capture) => (path.isAbsolute(capture) ? capture : path.join(FIXTURES, capture));

/** Read a fixture file; pages may be stored gzipped as <name>.gz. */
export function read(capture, file) {
  const p = path.join(dir(capture), file);
  if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  return zlib.gunzipSync(fs.readFileSync(p + '.gz')).toString('utf8');
}

export function exists(capture, file) {
  const p = path.join(dir(capture), file);
  return fs.existsSync(p) || fs.existsSync(p + '.gz');
}

/** The captured pages of a capture: index.html, priced.html, ... */
export function pages(capture) {
  return fs.readdirSync(dir(capture))
    .filter((f) => /\.html(\.gz)?$/.test(f))
    .map((f) => f.replace(/\.gz$/, ''))
    .sort();
}

/** The body of a captured page, between <body> and </body>. */
export function liveBody(html) {
  return html.split('<body>\n')[1].split('</body>')[0];
}

const text = (h) => h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

/** {moving: Map sn->τ/α, dereg: Map sn->text, emission, lockedIncrease, time} */
export function scrape(html) {
  const moving = new Map();
  const dereg = new Map();
  for (const m of html.matchAll(/<i id="sn(\d+)" class="[^"]*">(.*?)<\/i>/g)) {
    const line = text(m[2]);
    const mm = /mτ\/α +(-?[\d.]+) mτ\/α (\S*) /.exec(line);
    moving.set(Number(m[1]), Number(mm[1]) / 1000);
    if (mm[2].trim()) dereg.set(Number(m[1]), mm[2].trim());
  }
  const foot = /emission ([\d.]+) τ\/block.* ([\d.]+) τ\/block increase of locked/.exec(html);
  const date = /<b>(\w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d [AP]M) UTC (\d{4})<\/b>/.exec(html);
  let time;
  if (date) {
    const [, dm, year] = date;
    const [, , mon, day, hms, ampm] = /^(\w{3}) (\w{3}) +(\d+) (\d\d:\d\d:\d\d) ([AP]M)$/.exec(dm);
    let [h, mi, se] = hms.split(':').map(Number);
    h = (h % 12) + (ampm === 'PM' ? 12 : 0);
    const mo = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(mon) / 3;
    time = Date.UTC(Number(year), mo, Number(day), h, mi, se) / 1000;
  }
  return { moving, dereg, emission: Number(foot[1]), lockedIncrease: Number(foot[2]), time };
}

/** The files of a capture, merged: {json, csv, snap} */
export function load(capture) {
  const json = fromJson(read(capture, 'dtaostats.json'));
  const csv = fromCsv(read(capture, 'dtaostats.csv'));
  return { json, csv, snap: merge(json, csv) };
}

/**
 * The capture's snapshot plus what the live page shows beyond the files, as
 * a backend that writes moving_price, dereg and the summary rates would give.
 */
export function loadComplete(capture, page = 'index.html') {
  const { snap } = load(capture);
  const live = scrape(read(capture, page));
  for (const r of snap.subnets) {
    if (live.moving.has(r.sn)) r.moving_price = live.moving.get(r.sn);
    if (live.dereg.has(r.sn)) r.dereg = live.dereg.get(r.sn);
  }
  snap.summary = { ...snap.summary, emission: live.emission, locked_increase: live.lockedIncrease };
  snap.time = live.time;
  return snap;
}
