// The only module that knows the field names of the input files.
//
// It turns dtaostats.json (optionally completed with the rows of dtaostats.csv)
// into the row model the rest of the page works with. To support a new or
// renamed input field, change `toRow` or `normalize` below and nothing else.
//
// Two layouts of the JSON are understood: the one dtaostats.io publishes today,
// and schema 2, which adds `meta` and, per subnet, projections and chain state
// (the Python backend of this project writes it). Fields are looked up by name,
// so a file may carry any mix of the two.
//
// Every numeric field of the model is a number; NaN means "not provided".

import { isNum } from './format.js';

const BLOCK_SECONDS = 12;
const DAY_SECONDS = 86400;
const DAY_BLOCKS = DAY_SECONDS / BLOCK_SECONDS;

// The horizons the page has columns for, in blocks.
const HORIZONS = { day: DAY_BLOCKS, week: 7 * DAY_BLOCKS, fourWeeks: 28 * DAY_BLOCKS };
// The yearly yield is the four-week one scaled up, as on the original page.
const FOUR_WEEKS_PER_YEAR = 365.25 / 28;

// Without a miner burn of its own, a file reports the burn as a fraction of the
// whole emission, of which miners receive 41%. The page shows it as a
// percentage of the miner share.
const MINER_SHARE = 0.41;

// A scenario's name is free text that ends up in a tooltip; it is cut to this length.
const NAME_LENGTH = 24;

// Used while a file does not say how long a subnet stays immune, or under
// which deregistration rules it falls: both then follow from its age.
const IMMUNITY_DAYS = 60;
const UNFAVORABLE_DEREG_DAYS = 180;

const SUBNET_KEY = /^sn(\d+)$/;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (object, key) => (isObject(object) && typeof key === 'string' && Object.hasOwn(object, key) ? object[key] : undefined);

/**
 * JSON numbers and numeric CSV strings become numbers. Everything else is NaN,
 * and so is a value too large to be an amount, which keeps sums finite and
 * cells short whatever the file holds.
 */
function number(value) {
	const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
	return typeof n === 'number' && Math.abs(n) <= Number.MAX_SAFE_INTEGER ? n : NaN;
}

/** The first finite number, or NaN. */
const first = (...values) => values.find(isNum) ?? NaN;

/**
 * Schema 2 gives projections per horizon and scenario, both named in `meta`:
 * sn<N>.proj.<horizon>.<scenario>.<field>. The page shows the first scenario.
 * Returns that scenario's name ('' without projections) and a reader that
 * gives one field of one subnet at 'day', 'week' or 'fourWeeks', or NaN.
 */
function projections(meta) {
	const horizons = own(meta, 'horizons');
	const scenarios = own(meta, 'scenarios');
	const scenario = isObject(scenarios) ? Object.keys(scenarios)[0] : undefined;
	const labels = Object.fromEntries(Object.entries(HORIZONS).map(([name, blocks]) => [
		name,
		isObject(horizons) ? Object.keys(horizons).find((label) => horizons[label] === blocks) : undefined,
	]));
	return {
		scenario: (scenario ?? '').slice(0, NAME_LENGTH),
		read: (raw, horizon, field) => number(own(own(own(own(raw, 'proj'), labels[horizon]), scenario), field)),
	};
}

/**
 * One subnet. `raw` holds the input fields by their file names: the JSON object
 * of the subnet laid over its CSV line, so JSON wins where both have a field.
 */
