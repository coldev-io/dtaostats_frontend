// The page against dtaostats.io itself: captured pages, and the
// dtaostats.json/.csv served at the same block.

import test from 'node:test';
import assert from 'node:assert/strict';
import { captures, pages, read, liveBody, load, loadComplete } from './helpers/live.js';
import { prepare, body, rows } from '../www/js/render.js';
import { viewFromPath } from '../www/js/columns.js';

/** Lines of a and b that differ, as [index, a, b]. */
function diff(a, b) {
  const A = a.split('\n');
  const B = b.split('\n');
  const out = [];
  for (let i = 0; i < Math.max(A.length, B.length); i++) if (A[i] !== B[i]) out.push([i, A[i], B[i]]);
  return out;
}

// Lines known to differ, with the part that differs. All other lines of all
// captures match.
const KNOWN = {
  // The CSV rounds to 4 decimals. Where it gives exactly x.x5000, the live
  // page (working from the unrounded value) and this page can round "%.1f"
  // to different sides: sn89's 4-week price drop -5.7500 here,
  b9651373: { lines: 1, part: /-5\.[78]%(?=   8\.7%)/ },
  // and sn28's 4-week price drop -12.7500 and sn43's APY 40.7500 here.
  b9651457: { lines: 2, part: /-12\.[78]%|  40\.[78]%/ },
};

/** Lines that differ beyond what KNOWN allows for this capture: [] when all is well. */
function unexpected(capture, live, mine) {
  const k = KNOWN[capture] ?? { lines: 0, part: /$^/ };
  const d = diff(live, mine);
  if (d.length > k.lines) return d;
  return d.filter(([, a, b]) => a?.replace(k.part, '') !== b?.replace(k.part, ''));
}

for (const capture of captures()) {
  for (const page of pages(capture)) {
    test(`${capture}/${page}: the whole page, byte for byte, once the data has what the files lack`, () => {
      const snap = prepare(loadComplete(capture, page));
      const got = body(snap, viewFromPath(page));
      const d = unexpected(capture, liveBody(read(capture, page)), got);
      assert.equal(d.length, 0, `${d.length} lines differ, first:\n${d[0]?.[1]}\n${d[0]?.[2]}`);
    });
  }

  test(`${capture}: from the files alone, every line matches except m.price, dereg, emission and locked increase`, () => {
    const snap = prepare(load(capture).snap);
    const live = liveBody(read(capture, 'index.html'));
    const got = body(snap, viewFromPath('/'));
    // Blank out what the files cannot tell, on both sides.
    const blank = (line) =>
      line
        .replace(/(<\/a>) *(?:-?[\d.]+|-) mτ\/α (?:\S+)? +/, '$1 ? mτ/α ??? ')
        .replace(/emission [\d.-]+ τ/, 'emission ? τ')
        .replace(/, [\d.-]+ τ\/block increase/, ', ? τ/block increase')
        .replace(/<b>\w{3} \w{3} .*<\/b>/, '<b>date</b>');
    const d = unexpected(capture, live.split('\n').map(blank).join('\n'), got.split('\n').map(blank).join('\n'));
    assert.equal(d.length, 0, `${d.length} lines differ, first:\n${d[0]?.[1]}\n${d[0]?.[2]}`);
    // and the unknown values print as "-" in the width of the column
    assert.match(got, /<\/a>      - mτ\/α     /);
    assert.match(got, /emission - τ\/block/);
  });

  test(`${capture}: the row order of every page from the files alone (no moving prices needed but for m.price)`, () => {
    const snap = prepare(load(capture).snap);
    for (const page of pages(capture).filter((p) => !p.startsWith('mprice'))) {
      const want = [...read(capture, page).matchAll(/<i id="sn(\d+)" class="([^"]*)"/g)];
      const got = rows(snap, viewFromPath(page)).lines;
      assert.deepEqual(got.map((r) => r.sn), want.map((m) => Number(m[1])), page);
      assert.deepEqual(got.map((r) => r.cls), want.map((m) => m[2]), page);
    }
  });
}
