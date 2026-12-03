// Minimal CSV reader (RFC 4180: quoted fields, "" as an escaped quote, LF or CRLF).

/** Parse CSV text into one object per data line, keyed by the header line. */
export function parseCsv(text) {
	const records = [];
	let record = [];
	let field = '';
	let quoted = false;
	const endField = () => { record.push(field); field = ''; };
	const endRecord = () => { endField(); records.push(record); record = []; };

	for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c !== '"') field += c;
			else if (text[i + 1] === '"') { field += '"'; i++; }
			else quoted = false;
		} else if (c === '"' && field === '') quoted = true;
		else if (c === ',') endField();
		else if (c === '\n') endRecord();
		else if (c !== '\r' || text[i + 1] !== '\n') field += c;
	}
	if (field !== '' || record.length > 0) endRecord();

	const [header = [], ...lines] = records;
	return lines
		.filter((line) => line.length > 1 || line[0] !== '')
		.map((line) => Object.fromEntries(header.map((name, i) => [name, line[i] ?? ''])));
}
