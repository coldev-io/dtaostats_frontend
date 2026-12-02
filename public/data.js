export const columns = [
  ['sn', 'SN', 'Subnet number.', 'integer', ['overview','liquidity','forecast']],
  ['trading_price', 'Price', 'Current pool trading price in milli-TAO per alpha.', 'price', ['overview','forecast']],
  ['moving_price', 'EMA price', 'Moving average price used in emission allocation. Unavailable in the legacy JSON.', 'price', ['overview']],
  ['low_price', 'Full-dump price', 'Modeled spot price after all held alpha is sold. Pool assumptions depend on the data producer.', 'price', ['overview','liquidity']],
  ['tao_in', 'TAO in', 'TAO reserve in the pool.', 'number', ['overview','liquidity']],
  ['alpha_in', 'Alpha in', 'Alpha reserve in the pool.', 'number', ['liquidity']],
  ['alpha_held', 'Alpha held', 'Circulating alpha outside the pool, including protocol holdings as defined by the producer.', 'number', ['liquidity']],
  ['alpha_burned', 'Alpha burned', 'Cumulative alpha burned, distinct from recycling.', 'number', ['liquidity']],
  ['alpha_ratio', 'In / held', 'Ratio of pool alpha to alpha held outside the pool.', 'ratio', ['liquidity']],
  ['tao_locked', 'TAO remaining', 'Modeled TAO remaining in the pool after holders sell all held alpha.', 'number', ['overview','liquidity']],
  ['liq_price', 'Dissolution ratio', 'TAO reserve divided by alpha held. This is a ratio, not a guarantee of liquidation proceeds.', 'price', ['liquidity']],
  ['root_prop', 'Root proportion', 'Weighted root TAO divided by weighted root TAO plus this subnet’s alpha issuance.', 'fraction', ['overview']],
  ['burnpct', 'Withheld share', 'Share of total alpha emission withheld through miner incentives. Legacy field; a fraction, not a 0–100 percentage.', 'fraction', ['overview']],
  ['yield_4wpct', '4w est. return', 'Estimated four-week total return including staking and price changes under the stated scenario.', 'percent', ['overview','forecast']],
  ['forecast_price', 'Forecast price', 'Spot price at the end of the producer’s forecast horizon.', 'price', ['forecast']],
  ['staking_yield_pct', 'Staking yield', 'Representative alpha validator stake growth before validator take, over the displayed forecast horizon.', 'percent', ['forecast']],
  ['total_return_pct', 'Total return', 'Combined forecast price change and representative stake growth, over the displayed horizon.', 'percent', ['forecast']],
  ['quote_weight', 'TAO weight', 'Balancer pool quote reserve weight. This is different from the root TAO stake weight.', 'fraction', ['liquidity']],
];

export function normalize(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Expected a dtaostats JSON object.');
  const rows = [];
  for (const [key, value] of Object.entries(data)) {
    if (!/^sn\d+$/.test(key)) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Invalid row: ${key}`);
    const row = {sn: Number(key.slice(2))};
    if (!Number.isSafeInteger(row.sn) || row.sn < 1 || row.sn > 65535) throw new Error('Invalid subnet number.');
    for (const [field] of columns) {
      if (field === 'sn') continue;
      const v = value[field];
      row[field] = typeof v === 'number' && Number.isFinite(v) ? v : null;
    }
    row.trading_price ??= typeof value.price === 'number' && Number.isFinite(value.price) ? value.price : null;
    const forecast = value.forecast || {};
    for (const [dest, src] of [['forecast_price','price'],['staking_yield_pct','staking_yield_pct'],['total_return_pct','total_return_pct']]) {
      row[dest] = typeof forecast[src] === 'number' && Number.isFinite(forecast[src]) ? forecast[src] : null;
    }
    rows.push(row);
  }
  if (!rows.length) throw new Error('The JSON has no subnet rows (sn1, sn2, …).');
  return rows;
}

export function sorted(rows, field, direction) {
  return [...rows].sort((a,b) => {
    const x = a[field], y = b[field];
    if (x == null) return y == null ? a.sn - b.sn : 1;
    if (y == null) return -1;
    return (x - y) * direction || a.sn - b.sn;
  });
}

export function csv(rows) {
  const fields = columns.map(c => c[0]);
  return [fields.join(','), ...rows.map(row => fields.map(f => row[f] ?? '').join(','))].join('\n') + '\n';
}

export function format(value, kind) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (kind === 'integer') return String(value);
  if (kind === 'fraction') return `${(value * 100).toFixed(1)}%`;
  if (kind === 'percent') return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
  if (kind === 'price') return (value * 1000).toLocaleString('en-US', {minimumFractionDigits:3, maximumFractionDigits:3});
  if (kind === 'ratio') return value.toFixed(2);
  return value.toLocaleString('en-US', {maximumFractionDigits:1});
}
