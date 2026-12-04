// Golden test: render the fixture data and compare with the saved live page, line by line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_VIEW, screen } from '../www/js/render.js';
import { dateUtc } from '../www/js/format.js';
import { fixtureData, liveLines, liveOnlyValues } from './helpers.mjs';

function render(name, view = DEFAULT_VIEW) {
  const data = fixtureData();
  const { moving, footer } = liveOnlyValues(name);
  for (const r of data.rows) r.moving_price = moving.get(r.sn) ?? null;
  Object.assign(data.meta, footer);
  return screen(data, view).split('\n').filter((l) => l !== '');
}

test('index.html: every line except the date matches the live page byte for byte', () => {
  const ours = render('index.html');
  const live = liveLines('index.html').slice(0, -1);         // last live line is the bare prompt
  assert.equal(ours.length, live.length, 'line count');
  const bad = [];
  ours.forEach((line, i) => {
    if (i === 1) return;                                     // date --utc: run start, not in the data
    if (line !== live[i]) bad.push(`line ${i}\n  ours: ${line}\n  live: ${live[i]}`);
  });
  assert.equal(bad.length, 0, `${bad.length} lines differ:\n${bad.slice(0, 5).join('\n')}`);
});

test('date --utc line uses the same format as the live page', () => {
  const live = liveLines('index.html')[1].replace(/<\/?b>/g, '');   // 'Fri Dec  4 02:26:27 AM UTC 2026'
  const [, mon, day, h, mi, s, ap, y] = /^\w{3} (\w{3}) +(\d+) (\d\d):(\d\d):(\d\d) (AM|PM) UTC (\d{4})$/.exec(live);
  const month = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(mon) / 3;
  const t = Date.UTC(+y, month, +day, (+h % 12) + (ap === 'PM' ? 12 : 0), +mi, +s) / 1000;
  assert.equal(dateUtc(t), live);
});

test('old data without the live-only values renders "-" in their place, aligned', () => {
  const lines = screen(fixtureData(), DEFAULT_VIEW).split('\n');
  const row = lines.find((l) => l.startsWith('<i id="sn93"'));
  assert.match(row, /mτ\/α<\/a>      -          /);        // m.price and dereg keep their width
  assert.match(lines.find((l) => l.startsWith('<b>block')), /emission - τ\/block, root selling - τ\/block/);
});
