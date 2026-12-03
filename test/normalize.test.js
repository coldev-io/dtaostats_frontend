import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCsv } from '../web/js/csv.js';
import { lacksYields, normalize } from '../web/js/normalize.js';

const sample = (name) => readFileSync(new URL(`../sample/${name}`, import.meta.url), 'utf8');
const json = JSON.parse(sample('dtaostats.json'));
const csv = parseCsv(sample('dtaostats.csv'));
// The same chain one block later, as the Python backend of this project writes it.
const v2 = JSON.parse(sample('dtaostats-schema2.json'));
const close = (actual, expected, tolerance = 1e-9) => assert.ok(
	Math.abs(actual - expected) <= tolerance * Math.abs(expected),
	`${actual} is not within ${tolerance} of ${expected}`,
);

test('the JSON alone gives one row per sn<N> key, in subnet order', () => {
	const data = normalize(json);
	assert.equal(data.block, 9640282);
	assert.equal(data.time, 1796287656.8702836);
	assert.equal(data.rows.length, 130);
	assert.deepEqual(data.rows.slice(0, 4).map((row) => row.sn), [1, 2, 3, 4]);
	assert.equal(lacksYields(data), true);
});

test('JSON fields map onto the row model', () => {
	const row = normalize(json).rows.find((r) => r.sn === 93);
	assert.equal(row.price, 0.013636183975019677);
	assert.equal(row.tradingPrice, json.sn93.trading_price);
	assert.equal(row.taoIn, 21411.440401306);
	assert.equal(row.alphaHeld, 3083340.0903939777);
	assert.equal(row.rootProp, 0.14930009082270418);
	assert.equal(row.estYield4w, json.sn93.yield_4wpct);
	assert.equal(row.dereg, '');
});

test('ratios, market cap and the miner burn are derived from the JSON', () => {
	const row = normalize(json).rows.find((r) => r.sn === 123);
	const raw = json.sn123;
	close(row.lowRatio, 100 * raw.low_price / raw.price);
	close(row.liqRatio, 100 * raw.liq_price / raw.price);
	close(row.burnedRatio, 100 * raw.alpha_burned / raw.alpha_out);
	close(row.ratio, raw.alpha_ratio);
	close(row.mcap, raw.trading_price * (raw.alpha_in + raw.alpha_held));
	// burnpct 0.2192 of the emission is 53.47% of the miners' 41%.
	close(row.minerBurn, 53.4707, 1e-5);
});

test('the equilibrium price computed from the pool equals the one in the CSV', () => {
	const alone = normalize(json).rows;
	const merged = normalize(json, csv).rows;
	alone.forEach((row, i) => close(row.eqPrice, merged[i].eqPrice, 1e-9));
});

test('the equilibrium trade is the α sold to (or bought from) the pool and the τ paid for it', () => {
	const sold = normalize(json, csv).rows.find((r) => r.sn === 93);
	close(sold.eqAlpha, 756.6e3, 1e-3);
	close(sold.eqTao, 6962.2, 1e-4);
	const bought = normalize(json, csv).rows.find((r) => r.sn === 33);
	close(bought.eqAlpha, -1564.9e3, 1e-3);
	close(bought.eqTao, -6558.5, 1e-4);
});

test('the CSV fills in what the JSON lacks', () => {
	const data = normalize(json, csv);
	const row = data.rows.find((r) => r.sn === 93);
	assert.equal(lacksYields(data), false);
	assert.equal(row.yieldDay, 0.0926);
	assert.equal(row.yieldYear, 33.8316);
	assert.equal(row.dropWeek, -2.1976);
	assert.equal(row.netYield4w, 11.5245);
	assert.equal(row.alphaProtocol, 372144.293406679);
	assert.equal(row.eqPrice, 0.00621002428079205);
	// 9640282 - 5370681 blocks of 12 seconds
	close(row.ageDays, 593.0, 1e-4);
});

test('the JSON wins where both files have a value', () => {
	const edited = [{ ...csv.find((line) => line.sn === '93'), tao_in: '1', 'est_yield_per_4week%': '99' }];
	const row = normalize(json, edited).rows.find((r) => r.sn === 93);
	assert.equal(row.taoIn, 21411.440401306);
	assert.equal(row.estYield4w, json.sn93.yield_4wpct);
});

test('the JSON decides which subnets exist', () => {
	const data = normalize({ block: 1, sn5: json.sn5 }, csv);
	assert.deepEqual(data.rows.map((row) => row.sn), [5]);
});

