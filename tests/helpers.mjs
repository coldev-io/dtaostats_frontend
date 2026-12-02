// Shared test setup: loads fixtures through the same pipeline main.js uses.
//   fixtures/          4 subnets of a real dtaostats.io snapshot (block 9630140)
//   fixtures/backend/  4 subnets of the Python backend's output (block 9631063)
import { readFileSync } from 'node:fs';
import { DEFAULTS } from '../public/js/config.js';
import { mergeDatasets, parseCsv, parseJson } from '../public/js/data.js';
import { buildColumns, prepareRows } from '../public/js/columns.js';
import { deregInfo } from '../public/js/derive.js';

export const fixture = (name) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');

export function pipeline({ json = true, csv = true, cfg = DEFAULTS, pinned = new Set(), dir = '' } = {}) {
  const sets = [];
  if (json) sets.push({ url: 'dtaostats.json', dataset: parseJson(JSON.parse(fixture(`${dir}dtaostats.json`))) });
  if (csv) sets.push({ url: 'dtaostats.csv', dataset: parseCsv(fixture(`${dir}dtaostats.csv`)) });
  const merged = mergeDatasets(sets);
  const ctx = { cfg, dereg: deregInfo(merged.rows, merged.meta, cfg), pinned };
  const built = buildColumns(merged.rows, ctx);
  const typeIssues = prepareRows(merged.rows, built.columns, ctx);
  const row = (sn) => merged.rows.find((r) => r.sn === sn);
  const col = (id) => built.columns.find((c) => c.id === id);
  return { ...merged, ...built, ctx, typeIssues, row, col };
}
