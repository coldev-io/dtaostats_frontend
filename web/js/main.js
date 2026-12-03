// Wires the page together: reads the view from the URL, polls the data and
// redraws. Sort and marked row live in the URL only; the filter is typed into
// the prompt, which the URL mirrors.

import config from '../config.js';
import { COLUMNS } from './columns.js';
import { patch, patchRows } from './dom.js';
import { parseFilter } from './filter.js';
import { duration, utcDate } from './format.js';
import { createLoader } from './loader.js';
import { createPoller } from './poller.js';
import { DEFAULT_SORT, parseSort } from './sort.js';
import { layout } from './table.js';
import { dataUrl, readView, withParam } from './urlstate.js';

const element = (id) => document.getElementById(id);
const page = {
	date: element('date'),
	status: element('status'),
	filter: element('filter'),
	head: element('head'),
	rows: element('rows'),
	foot: element('foot'),
	disclaimer: element('disclaimer'),
};
const DISCLAIMER = page.disclaimer.textContent;

const load = createLoader({ dataUrl: dataUrl(location.href, config.dataUrl), csvFallback: config.csvFallback });
let data; // page model of the last successful load
let failure = ''; // why the last load failed, '' when it worked
let warning = ''; // last non-fatal problem reported by the loader

/** Trouble with the data, shown as a shell comment behind the date. */
function statusNote() {
	const notes = [];
	if (failure) notes.push(data ? `refresh failed (${failure})` : failure);
	if (warning) notes.push(warning);
	const age = data ? Date.now() / 1000 - data.time : 0;
	if (config.staleSeconds > 0 && age > config.staleSeconds) notes.push(`stale: ${duration(age)} old`);
	return notes.length > 0 ? `# ${notes.join(', ')}` : '';
}

function render() {
	const view = readView(location.href);
	const filter = parseFilter(page.filter.value);
	const date = data ? utcDate(data.time) : '';
	const note = statusNote();
	page.filter.classList.toggle('problem', !filter.valid);
	page.date.textContent = date;
	page.status.textContent = date && note ? `  ${note}` : note;
	if (!data) return;

	const lines = layout(
		data,
		{ sort: parseSort(view.sort, COLUMNS) ?? parseSort(DEFAULT_SORT, COLUMNS), matches: filter.matches, target: view.target },
		{ align: config.align, taostatsUrl: config.taostatsUrl, sortHref: (sort) => withParam(location.href, 'sort', sort) },
	);
	patch(page.head, lines.header);
	patchRows(page.rows, lines.rows);
	patch(page.foot, lines.footer);
}

const isCsv = (url) => /\.csv$/i.test(new URL(url).pathname);

/** The disclaimer of the original page, pointing at the files actually shown (CSV first, as there). */
function renderDisclaimer(files) {
	const links = [...files.filter(isCsv), ...files.filter((url) => !isCsv(url))].flatMap((url, i) => [
		{ text: `${i > 0 ? ' or ' : ''}the ${isCsv(url) ? 'CSV' : 'JSON'} at ` },
		{ tag: 'a', href: url, text: url },
	]);
	patch(page.disclaimer, [
		{ text: `${DISCLAIMER} For detailed calculations please use the numbers in ` },
		...links,
		{ text: ', as they have more decimals than those presented here.' },
	]);
}

async function refresh() {
	const started = performance.now();
	const first = !data;
	try {
		const result = await load();
		if (result.changed) {
			const took = Math.round(performance.now() - started);
			const names = result.files.map((url) => url.split('/').pop()).join(' + ');
			console.info(`dtaostats: block ${result.data.block}, ${result.data.rows.length} subnets from ${names} in ${took} ms`);
			renderDisclaimer(result.files);
		}
		if (result.warning && result.warning !== warning) console.warn(`dtaostats: ${result.warning}`);
		({ data, warning } = result);
		failure = '';
	} catch (error) {
		if (error.message !== failure) console.warn(`dtaostats: ${error.message}`);
		failure = error.message;
	}
	render();
	// The browser looked for the #sn<N> row before it existed; go there now.
	if (first && data) document.getElementById(readView(location.href).target)?.scrollIntoView();
}

// A header link sorts in place. Modified clicks keep their meaning (new tab, ...).
page.head.addEventListener('click', (event) => {
	const link = event.target.closest('a');
	if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
	event.preventDefault();
	history.pushState(null, '', link.href);
	render();
});

page.filter.value = readView(location.href).sn;
page.filter.addEventListener('input', () => {
	try {
		history.replaceState(null, '', withParam(location.href, 'sn', page.filter.value.trim()));
	} catch {
		// Browsers limit how often a page may rewrite its address. The table
		// follows the prompt regardless and the address catches up later.
	}
	render();
});

addEventListener('hashchange', render);
addEventListener('popstate', () => {
	page.filter.value = readView(location.href).sn;
	render();
});

const poller = createPoller(refresh, config.refreshSeconds, () => document.hidden);
document.addEventListener('visibilitychange', poller.wake);
poller.wake();
