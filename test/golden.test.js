import test from 'node:test';
import assert from 'node:assert/strict';
import { captures, pages, read, body, files, complete } from './capture.js';
import { render, view } from '../www/dtaostats.js';

const differing = (a, b) => {
  const [A, B] = [a.split('\n'), b.split('\n')];
  return A.map((l, i) => [l, B[i]]).filter(([x, y]) => x !== y).concat(B.length > A.length ? [[undefined, B.at(-1)]] : []);
};
// Lines known to differ, and the part that differs; all other lines match.
const known = {
  // The CSV rounds to 4 decimals; on exactly x.x5000 the live page, working
  // from the unrounded value, can round "%.1f" the other way:
  b9651373: { lines: 1, part: /-5\.[78]%(?=   8\.7%)/ }, // sn89 4-week price drop -5.7500
  b9651457: { lines: 2, part: /-12\.[78]%|  40\.[78]%/ }, // sn28 drop -12.7500, sn43 APY 40.7500
};
const unexpected = (cap, live, mine) => {
  const k = known[cap] ?? { lines: 0, part: /$^/ };
  const d = differing(live, mine);
  return d.length > k.lines ? d : d.filter(([a, b]) => a?.replace(k.part, '') !== b?.replace(k.part, ''));
};

for (const cap of captures()) {
  for (const page of pages(cap)) {
    test(`${cap}/${page}: byte for byte, given what the files lack`, () => {
      const d = unexpected(cap, body(read(cap, page)), render(complete(cap, page), view(page)).html);
      assert.equal(d.length, 0, `${d.length} lines differ:\n${d[0]?.[0]}\n${d[0]?.[1]}`);
    });
  }

  test(`${cap}: from the files alone, all but m.price, dereg, two footer rates and the date`, () => {
    const blank = (h) => h
      .replace(/(<\/a>) *(?:[\d.]+|-) mτ\/α (?:\S+)? +/g, '$1 #')
      .replace(/emission [\d.-]+/, '#').replace(/[\d.-]+ τ\/block increase/, '#')
      .replace(/<b>\w{3} .*<\/b>/, '#');
    const mine = render(files(cap), view('/')).html;
    const d = unexpected(cap, blank(body(read(cap, 'index.html'))), blank(mine));
    assert.equal(d.length, 0, `${d[0]?.[0]}\n${d[0]?.[1]}`);
    assert.match(mine, /<\/a>      - mτ\/α     /);
  });

  test(`${cap}: row order and highlights of every page, from the files alone`, () => {
    const snap = files(cap);
    for (const page of pages(cap).filter((p) => !p.startsWith('mprice'))) {
      const want = [...read(cap, page).matchAll(/<i id="sn(\d+)" class="([^"]*)"/g)].map(([, sn, cls]) => ({ sn: +sn, cls }));
      assert.deepEqual(render(snap, view(page)).rows, want, page);
    }
  });
}
