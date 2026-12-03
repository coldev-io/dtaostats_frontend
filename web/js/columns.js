// The table, one entry per column, left to right. Add or change a column here.
//
//   key    name of the column; with `d` or `u` appended it names a sort
//          (the same names as the old pages: priced.html, tao_inu.html, ...)
//   gap    spaces printed before the label in the header line
//   label  header text
//   tail   text printed right after the label, outside the link
//   title  tooltip of the header link (only sortable columns have one);
//          a function of the page model where it depends on the data
//   width  cells the column occupies; a wider value pushes the line out,
//          or widens the whole column when `align` is on
//   sort   value the column sorts by
//   desc   true when the column's own order is high to low
//   hide   rows left out while the table is sorted by this column
//   cell   the column's text for one row, as a list of parts:
//          { text } or { tag: 'a' | 'u', text, href, title, cls }
//
// Widths and number formats reproduce dtaostats.io. A separator that belongs
// to two columns (the "=" in "1.8 mτ/α=13.5%", the "/" in "3083.3/372.1") sits
// at the end of the left one, so padding a cell on its left never splits a pair.

import { isNum, num } from './format.js';

const K = 1000; // prices are shown in mτ/α, α amounts in kα
const UNIT = ' mτ/α';

// A subnet younger than this many days is marked "+", unless it gets the skull.
const TAKEOVER_DAYS = 365;

const text = (value) => ({ text: value });

/** Text with a tooltip; plain text when the tooltip quotes a missing number. */
const tip = (value, numbers, title) => (numbers.every(isNum) ? { tag: 'u', text: value, title: title() } : text(value));

function marker(r) {
	if (r.unfavorableDereg) {
		const status = r.immunityDays > 0 ? `${r.immunityDays.toFixed(1)} days of immunity left` : 'not immune';
		return [{ tag: 'u', cls: 'wide', text: '💀', title: `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (${status})` }];
	}
	if (!isNum(r.ageDays) || r.ageDays >= TAKEOVER_DAYS) return [text('  ')];
	return [{ tag: 'u', text: '+', title: `${r.ageDays.toFixed(1)} days old, not ready for takeover` }, text(' ')];
}

function price(r, ctx) {
	if (!isNum(r.tradingPrice)) return [text(' '.repeat(10))];
	return [{
		tag: 'a',
		href: `${ctx.taostatsUrl}${r.sn}/chart`,
		title: isNum(r.mcap) ? `mcap: ${(r.mcap / K).toFixed(1)}kτ` : undefined,
		text: num(r.tradingPrice * K, 5, 3, '', UNIT),
	}];
}

/** "3.94:1.00" when the pool holds more α than the holders, "1.00:1.96" when it holds less. */
function poolRatio(r) {
	if (!isNum(r.ratio) || r.ratio <= 0) return ' '.repeat(9);
	return r.ratio >= 1 ? `${r.ratio.toFixed(2)}:1.00` : `1.00:${(1 / r.ratio).toFixed(2)}`;
}

const burnedTitle = (r) => () => `${r.alphaOut.toFixed(0)} α out - ${r.alphaHeld.toFixed(0)} α held = ${r.alphaBurned.toFixed(0)} α burned`;
const burnedNumbers = (r) => [r.alphaOut, r.alphaHeld, r.alphaBurned];

const liquidationTitle = (r) => () => `${r.eqAlpha >= 0 ? 'selling' : 'buying'} ${(Math.abs(r.eqAlpha) / K).toFixed(1)} kα`
	+ ` for ${Math.abs(r.eqTao).toFixed(1)} τ would lead to equilibrium between price and liquidation price`
	+ ` at ${(r.eqPrice * K).toFixed(2)}${UNIT}`;
const liquidationNumbers = (r) => [r.eqAlpha, r.eqTao, r.eqPrice];

const yieldTitle = (period, name) => () => `${period}; ${name} percentage yield of α`;

