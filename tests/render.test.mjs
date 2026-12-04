// Prints every subnet of the fixture data and compares the line with the same
// row of the original dtaostats.io page, captured with that data at block
// 9642976. The 131 rows cover every variant: 💀 with "now" (40), 💀 with
// immunity left (86), "+" too young for a takeover, protocol alpha in every
// width, and a price that overflows its slot and pushes its row (51).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { HEADER, TAKEOVER_AGE_BLOCKS, lineText, rowParts, totalsLine } from '../public/js/columns.js';
import { combine, deriveAll } from '../public/js/data.js';
import { MOVING, ORIGINAL_HEAD, ORIGINAL_ROWS, fixture, load, plain, titles } from './original.mjs';

const CTX = { blockSeconds: 12 };
const partTitles = (parts) => parts.filter((p) => typeof p === 'object' && p.title).map((p) => p.title);

test('the header line is the original header: text, links and tooltips', () => {
  assert.equal(lineText(HEADER), plain(ORIGINAL_HEAD));
  const links = [...ORIGINAL_HEAD.matchAll(/<a href="[a-z_]+d\.html" title="([^"]*)">([^<]*)<\/a>/g)];
  assert.deepEqual(
    HEADER.filter((h) => typeof h === 'object').map((h) => [h.title, h.text]),
    links.map((m) => [m[1], m[2]]),
  );
});

test('with the files dtaostats.io publishes, every line is the original with m.price and dereg blank', () => {
  const { bySn } = load();
  for (const { sn, html } of ORIGINAL_ROWS) {
    const expected = plain(html.replace(MOVING, `$1 ${' '.repeat(11)} ${' '.repeat(4)}`));
    assert.equal(lineText(rowParts(bySn.get(sn), CTX)), expected, `subnet ${sn}`);
  }
});

test('with the moving price in the data, every line is the original, character for character, "now" included', () => {
  const { bySn } = load({ moving: true });
  for (const { sn, html } of ORIGINAL_ROWS) {
    assert.equal(lineText(rowParts(bySn.get(sn), CTX)), plain(html), `subnet ${sn}`);
  }
});

test('every line carries the original tooltips, in the same order', () => {
  const { bySn } = load();
  for (const { sn, html } of ORIGINAL_ROWS) {
    assert.deepEqual(partTitles(rowParts(bySn.get(sn), CTX)), titles(html), `subnet ${sn}`);
  }
});

test('the unfavorable deregistration rule is recognised from the data', () => {
  const skulls = ORIGINAL_ROWS.filter((r) => r.html.includes('💀')).map((r) => r.sn);
  assert.equal(skulls.length, 27);
  assert.deepEqual(load().rows.filter((r) => r.dereg_unfavorable).map((r) => r.sn).sort(), skulls.sort());
});

test('+ marks subnets younger than a year (no ownership takeover yet); 💀 takes precedence', () => {
  const start = (row) => rowParts({ sn: 69, ...row }, CTX).slice(1, 3);
  assert.deepEqual(start({ age_blocks: 1494720 }), [{ text: '+', title: '207.6 days old, not ready for takeover' }, ' ']);
  assert.equal(start({ age_blocks: TAKEOVER_AGE_BLOCKS - 1 })[0].text, '+');
  assert.equal(start({ age_blocks: TAKEOVER_AGE_BLOCKS })[0], '  ');
  assert.equal(start({})[0], '  ');
  assert.equal(start({ age_blocks: 1000, dereg_unfavorable: true })[0].text, '💀');
});

/** Lines of a JSON document, loaded the way the page loads it. */
function lines(json) {
  const { meta, rows } = combine(json, null);
  return deriveAll(rows, { block: meta.block, immunityPeriod: 432000 }).map((r) => rowParts(r, CTX));
}

test('m.price and "now" are printed when the data has them', () => {
  const [parts] = lines({ block: 9632643, sn40: { trading_price: 0.0013920, moving_price: 0.0013981, dereg_rank: 1 } });
  assert.deepEqual(parts[4], { text: ' 1.398 mτ/α', title: 'next in line for deregistration: #1' });
  assert.ok(lineText(parts).startsWith(' 40  1.392 mτ/α  1.398 mτ/α now  '));
});

test('"now" follows the data\'s own order when it has one: dereg_rank 1 or a dereg column', () => {
  const marked = (json) => lines({ block: 9632643, ...json }).map((parts) => lineText(parts).slice(28, 31));
  const prices = { sn40: { moving_price: 0.002 }, sn98: { moving_price: 0.001 } };
  assert.deepEqual(marked({ sn40: { ...prices.sn40, dereg_rank: 1 }, sn98: { ...prices.sn98, dereg_rank: 2 } }), ['now', '   ']);
  assert.deepEqual(marked({ sn40: { ...prices.sn40, dereg: 'now' }, sn98: { ...prices.sn98, dereg: '' } }), ['now', '   ']);
  // moving prices alone do not say which subnets are still immune: nothing is marked
  assert.deepEqual(marked(prices), ['   ', '   ']);
});