test('the CSV alone works, without block and time', () => {
	const data = normalize(null, csv);
	assert.equal(data.rows.length, 130);
	assert.ok(Number.isNaN(data.block));
	assert.ok(Number.isNaN(data.time));
	const row = data.rows.find((r) => r.sn === 93);
	assert.equal(row.price, 0.013636183975019677);
	assert.equal(row.tradingPrice, row.price);
	assert.equal(row.minerBurn, 100);
	assert.equal(row.estYield4w, 11.5245);
	assert.ok(Number.isNaN(row.ageDays));
});

test('schema 2: yields and price drops come from the projections of the first scenario', () => {
	const data = normalize(v2);
	const raw = v2.sn64;
	const row = data.rows.find((r) => r.sn === 64);
	assert.equal(data.rows.length, 132);
	assert.equal(data.schema, 2);
	assert.equal(data.scenario, 'hold');
	assert.equal(lacksYields(data), false);
	assert.equal(row.yieldDay, raw.proj['1d'].hold.yield_pct);
	assert.equal(row.yieldWeek, raw.proj['1w'].hold.yield_pct);
	assert.equal(row.yield4w, raw.proj['4w'].hold.yield_pct);
	close(row.yieldYear, raw.proj['4w'].hold.yield_pct * 365.25 / 28);
	// A drop is a price change with the sign turned: here the price rises.
	assert.equal(row.dropDay, -raw.proj['1d'].hold.price_chg_pct);
	assert.equal(row.dropWeek, -raw.proj['1w'].hold.price_chg_pct);
	assert.equal(row.drop4w, -raw.proj['4w'].hold.price_chg_pct);
	assert.ok(row.drop4w < 0);
	assert.equal(row.netYield4w, raw.proj['4w'].hold.net_yield_pct);
	assert.equal(row.estYield4w, raw.yield_4wpct);
	assert.equal(row.estYield4w, raw.proj['4w'].miners_sell.net_yield_pct);
});

test('schema 2: horizons are found by their length in blocks, whatever they are called', () => {
	const hold = (pct) => ({ sell: { yield_pct: pct, price_chg_pct: -pct, net_yield_pct: 0 }, other: { yield_pct: 99 } });
	const data = normalize({
		block: 1,
		meta: { schema: 2, horizons: { hour: 300, month: 201600, today: 7200 }, scenarios: { sell: {}, other: {} } },
		sn1: { proj: { hour: hold(1), month: hold(4), today: hold(2) } },
	});
	const [row] = data.rows;
	assert.equal(data.scenario, 'sell');
	assert.deepEqual([row.yieldDay, row.yield4w, row.dropDay, row.drop4w], [2, 4, 2, 4]);
	// No horizon of a week: that column stays blank.
	assert.ok(Number.isNaN(row.yieldWeek));
	assert.ok(Number.isNaN(row.dropWeek));
});

test('schema 2: the chain says who is immune, who falls under the unfavorable rules and who is next', () => {
	const row = (sn) => normalize(v2).rows.find((r) => r.sn === sn);
	// 59.1 days of immunity left, as the original page said one block earlier.
	close(row(132).immunityDays, v2.sn132.immune_blocks * 12 / 86400);
	close(row(132).immunityDays, 59.1, 1e-3);
	assert.equal(row(132).unfavorableDereg, true);
	assert.equal(row(93).unfavorableDereg, false);
	assert.equal(row(93).immunityDays, 0);
	assert.equal(row(40).dereg, 'now');
	assert.equal(v2.sn40.prune_rank, 1);
	assert.equal(normalize(v2).rows.filter((r) => r.dereg !== '').length, 1);
	// The flag decides, not the age: an old subnet can be under the unfavorable rules and a young one not.
	const [old, young] = normalize({ block: 9000000, sn1: { registered_at: 0, unfavorable_dereg: true }, sn2: { registered_at: 8999000, unfavorable_dereg: false } }).rows;
	assert.deepEqual([old.unfavorableDereg, young.unfavorableDereg], [true, false]);
});

test('schema 2: the miner burn is the share of miner emission the chain withheld', () => {
	const row = (sn) => normalize(v2).rows.find((r) => r.sn === sn);
	assert.equal(row(115).minerBurn, 100 * v2.sn115.miner_burned);
	assert.equal(row(115).minerBurn, 100);
	assert.equal(row(64).minerBurn, 0);
});

test('schema 2: the last line gets its rates from meta.network', () => {
	const { totals } = normalize(v2);
	const { network } = v2.meta;
	assert.deepEqual(
		[totals.emission, totals.chainBuys, totals.burned, totals.lockedIncrease],
		[network.block_emission, network.chain_buy, network.burned_tao, network.locked_increase],
	);
	assert.ok(Number.isNaN(totals.rootSelling));
	close(totals.taoIn, network.tao_in);
	close(totals.taoLocked, network.tao_locked);
});

