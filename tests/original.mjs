// The dtaostats.io page captured at block 9642976 (tests/fixtures/original.html),
// together with the dtaostats.json and dtaostats.csv it was generated with.

import { readFileSync } from 'node:fs';

import { combine, derive, parseCSV } from '../public/js/data.js';

export const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const page = fixture('original.html');

/** Visible text of a piece of the page. */
export const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

/** Tooltips of a piece of the page, in order. */
export const titles = (html) => [...html.matchAll(/title="([^"]*)"/g)].map((m) => m[1]);

/** Rows of the original page in page order: {sn, html}. */
export const ORIGINAL_ROWS = [...page.matchAll(/<i id="sn(\d+)" class="">(.*?)<\/i>/gs)]
  .map((m) => ({ sn: Number(m[1]), html: m[2] }));

/** The header line of the original page. */
export const ORIGINAL_HEAD = /^ <a href="snd\.html".*$/m.exec(page)[0];

/** The fixture data as the page loads it: {meta, rows}, rows keyed by subnet in `bySn`. */
export function load({ json = true, csv = true } = {}) {
  const { meta, rows } = combine(
    json ? JSON.parse(fixture('dtaostats.json')) : null,
    csv ? parseCSV(fixture('dtaostats.csv')) : null,
  );
  rows.forEach((r) => derive(r, { block: meta.block, immunityPeriod: 432000 }));
  return { meta, rows, bySn: new Map(rows.map((r) => [r.sn, r])) };
}
