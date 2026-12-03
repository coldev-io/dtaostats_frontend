// Site settings. Edit and reload the page; there is nothing to rebuild.
export default {
	// The JSON written by the backend. Relative paths are relative to the page.
	// A page address with ?data=<path> shows another file of the same site instead.
	dataUrl: 'dtaostats.json',

	// Today's dtaostats.json carries no yields or price drops. While that is so,
	// read them from the CSV of the same name next to it (dtaostats.csv).
	csvFallback: true,

	// Seconds between checks for new data; 0 loads once.
	refreshSeconds: 12,

	// Data older than this many seconds is flagged on the date line; 0 never flags.
	staleSeconds: 900,

	// A price links to <taostatsUrl><subnet>/chart.
	taostatsUrl: 'https://taostats.io/subnets/',

	// true widens a column when a value does not fit, so every row lines up.
	// false keeps the fixed widths of the original page, which lets long values
	// (prices from 10 mτ/α, protocol alpha from 100 kα) push the rest of a row right.
	align: true,
};
