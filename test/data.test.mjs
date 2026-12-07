import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize, sorted, format, csv} from '../public/data.js';

test('legacy yield and burn units remain unchanged; metadata is excluded', () => {
  const rows = normalize({time:1, block:2, _meta:{}, sn72:{price:.002, yield_4wpct:3, burnpct:.41}});
  assert.equal(rows.length, 1); assert.equal(rows[0].trading_price,.002);
  assert.equal(format(rows[0].burnpct,'fraction'),'41.0%'); assert.equal(format(rows[0].yield_4wpct,'percent'),'+3.00%');
});
test('missing metrics sort last in both directions and remain empty in CSV', () => {
  const rows=normalize({sn1:{},sn2:{tao_in:3},sn3:{tao_in:1}});
  assert.deepEqual(sorted(rows,'tao_in',1).map(r=>r.sn),[3,2,1]);
  assert.deepEqual(sorted(rows,'tao_in',-1).map(r=>r.sn),[2,3,1]);
  assert.equal(format(null,'percent'),'—'); assert.ok(!csv(rows).includes('null'));
});
test('runtime forecasts and nonfinite fields are handled safely', () => {
  const [row]=normalize({sn72:{tao_in:Infinity,forecast:{price:.1,staking_yield_pct:2,total_return_pct:-3}}});
  assert.equal(row.tao_in,null); assert.equal(row.forecast_price,.1); assert.equal(row.total_return_pct,-3);
  assert.throws(()=>normalize({sn1:'<script>'})); assert.throws(()=>normalize([]));
});