test('schema 2 never needs the CSV, even with no projection at all', () => {
	const data = normalize({ block: 1, meta: { schema: 2, horizons: {}, scenarios: { hold: {} } }, sn1: { price: 1 } });
	assert.ok(Number.isNaN(data.rows[0].yieldYear));
	assert.equal(lacksYields(data), false);
});

test('without a file saying otherwise, immunity and the dereg rules follow from the age', () => {
	const rows = normalize({ block: 7200 * 400, sn1: { registered_at: 7200 * 390 }, sn2: { registered_at: 7200 * 300 }, sn3: { registered_at: 0 }, sn4: {} }).rows;
	assert.deepEqual(rows.map((r) => r.unfavorableDereg), [true, true, false, false]);
	assert.deepEqual(rows.slice(0, 3).map((r) => r.immunityDays), [50, -40, -340]);
	assert.ok(Number.isNaN(rows[3].immunityDays));
	assert.deepEqual(rows.map((r) => r.dereg), ['', '', '', '']);
});

test('totals add up the pools', () => {
	const { totals } = normalize(json);
	close(totals.taoIn, 1886131.6499831504);
	close(totals.taoLocked, 916256.0382939869);
	assert.ok(Number.isNaN(totals.emission));
});

test('unknown keys, non-subnet keys and broken values are ignored', () => {
	const data = normalize({
		block: 5,
		time: 1,
		horizons: { day: 7200 },
		meta: 'none',
		snapshot: { price: 1 },
		sn: { price: 1 },
		sn01x: { price: 1 },
		sn3: null,
		sn4: 'text',
		sn2: { price: 'abc', tao_in: null, alpha_in: true, low_price: '0.5', extra: [1, 2], prune_rank: { evil: true },
			unfavorable_dereg: 'yes', proj: 'none' },
	});
	assert.deepEqual(data.rows.map((row) => row.sn), [2]);
	const [row] = data.rows;
	assert.ok(Number.isNaN(row.price));
	assert.ok(Number.isNaN(row.taoIn));
	assert.ok(Number.isNaN(row.alphaIn));
	assert.equal(row.lowPrice, 0.5);
	assert.equal(row.dereg, '');
	assert.equal(row.unfavorableDereg, false);
	assert.equal(data.scenario, '');
	assert.ok(Number.isNaN(data.schema));
	assert.equal(data.totals.taoIn, 0);
});

test('broken projections are ignored, piece by piece', () => {
	const meta = { schema: 2, horizons: { '1d': 7200, '1w': '50400', '4w': 201600 }, scenarios: { hold: {} } };
	const proj = { '1d': null, '1w': { hold: { yield_pct: 3 } }, '4w': { hold: { yield_pct: 'abc', price_chg_pct: [1], net_yield_pct: '7' }, extra: 1 } };
	const [row] = normalize({ block: 1, meta, sn1: { proj } }).rows;
	for (const field of ['yieldDay', 'yieldWeek', 'yield4w', 'yieldYear', 'dropDay', 'drop4w']) assert.ok(Number.isNaN(row[field]), field);
	assert.equal(row.netYield4w, 7);
	for (const scenarios of [null, [], 'hold', 7, {}]) {
		const data = normalize({ block: 1, meta: { ...meta, scenarios }, sn1: { proj } });
		assert.equal(data.scenario, '');
		assert.ok(Number.isNaN(data.rows[0].netYield4w));
	}
});

test('inherited object members are never read as fields', () => {
	const [row] = normalize({ sn1: JSON.parse('{"__proto__": {"price": 5}, "constructor": 1}') }).rows;
	assert.ok(Number.isNaN(row.price));
	assert.equal({}.price, undefined);
});

test('a file cannot bring in duplicate subnets, absurd numbers or long text', () => {
	const data = normalize({
		block: 5,
		sn007: { price: 1 },
		sn7: { price: 2, tao_in: 1e308, tao_locked: 'Infinity', alpha_in: '1e400', alpha_held: -1e300, prune_rank: 'x'.repeat(5000) },
		sn8: [1, 2, 3],
		meta: { scenarios: { ['s'.repeat(5000)]: {} } },
	});
	assert.deepEqual(data.rows.map((row) => row.sn), [7]);
	const [row] = data.rows;
	assert.equal(row.price, 2);
	for (const field of ['taoIn', 'taoLocked', 'alphaIn', 'alphaHeld']) assert.ok(Number.isNaN(row[field]), field);
	assert.equal(row.dereg, '');
	assert.equal(data.scenario, 's'.repeat(24));
	assert.equal(data.totals.taoIn, 0);
});

test('CSV lines without a usable subnet number are skipped', () => {
	const lines = parseCsv('sn,price\n,1\n-3,1\n2.5,1\nabc,1\n4,0.5\n');
	assert.deepEqual(normalize(null, lines).rows.map((row) => [row.sn, row.price]), [[4, 0.5]]);
});
