// The view (sort, grep, pins, layout) and its two spellings: the URL and the command line.
import { DEFAULT_VIEW } from './render.js';

/** /priced.html and ?sort=price&dir=d both select a sort; grep, pin and narrow are query flags. */
export function viewFromUrl(loc, phone = false) {
  const q = new URLSearchParams(loc.search);
  const page = /\/([a-z_0-9]+)([du])\.html$/.exec(loc.pathname);
  const dir = q.get('dir') ?? page?.[2];
  return {
    sort: q.get('sort') ?? page?.[1] ?? DEFAULT_VIEW.sort,          // app.js resets unknown keys
    dir: dir === 'd' || dir === 'u' ? dir : DEFAULT_VIEW.dir,
    grep: q.get('grep') ?? '',
    pins: (q.get('pin') ?? '').split(',').filter(Boolean).map(Number).filter(Number.isInteger),
    narrow: q.has('narrow') ? q.get('narrow') !== '0' : phone,
  };
}

/** Query string for links and history: everything but the sort, which lives in the path. */
export function queryOf(view, phone = false) {
  const q = new URLSearchParams();
  if (view.grep) q.set('grep', view.grep);
  if (view.pins.length) q.set('pin', view.pins.join(','));
  if (view.narrow !== phone) q.set('narrow', view.narrow ? '1' : '0');
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** The permalink of a view, in the live site's URL scheme. */
export function urlOf(view, phone = false) {
  const isDefault = view.sort === DEFAULT_VIEW.sort && view.dir === DEFAULT_VIEW.dir;
  return `${isDefault ? '/' : `/${view.sort}${view.dir}.html`}${queryOf(view, phone)}`;
}
