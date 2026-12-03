// The view lives in the URL, so a link reproduces it and reload/back/forward work:
//
//   ?sort=<column>d|u   sort order (see sort.js)
//   &sn=<list>          subnet filter (see filter.js)
//   &data=<url>         data file to show instead of the configured one
//   #sn<N>              marked row

/** The view parameters of a page address. */
export function readView(href) {
	const url = new URL(href);
	return {
		sort: url.searchParams.get('sort') ?? '',
		sn: url.searchParams.get('sn') ?? '',
		target: url.hash.slice(1),
	};
}

/** `href` with one query parameter set, or removed when `value` is empty. */
export function withParam(href, name, value) {
	const url = new URL(href);
	if (value) url.searchParams.set(name, value);
	else url.searchParams.delete(name);
	// Keep lists and paths readable in shared links: "sn=1,19,64-70".
	url.search = url.search.replace(/%2C|%2F|%3A/g, decodeURIComponent);
	return url.href;
}

/**
 * The data file to load: `configured`, unless the page address names another
 * one with ?data=. Only files on the page's own origin are accepted there, so
 * a crafted link cannot make the site display someone else's numbers.
 */
export function dataUrl(href, configured) {
	const page = new URL(href);
	const requested = page.searchParams.get('data');
	try {
		const url = new URL(requested ?? '', page);
		if (requested && url.origin === page.origin) return url.href;
	} catch {
		// not a URL: fall through to the configured file
	}
	return new URL(configured, page).href;
}
