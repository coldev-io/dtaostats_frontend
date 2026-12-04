// All 43 live pages of one run (index + 42 sort pages, block 9,646,056, test/fixtures/pages/),
// rendered from that run's data files: order, markers, highlights, tooltips and footer, byte for byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { BY_SORT } from '../www/js/columns.js';
import { command, screen } from '../www/js/render.js';
import { viewFromUrl } from '../www/js/view.js';
import { fixtureData, liveLines, liveOnlyValues } from './helpers.mjs';

const pages = readdirSync(new URL('./fixtures/pages/', import.meta.url)).filter((f) => f.endsWith('.html'));

test('the run has 42 sort pages, one per direction for every column but alpha_held (404 live)', () => {
  const sorts = pages.filter((p) => p !== 'index.html');
  assert.equal(sorts.length, 42);
  for (const p of sorts) assert.ok(BY_SORT.has(p.slice(0, -6)), `${p} has a column`);
});

for (const page of pages) {
  test(`pages/${page}: every line matches the live page except the date and the command line`, () => {
    const data = fixtureData({ dir: 'pages/' });
    const { moving, eta, footer } = liveOnlyValues(`pages/${page}`);
    for (const r of data.rows) Object.assign(r, { moving_price: moving.get(r.sn) ?? null, dereg_eta_hours: eta.get(r.sn) });
    Object.assign(data.meta, footer);
    const view = viewFromUrl({ pathname: page === 'index.html' ? '/' : `/${page}`, search: '' });
    const ours = screen(data, view).split('\n').filter((l) => l !== '');
    const live = liveLines(`pages/${page}`).slice(0, -1);   // the live page ends with a bare prompt
    assert.equal(ours.length, live.length);
    // Deliberate differences: the date is the data time, the command line carries the view's flags.
    assert.ok(ours[2].endsWith(`${command(view)}</span>`));
    for (let i = 0; i < live.length; i++) if (i !== 1 && i !== 2) assert.equal(ours[i], live[i], `line ${i}`);
  });
}
