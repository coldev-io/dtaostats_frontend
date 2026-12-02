import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installDom, Node } from './helpers/dom.js';
import { normalize } from '../web/js/data.js';
import { COLUMNS, sortRows, matchesFilter } from '../web/js/columns.js';
import {
  renderHead, renderBody, footerText, renderStatus,
} from '../web/js/render.js';

installDom();
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const model = normalize(JSON.parse(fixture('dtaostats.json')), fixture('dtaostats.csv'));

test('header has one cell per column and marks the active sort', () => {
  const thead = new Node('thead');
  renderHead(thead, { id: 'price', dir: 'asc' }, '93');
  const cells = thead.children[0].children;
  assert.equal(cells.length, COLUMNS.length);
  const priceTh = cells[COLUMNS.findIndex((c) => c.id === 'price')];
  assert.ok(priceTh.classList.contains('sorted'));
  const link = priceTh.children[0];
  assert.equal(link.getAttribute('href'), '?sort=price&dir=desc&q=93');
  assert.equal(link.dataset.arrow, '↑');
});

test('body renders every subnet with anchors and pinned highlight', () => {
  const tbody = new Node('tbody');
  const rows = sortRows(model.subnets, { id: 'sn', dir: 'asc' });
  renderBody(tbody, rows, new Set([93]));
  assert.equal(tbody.children.length, 128);
  const tr93 = tbody.children.find((tr) => tr.getAttribute('id') === 'sn93');
  assert.ok(tr93.classList.contains('highlight'));
  assert.equal(tr93.children.length, COLUMNS.length);
  assert.match(tr93.textContent, /13\.992 mτ\/α/);
});

test('footer reproduces the totals line of the original page', () => {
  // Original: "block #9630639: τ in pools: 1895492.6 total, 916132.2 locked (48.3%), ..."
  assert.equal(footerText(model), 'block #9630639: τ in pools: 1895492.6 total, 916132.2 locked (48.3%), '
    + 'root selling 0.116 τ/block, 0.085 τ/block burned (as alpha)');
  const full = footerText({
    ...model,
    totals: { ...model.totals, emission_per_block: 0.5, locked_increase_per_block: 0.134 },
  });
  assert.match(full, /locked \(48\.3%\), emission 0\.500 τ\/block, root selling 0\.116 τ\/block, 0\.085 τ\/block burned \(as alpha\), 0\.134 τ\/block increase of locked τ$/);
});

test('status line reports source, age and errors', () => {
  const nodes = { date: new Node('b'), step: new Node('span'), status: new Node('span') };
  const config = { refreshSeconds: 60, staleAfterSeconds: 900 };
  const fresh = { ...model, time: new Date(Date.now() - 120 * 1000) };
  renderStatus(nodes, { model: fresh, error: null, loadedAt: new Date() }, config);
  assert.equal(nodes.status.textContent, '# 128 subnets, legacy json+csv, data 2 min old, refresh every 60 s');
  assert.ok(!nodes.status.classList.contains('problem'));
  const old = { ...model, time: new Date(Date.now() - 3600 * 1000) };
  renderStatus(nodes, { model: old, error: null, loadedAt: new Date() }, config);
  assert.match(nodes.status.textContent, /data 60 min old \(STALE\)/);
  assert.ok(nodes.status.classList.contains('problem'));
  renderStatus(nodes, { model, error: new Error('HTTP 502'), loadedAt: null }, config);
  assert.match(nodes.status.textContent, /fetch failed: HTTP 502 - showing last good data/);
});

test('filter matches netuids, sn-prefixed numbers, names and pins', () => {
  const row = { netuid: 72, name: 'coldev' };
  assert.ok(matchesFilter(row, '', new Set()));
  assert.ok(matchesFilter(row, '1 72', new Set()));
  assert.ok(matchesFilter(row, 'sn72', new Set()));
  assert.ok(matchesFilter(row, 'COLD', new Set()));
  assert.ok(!matchesFilter(row, '7', new Set()));
  assert.ok(matchesFilter(row, 'pinned', new Set([72])));
});
