// Live check (not part of the offline tests): fetch the current page and data files from
// dtaostats.io, render the data, and diff with the page. Three requests per run.
//   node test/live.mjs [https://dtaostats.io]
import { merge, parseCsv } from '../www/js/data.js';
import { DEFAULT_VIEW, screen } from '../www/js/render.js';

const base = process.argv[2] ?? 'https://dtaostats.io';
const get = async (path) => {
  const res = await fetch(`${base}/${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.text();
};
const [page, json, csv] = await Promise.all([get(''), get('dtaostats.json'), get('dtaostats.csv')]);
const data = merge(JSON.parse(json), parseCsv(csv));
const live = page.slice(page.indexOf('<body>\n') + 7, page.indexOf('</body>')).split('\n').filter(Boolean);
const pageBlock = Number(/block #(\d+)/.exec(page)?.[1]);
if (pageBlock !== data.meta.block) {
  console.log(`page is at block ${pageBlock}, data at ${data.meta.block}: rerun in a minute`);
  process.exit(2);
}

// The page carries the moving price, the dereg forecast and four footer figures that the files
// do not: feed them back.
for (const l of live) {
  const m = /^<i id="sn(\d+)".*?mτ\/α<\/a>\s+([\d.]+) mτ\/α +(?:(\d+)H)?/.exec(l);
  const r = m && data.rows.find((x) => x.sn === Number(m[1]));
  if (r) Object.assign(r, { moving_price: Number(m[2]) / 1000, dereg_eta_hours: m[3] ? Number(m[3]) : null });
}
const f = /emission ([\d.]+) τ\/block, root selling ([\d.]+) τ\/block, ([\d.]+) τ\/block burned \(as alpha\), ([\d.]+)/.exec(page);
if (f) Object.assign(data.meta, { emission: +f[1], root_sell: +f[2], burn_as_alpha: +f[3], locked_increase: +f[4] });

const ours = screen(data, DEFAULT_VIEW).split('\n').filter(Boolean);

// The CSV keeps 4 decimals. When a field is stored as an exact tie (9.4500 for 9.45004), the page,
// which rounds the unrounded value, can show the next digit up. That loss is in the file, not here.
const csvFields = new Map(csv.trim().split('\n').slice(1).map((l) => [Number(l.split(',')[0]), l.split(',')]));
function csvRounding(i) {
  const num = /-?\d+\.\d+/g;
  const a = ours[i].match(num) ?? [], b = live[i].match(num) ?? [];
  const at = a.map((t, k) => (t !== b[k] ? k : -1)).filter((k) => k >= 0);
  if (a.length !== b.length || at.length !== 1) return false;
  const [x, y] = [a[at[0]], b[at[0]]].map((t) => t.replace('-', ''));
  const lo = Math.min(+x, +y).toFixed(x.split('.')[1].length);
  const sn = Number(/^<i id="sn(\d+)"/.exec(ours[i])?.[1]);
  return (csvFields.get(sn) ?? []).some((f) => new RegExp(`^-?${lo.replace('.', '\\.')}50*$`).test(f));
}

const rows = (ls) => ls.filter((l) => l.startsWith('<i id="sn'));
const differ = ours.map((l, i) => (i !== 1 && l !== live[i] ? i : -1)).filter((i) => i >= 0);
const rounding = differ.filter(csvRounding);
const diff = differ.filter((i) => !rounding.includes(i));
console.log(`block ${data.meta.block}: ${rows(ours).length} rows, ${ours.length - 1 - differ.length}/${ours.length - 1} ` +
  `lines identical (date line excluded), ${rounding.length} differ only by CSV 4-decimal rounding, ${diff.length} differ`);
for (const i of diff.slice(0, 5)) {
  let k = 0;
  while (ours[i][k] === live[i][k]) k++;
  console.log(`  line ${i}: ours …${ours[i].slice(Math.max(0, k - 60), k + 40)}…\n  ${' '.repeat(String(i).length + 5)} live …${live[i].slice(Math.max(0, k - 60), k + 40)}…`);
}
process.exit(diff.length ? 1 : 0);
