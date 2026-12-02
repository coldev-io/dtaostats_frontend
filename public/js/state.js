// View state that outlives a render: the URL (sort, filter, columns, table or text view),
// the default column presets, and the pinned subnets in localStorage.

import { legacySort } from './columns.js';
import { decodeState, encodeState } from './query.js';

export const PIN_KEY = 'dtaostats.pinned';
const COMPACT = ['sn', 'price', 'mprice', 'dereg', 'tao_in', 'apy', 'net_yield', 'est_yield'];

export function loadPins(storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage.getItem(PIN_KEY) || '[]');
    return new Set(Array.isArray(v) ? v.filter(Number.isInteger) : []);
  } catch { return new Set(); }
}

export function savePins(pins, storage = globalThis.localStorage) {
  try { storage.setItem(PIN_KEY, JSON.stringify([...pins])); } catch { /* private mode */ }
}

/** Columns hidden by a preset: classic = the dtaostats.io page, compact = phones, all. */
export function presetHidden(columns, name) {
  if (name === 'all') return [];
  const keep = name === 'compact' ? (c) => COMPACT.includes(c.id) : (c) => c.group === 'classic';
  return columns.filter((c) => !keep(c)).map((c) => c.id);
}

/**
 * The default view is the dtaostats.io page (compact on phones); added and
 * unknown fields are one click away in the column picker.
 */
export const defaultHidden = (columns, narrow) => presetHidden(columns, narrow ? 'compact' : 'classic');

/**
 * Defaults for this dataset and the state the page opens with, from the
 * query string or the legacy page name. Returns { defaults, state, warnings }.
 */
export function initialState(columns, cfg, { search, pathname }, narrow) {
  const avail = (k) => columns.some((c) => c.id === k && c.available);
  const defaults = {
    sort: cfg.defaultSort.find((s) => avail(s.key)) || { key: 'sn', dir: 'asc' },
    hide: defaultHidden(columns, narrow),
  };
  const warnings = [];
  const fromUrl = decodeState(search, legacySort(pathname));
  if (fromUrl.sort && !avail(fromUrl.sort.key)) {
    warnings.push(`sort column "${fromUrl.sort.key}" from the URL has no data; using the default sort`);
    fromUrl.sort = null;
  }
  const state = { sort: fromUrl.sort || defaults.sort, q: fromUrl.q, hide: fromUrl.hide ?? defaults.hide, view: fromUrl.view };
  return { defaults, state, warnings };
}

/** The page URL for a state (legacy page names collapse to the directory). */
export function urlFor(state, defaults, { pathname, hash }) {
  return `${pathname.replace(/[^/]*$/, '')}${encodeState(state, defaults)}${hash}`;
}