test('a line is as wide as the header whatever is missing, so the columns stay in place', () => {
  const width = lineText(HEADER).length - 1;
  const { rows: jsonOnly } = load({ csv: false });
  const { rows: csvOnly } = load({ json: false });
  const short = (r) => lineText(rowParts(r, CTX)).length - (r.price >= 0.01 ? 1 : 0) - (r.price >= 0.1 ? 1 : 0);
  for (const r of [{ sn: 1 }, ...jsonOnly, ...csvOnly]) assert.ok(Math.abs(short(r) - width) <= 3, `subnet ${r.sn}`);
});

test('JSON alone prints the values it has and blanks for the CSV-only columns', () => {
  const { bySn } = load({ csv: false });
  const line = lineText(rowParts(bySn.get(93), CTX));
  assert.equal(line, ' 93  13.547 mτ/α                    1.8 mτ/α=13.5%           21346.5  1575.8  3081.1      1088.3=26.1% 1.00:1.96'
    + '    7852.9    0.0   6.93 mτ/α= 51.1% 0.149                                                 100.0%  11.4%');
});

test('CSV alone prints every column; only the + marks and "now" need the block number from the JSON', () => {
  const { bySn } = load({ json: false, moving: true });
  for (const { sn, html } of ORIGINAL_ROWS.filter((r) => !/>\+<| now /.test(r.html))) {
    assert.equal(lineText(rowParts(bySn.get(sn), CTX)), plain(html), `subnet ${sn}`);
  }
});

test('the line under the rows starts like the original and ends like it once the data has the per-block totals', () => {
  const original = plain(/<b>(block #.*)<\/b>/.exec(fixture('original.html'))[1]);
  const { meta, rows } = load();
  assert.equal(totalsLine(meta, rows), 'block #9642976: τ in pools: 1881878.6 total, 916353.6 locked (48.7%)');
  assert.ok(original.startsWith(totalsLine(meta, rows)));
  const summary = { emission_per_block: 0.5, root_selling_per_block: 0.13, burned_per_block: 0.087, locked_increase_per_block: 0.126 };
  assert.equal(totalsLine({ ...meta, summary }, rows), original);
  assert.equal(totalsLine({}, []), 'block #?: τ in pools: 0.0 total');
});

test('a trade to equilibrium under 1 kα is not named: the tooltip calls the prices equal, as the original does', () => {
  const title = (record, eq) => {
    const { rows } = combine({ block: 9645286, sn91: { ...record, price: record.trading_price, liq_price: eq } }, [{ sn: 91, eq_price: eq }]);
    return rowParts(deriveAll(rows, { block: 9645286, immunityPeriod: 432000 })[0], CTX).find((p) => / mτ\/α=/.test(p.text)).title;
  };
  // subnet 91 at block 9645286: 0.87 kα
  assert.equal(
    title({ trading_price: 0.0027225107875341733, tao_in: 2518.133739582, alpha_in: 924930.848749258 }, 0.002717367953977014),
    'price is (roughly) equal to liquidation price',
  );
  // subnet 129 at block 9632643: 1.3 kα
  assert.equal(
    title({ trading_price: 0.006708587903250354, tao_in: 200.79075395, alpha_in: 29930.40521283 }, 0.006151002945725077),
    'selling 1.3 kα for 8.5 τ would lead to equilibrium between price and liquidation price at 6.15 mτ/α',
  );
});

test('the size of the trade in alpha decides that tooltip, not its size in τ', () => {
  const title = (record, eq) => {
    const { rows } = combine({ block: 9630639, sn1: { ...record, price: record.trading_price, liq_price: eq } }, [{ sn: 1, eq_price: eq }]);
    return rowParts(deriveAll(rows, { block: 9630639, immunityPeriod: 432000 })[0], CTX).find((p) => / mτ\/α=/.test(p.text)).title;
  };
  // dtaostats.io at block 9630639. Subnet 129: 0.94 kα for 6.2 τ, and the original calls the prices equal
  assert.equal(
    title({ trading_price: 0.006788445283862913, tao_in: 201.982300347, alpha_in: 29753.837926585 }, 0.006379130676412297),
    'price is (roughly) equal to liquidation price',
  );
  // subnet 70: more alpha (1.1 kα) but less τ (2.1), and the original names the trade
  assert.equal(
    title({ trading_price: 0.0018226542330207656, tao_in: 239.816795482, alpha_in: 131575.615917363 }, 0.0017913140566066348),
    'selling 1.1 kα for 2.1 τ would lead to equilibrium between price and liquidation price at 1.79 mτ/α',
  );
});