function toRow(sn, raw, block, projected) {
	const n = (name) => number(own(raw, name));
	const proj = (horizon, field) => projected.read(raw, horizon, field);

	const price = n('price');
	const taoIn = n('tao_in');
	const alphaIn = n('alpha_in');
	const alphaOut = n('alpha_out');
	const alphaHeld = n('alpha_held');
	const alphaBurned = first(n('alpha_burned'), alphaOut - alphaHeld);
	// Where the price meets the liquidation price once holders have traded α
	// with the pool: the pool then holds half of all α that is not burned.
	const eqPrice = first(n('eq_price'), 4 * taoIn * alphaIn / (alphaIn + alphaHeld) ** 2);
	const tradingPrice = first(n('trading_price'), price);
	const ageDays = (block - n('registered_at')) * BLOCK_SECONDS / DAY_SECONDS;
	const unfavorable = own(raw, 'unfavorable_dereg');

	return {
		sn,
		// Prices in τ per α.
		price,
		tradingPrice,
		movingPrice: n('moving_price'),
		lowPrice: n('low_price'),
		lowRatio: 100 * n('low_price') / price,
		eqPrice,
		liqPrice: n('liq_price'),
		liqRatio: 100 * n('liq_price') / price,
		mcap: tradingPrice * (alphaIn + alphaHeld),
		// Pool and holdings, in τ and α.
		taoIn,
		taoLocked: n('tao_locked'),
		deregExcess: n('tao_dereg_excess'),
		alphaIn,
		alphaOut,
		alphaHeld,
		alphaProtocol: n('alpha_protocol'),
		alphaBurned,
		burnedRatio: 100 * alphaBurned / alphaOut,
		ratio: alphaIn / alphaHeld,
		// α the holders sell to (positive) or buy from (negative) the pool to
		// reach `eqPrice`, and the τ that moves the other way.
		eqAlpha: Math.sqrt(taoIn * alphaIn / eqPrice) - alphaIn,
		eqTao: taoIn - Math.sqrt(taoIn * alphaIn * eqPrice),
		rootProp: n('root_prop'),
		// Yields and simulated price drops, in percent: the projections of
		// schema 2, or the columns of the CSV.
		yieldDay: first(proj('day', 'yield_pct'), n('yield_per_day%')),
		yieldWeek: first(proj('week', 'yield_pct'), n('yield_per_week%')),
		yield4w: first(proj('fourWeeks', 'yield_pct'), n('yield_per_4week%')),
		yieldYear: first(proj('fourWeeks', 'yield_pct') * FOUR_WEEKS_PER_YEAR, n('yield_per_year%')),
		dropDay: first(-proj('day', 'price_chg_pct'), n('price_drop_one_day%')),
		dropWeek: first(-proj('week', 'price_chg_pct'), n('price_drop_one_week%')),
		drop4w: first(-proj('fourWeeks', 'price_chg_pct'), n('price_drop_four_weeks%')),
		netYield4w: first(proj('fourWeeks', 'net_yield_pct'), n('net_yield_per_4week%')),
		minerBurn: first(100 * n('miner_burned'), 100 * n('burnpct') / MINER_SHARE, n('miner_burn')),
		estYield4w: first(n('yield_4wpct'), n('est_yield_per_4week%')),
		// Deregistration.
		ageDays,
		immunityDays: first(n('immune_blocks') * BLOCK_SECONDS / DAY_SECONDS, IMMUNITY_DAYS - ageDays),
		unfavorableDereg: typeof unfavorable === 'boolean' ? unfavorable : ageDays < UNFAVORABLE_DEREG_DAYS,
		// The subnet a new registration would replace is marked, as on the original.
		dereg: n('prune_rank') === 1 ? 'now' : '',
	};
}

/**
 * Build the page model from the parsed JSON, the parsed CSV lines, or both.
 * With both, the JSON decides which subnets exist and the CSV fills in the
 * fields the JSON lacks. Top-level JSON keys other than `time`, `block`,
 * `meta` and `sn<N>` are ignored.
 */
export function normalize(json, csvLines = []) {
	const block = number(own(json, 'block'));
	const meta = own(json, 'meta');
	const network = own(meta, 'network');
	const projected = projections(meta);
	const csvBySn = new Map(csvLines.map((line) => [number(line.sn), line]));

	// Subnet number -> its JSON object. Without a JSON the CSV lines name the subnets.
	const subnets = new Map();
	if (json) {
		for (const [key, fields] of Object.entries(json)) {
			const match = SUBNET_KEY.exec(key);
			if (match && isObject(fields)) subnets.set(Number(match[1]), fields);
		}
	} else {
		for (const sn of csvBySn.keys()) if (Number.isInteger(sn) && sn >= 0) subnets.set(sn, {});
	}

	const rows = [...subnets]
		.map(([sn, fields]) => toRow(sn, { ...csvBySn.get(sn), ...fields }, block, projected))
		.sort((a, b) => a.sn - b.sn);
	const sum = (field) => rows.reduce((total, row) => total + (isNum(row[field]) ? row[field] : 0), 0);

	return {
		block,
		time: number(own(json, 'time')),
		schema: number(own(meta, 'schema')),
		// The scenario behind the yields and price drops; '' when the file names none.
		scenario: projected.scenario,
		rows,
		totals: {
			taoIn: sum('taoIn'),
			taoLocked: sum('taoLocked'),
			// τ per block; only a backend that simulates the chain provides these.
			emission: number(own(network, 'block_emission')),
			// The chain used to sell α for root stakers; now it buys α instead.
			rootSelling: number(own(network, 'root_selling')),
			chainBuys: number(own(network, 'chain_buy')),
			burned: number(own(network, 'burned_tao')),
			lockedIncrease: number(own(network, 'locked_increase')),
		},
	};
}

/**
 * True when the CSV is worth fetching: the JSON is the short one of today,
 * without yields. A schema 2 file holds everything its backend computes.
 */
export const lacksYields = (data) => !(data.schema >= 2) && !data.rows.some((row) => isNum(row.yieldYear));
