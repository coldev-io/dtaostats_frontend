// Runtime settings. Paths are relative to the page; in the docker setup
// nginx serves /data/ from a local directory and falls back to the upstream
// site (see nginx/templates/default.conf.template).
export default {
  jsonUrl: 'data/dtaostats.json',
  // Only read for legacy data (schema 2 JSON is self-contained).
  csvUrl: 'data/dtaostats.csv',
  // How often to look for new data. Requests are conditional (ETag), so an
  // unchanged file costs a 304.
  refreshSeconds: 60,
  // Data older than this is flagged as stale in the status line.
  staleAfterSeconds: 15 * 60,
};