export const COLUMNS = [
	{
		key: 'sn', gap: 1, label: 'SN', title: 'subnet number', width: 3,
		sort: (r) => r.sn,
		cell: (r) => [{ tag: 'a', href: `#sn${r.sn}`, text: String(r.sn).padStart(3) }],
	},
	{
		key: 'mark', gap: 0, label: '', width: 2,
		cell: marker,
	},
	{
		key: 'price', gap: 4, label: 'tr.price', title: 'current price: alpha_sqrt', width: 10,
		sort: (r) => r.tradingPrice,
		cell: price,
	},
	{
		key: 'mprice', gap: 4, label: 'm.price', title: 'moving average price used for dereg order', width: 12,
		sort: (r) => r.movingPrice,
		// The dereg order lists only subnets that can be deregistered, as on the original.
		hide: (r) => r.immunityDays > 0,
		cell: (r) => [text(num(r.movingPrice * K, 6, 3, ' ', UNIT))],
	},
	{
		key: 'dereg', gap: 2, label: 'dereg', width: 5,
		cell: (r) => [text(` ${r.dereg.padStart(3)} `)],
	},
	{
		key: 'low_price', gap: 2, label: 'low price', width: 12,
		title: 'lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α',
		sort: (r) => r.lowPrice,
		cell: (r) => [text(num(r.lowPrice * K, 6, 1, '', `${UNIT}=`))],
	},
	{
		key: 'low_ratio', gap: 1, label: 'low%', width: 5,
		title: 'lowest price as percentage of current price: τ_locked/(α_in+α_held)/τ_in*α_in - the maximum price drop on full dump of α held',
		sort: (r) => r.lowRatio,
		cell: (r) => [text(num(r.lowRatio, 4, 1, '', '%'))],
	},
	{
		key: 'eqprice', gap: 3, label: 'eqpr', title: 'price at equilibrium', width: 9,
		sort: (r) => r.eqPrice,
		cell: (r) => [text(num(r.eqPrice * K, 8, 4, ' '))],
	},
	{
		key: 'tao_in', gap: 7, label: 'τ in', title: 'τ in the LP', width: 9, desc: true,
		sort: (r) => r.taoIn,
		cell: (r) => [text(num(r.taoIn, 8, 1, ' '))],
	},
	{
		key: 'alpha_in', gap: 4, label: 'kαin', title: 'α in the LP, per 1000', width: 8,
		sort: (r) => r.alphaIn,
		cell: (r) => [text(num(r.alphaIn / K, 7, 1, ' '))],
	},
	{
		key: 'alpha_held', gap: 2, label: 'kαheld', tail: '/', width: 9,
		title: 'α held by holders, per 1000; equal to α_out-α_burned, INCLUDES protocol alpha',
		sort: (r) => r.alphaHeld,
		cell: (r) => [text(num(r.alphaHeld / K, 7, 1, ' ', r.alphaProtocol > 0 ? '/' : ' '))],
	},
	{
		key: 'prot', gap: 0, label: 'prot', width: 4,
		cell: (r) => [text(num(r.alphaProtocol > 0 ? r.alphaProtocol / K : NaN, 4, 1))],
	},
	{
		key: 'alpha_burned', gap: 1, label: 'kαbrnd', width: 8,
		title: 'the amount of α burned (SubnetAlphaOut minus sum(holdings))',
		sort: (r) => r.alphaBurned,
		cell: (r) => [text(' '), tip(num(r.alphaBurned / K, 6, 1, '', '='), burnedNumbers(r), burnedTitle(r))],
	},
	{
		key: 'bratio', gap: 1, label: 'burn%', title: 'the amount of α burned as percentage of α out', width: 5,
		sort: (r) => r.burnedRatio,
		cell: (r) => [tip(num(r.burnedRatio, 4, 1, '', '%'), burnedNumbers(r), burnedTitle(r))],
	},
	{
		key: 'ratio', gap: 1, label: 'αin:αheld', title: 'the ratio between α in and α held', width: 10, desc: true,
		sort: (r) => r.ratio,
		cell: (r) => [text(` ${poolRatio(r)}`)],
	},
	{
		key: 'tao_locked', gap: 3, label: 'τlocked', width: 10,
		title: 'the amount of τ locked in the pool; what remains in the LP if all holders sell their α',
		sort: (r) => r.taoLocked,
		cell: (r) => [text(num(r.taoLocked, 10, 1))],
	},
	{
		key: 'dereg_excess', gap: 4, label: 'τde', title: 'dereg excess in τ', width: 7,
		sort: (r) => r.deregExcess,
		cell: (r) => [text(num(r.deregExcess, 7, 1))],
	},
	{
		key: 'liq_price', gap: 2, label: 'liq price', width: 13,
		title: 'liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved',
		sort: (r) => r.liqPrice,
		cell: (r) => [text(' '), tip(num(r.liqPrice * K, 6, 2, '', `${UNIT}=`), liquidationNumbers(r), liquidationTitle(r))],
	},
	{
		key: 'liq_ratio', gap: 3, label: 'ratio', title: 'liquidation price : current price', width: 6, desc: true,
		sort: (r) => r.liqRatio,
		cell: (r) => [tip(num(r.liqRatio, 5, 1, '', '%'), liquidationNumbers(r), liquidationTitle(r))],
	},
	{
		key: 'root_prop', gap: 1, label: 'prop', title: 'root proportion for this subnet', width: 6,
		sort: (r) => r.rootProp,
		cell: (r) => [text(num(r.rootProp, 5, 3, ' '))],
	},
	{
		key: 'apy', gap: 2, label: 'DPY  WPY   FPY  APY', width: 23,
		title: 'APY in α (day, week, 4-week, year); ignores α depreciation due to root sell pressure!',
		sort: (r) => r.yieldYear,
		cell: (r) => [
			text(' '),
			tip(num(r.yieldDay, 3, 1, '', '%'), [r.yieldDay], yieldTitle('DPY', 'daily')),
			tip(num(r.yieldWeek, 4, 1, '', '%'), [r.yieldWeek], yieldTitle('WPY', 'weekly')),
			tip(num(r.yield4w, 5, 1, '', '%'), [r.yield4w], yieldTitle('FPY', '4-weekly')),
			tip(num(r.yieldYear, 6, 1, '', '%'), [r.yieldYear], yieldTitle('APY', 'annual')),
		],
	},
	{
		key: 'price_drop', gap: 3, label: 'd/w/4w pricedrop', width: 18,
		// The original simulated root selling. A file with scenarios says what its figures assume.
		title: (data) => (data.scenario
			? `simulated price drop in 1, 7 and 28 days (scenario: ${data.scenario}); negative when the price rises`
			: 'simulated price drop due to root selling in 1, 7 and 28 days'),
		sort: (r) => r.dropWeek,
		cell: (r) => [text(num(r.dropDay, 5, 1, '', '%') + num(r.dropWeek, 5, 1, '', '%') + num(r.drop4w, 5, 1, '', '%'))],
	},
	{
		key: 'net_yield', gap: 2, label: '4w yld', width: 7,
		title: 'combined result of 4 week yield and price drop, excludes other sell pressure',
		sort: (r) => r.netYield4w,
		cell: (r) => [text(num(r.netYield4w, 5, 1, ' ', '%'))],
	},
	{
		key: 'miner_burn', gap: 2, label: 'burn%', title: 'miner burn %', width: 7,
		sort: (r) => r.minerBurn,
		cell: (r) => [text(num(r.minerBurn, 5, 1, ' ', '%'))],
	},
	{
		key: 'est_yield', gap: 1, label: '4w est', tail: ' ', width: 7,
		title: 'combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)',
		sort: (r) => r.estYield4w,
		cell: (r) => [text(num(r.estYield4w, 5, 1, ' ', '%'))],
	},
];
