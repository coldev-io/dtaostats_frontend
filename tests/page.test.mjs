// Static checks of the served files: catch broken wiring without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const root = new URL('../public/', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const html = read('index.html');

test('every element id used by the scripts exists exactly once in index.html', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate ids');
  for (const f of readdirSync(new URL('js/', root))) {
    const used = [...read(`js/${f}`).matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]);
    for (const id of new Set(used)) assert.ok(ids.includes(id), `#${id} (used in ${f}) missing`);
  }
});

test('all relative module imports resolve', () => {
  for (const f of readdirSync(new URL('js/', root))) {
    for (const [, spec] of read(`js/${f}`).matchAll(/from '(\.[^']+)'/g)) {
      assert.ok(existsSync(new URL(`js/${spec}`, root)), `${f} imports missing ${spec}`);
    }
  }
});

test('no inline script or style (the CSP forbids them)', () => {
  assert.ok(!/<script(?![^>]*\ssrc=)/.test(html), 'inline <script>');
  assert.ok(!/<style/.test(html), '<style> element');
  assert.ok(!/\sstyle="/.test(html), 'style attribute');
  assert.ok(!/\son[a-z]+="/.test(html), 'inline event handler');
});
