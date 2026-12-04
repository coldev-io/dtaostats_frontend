// Site configuration. Override by mounting your own config.js (see README).
window.DTAOSTATS_CONFIG = {
  // Data sources, relative to the page. The JSON is the reference: it carries the
  // block number and its values take precedence. The CSV adds the columns the JSON
  // does not have (yields, price drops, registration block, ...). Set either to
  // null to skip it.
  json: 'dtaostats.json',
  csv: 'dtaostats.csv',

  // Poll the JSON this often (seconds) and re-render when the block changes. 0 disables.
  refresh: 30,

  // Mark the data as stale when it is older than this (seconds).
  stale: 900,

  // Chain constants used when the data does not provide them.
  blocksPerDay: 7200,
  networkImmunityPeriod: 432000,        // SubtensorModule::NetworkImmunityPeriod
  taoInRefundDeploymentBlock: 8334450,  // SubtensorModule::TaoInRefundDeploymentBlock
  takeoverAge: 2629800,                 // ONE_YEAR (blocks) before a subnet owner can be replaced

  // Links on the price column.
  chartUrl: 'https://taostats.io/subnets/{sn}/chart',
};
