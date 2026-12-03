#!/usr/bin/env node
// Print the table for a snapshot as plain text, exactly as the page lays it out.
// Useful for diffing against the original site or another renderer.
//
//   node tools/render-text.js sample/dtaostats.json sample/dtaostats.csv
//   node tools/render-text.js sample/dtaostats.json --sort priced --sn 1-20 --no-align

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { COLUMNS } from '../web/js/columns.js';
import { parseCsv } from '../web/js/csv.js';
import { parseFilter } from '../web/js/filter.js';
import { normalize } from '../web/js/normalize.js';
import { DEFAULT_SORT, parseSort } from '../web/js/sort.js';
import { layout, lineText } from '../web/js/table.js';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		sort: { type: 'string', default: DEFAULT_SORT },
		sn: { type: 'string', default: '' },
		'no-align': { type: 'boolean', default: false },
	},
});

const jsonPath = positionals.find((path) => !path.endsWith('.csv'));
const csvPath = positionals.find((path) => path.endsWith('.csv'));
const sort = parseSort(values.sort, COLUMNS);
if ((!jsonPath && !csvPath) || !sort) {
	console.error('usage: render-text.js [dtaostats.json] [dtaostats.csv] [--sort <column>d|u] [--sn <list>] [--no-align]');
	process.exit(2);
}

const data = normalize(
	jsonPath ? JSON.parse(readFileSync(jsonPath, 'utf8')) : null,
	csvPath ? parseCsv(readFileSync(csvPath, 'utf8')) : [],
);
const page = layout(
	data,
	{ sort, matches: parseFilter(values.sn).matches, target: '' },
	{ align: !values['no-align'], taostatsUrl: '', sortHref: () => '' },
);
console.log([page.header, ...page.rows.map((row) => row.parts), page.footer].map(lineText).join('\n'));
