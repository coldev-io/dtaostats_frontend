// Runtime configuration. Defaults below; any key can be overridden by a
// `config.json` next to index.html (docker-compose generates it from
// environment variables, see nginx/default.conf.template).

export const DEFAULTS = Object.freeze({
  // Data files, in order of precedence when both carry the same field. The JSON
  // has block/time, the CSV adds the remaining columns of the reference page.
  sources: ['dtaostats.json', 'dtaostats.csv'],
  refreshSeconds: 60, // 0 disables auto-refresh; the backend updates about every 2 minutes
  staleSeconds: 600, // data older than this is flagged in red
  chartUrl: 'https://taostats.io/subnets/{sn}/chart',
  defaultSort: [{ key: 'est_yield', dir: 'desc' }, { key: 'net_yield', dir: 'desc' }, { key: 'sn', dir: 'asc' }],
  // chain constants used to derive the dereg column from `registered_at`
  blockSeconds: 12,
  immunityBlocks: 432000, // NetworkImmunityPeriod: 60 days
  takeoverDays: 365,
  unfavorableFromBlock: 8400000,
  movingPriceKeys: ['moving_price', 'subnet_moving_price', 'm_price', 'mprice', 'ema_price'],
  promptHost: 'dtaostats.io', // host in the prompt lines; empty = the host the page is served from
});

/** Merge user config over defaults, keeping only known keys of a matching type. */
export function mergeConfig(user, warn = () => {}) {
  const cfg = { ...DEFAULTS };
  if (!user || typeof user !== 'object') return cfg;
  for (const [k, v] of Object.entries(user)) {
    if (!(k in DEFAULTS)) { warn(`config.json: unknown key "${k}" ignored`); continue; }
    const want = Array.isArray(DEFAULTS[k]) ? 'array' : typeof DEFAULTS[k];
    const got = Array.isArray(v) ? 'array' : typeof v;
    if (want !== got) { warn(`config.json: "${k}" should be ${want}, got ${got}; using default`); continue; }
    cfg[k] = v;
  }
  return cfg;
}

export async function loadConfig(warn) {
  try {
    const res = await fetch('config.json', { cache: 'no-cache' });
    if (!res.ok) return mergeConfig(null); // optional file
    return mergeConfig(await res.json(), warn);
  } catch (e) {
    warn(`config.json unreadable (${e.message}); using defaults`);
    return mergeConfig(null);
  }
}
