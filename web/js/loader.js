// Fetches the data files and turns them into the page model.

import { parseCsv } from './csv.js';
import { lacksYields, normalize } from './normalize.js';

const TIMEOUT_MS = 10000;

const fileName = (url) => new URL(url).pathname.split('/').pop();

async function fetchText(url, fetchFn) {
	let response;
	try {
		// 'no-cache' revalidates with the server on every poll: an unchanged
		// file costs a 304 without a body.
		response = await fetchFn(url, { cache: 'no-cache', signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (response.ok) return await response.text();
	} catch (error) {
		throw new Error(`${fileName(url)}: ${error.name === 'TimeoutError' ? 'timed out' : 'not reachable'}`);
	}
	throw new Error(`${fileName(url)}: HTTP ${response.status}`);
}

function parseJson(text, url) {
	try {
		const json = JSON.parse(text);
		if (json !== null && typeof json === 'object' && !Array.isArray(json)) return json;
	} catch {
		// reported below
	}
	throw new Error(`${fileName(url)}: not a JSON object`);
}

/**
 * Returns `load()`, which resolves to
 *
 *   data     the page model (see normalize.js)
 *   files    URLs of the files the model was built from
 *   changed  false when the files are identical to those of the previous call
 *   warning  why the CSV could not be used, '' otherwise
 *
 * and rejects with a one-line message when the main file cannot be used.
 * `dataUrl` is a JSON file, or a CSV file to show the CSV alone. With
 * `csvFallback`, a JSON without yields is completed from the CSV of the same
 * name next to it (dtaostats.json -> dtaostats.csv).
 */
export function createLoader({ dataUrl, csvFallback }, fetchFn = fetch) {
	const csvOnly = /\.csv$/i.test(new URL(dataUrl).pathname);
	const csvUrl = dataUrl.replace(/\.json(?=$|[?#])/i, '.csv');
	let previous = '';

	return async function load() {
		const mainText = await fetchText(dataUrl, fetchFn);
		const json = csvOnly ? null : parseJson(mainText, dataUrl);
		let data = normalize(json, csvOnly ? parseCsv(mainText) : []);
		let csvText = '';
		let warning = '';

		if (json && csvFallback && csvUrl !== dataUrl && lacksYields(data)) {
			try {
				csvText = await fetchText(csvUrl, fetchFn);
				data = normalize(json, parseCsv(csvText));
			} catch (error) {
				warning = `${error.message}; yields and price drops stay blank`;
			}
		}

		const fingerprint = `${mainText}\n${csvText}`;
		const changed = fingerprint !== previous;
		previous = fingerprint;
		return { data, files: csvText ? [dataUrl, csvUrl] : [dataUrl], changed, warning };
	};
}
