// Console reports about the shape of the data (one message per key, see log.js).

import { inferredDeregRules } from './derive.js';

export function reportSchema(log, ds, { missing, unknown }, typeIssues) {
  if (typeof ds.meta.block !== 'number') log.warn('meta:block', 'no numeric "block" in the data; block number unknown');
  else log.clear('meta:block');
  if (missing.length) {
    const list = missing.map((c) => `${c.label} (${(c.src || []).join('|') || 'derived'})`).join(', ');
    log.warn('missing', `${missing.length} column(s) of dtaostats.io have no data and are hidden: ${list}`);
  }
  const inferred = inferredDeregRules(ds.rows);
  if (inferred.length) {
    const fields = inferred.join(', ');
    log.info('dereg', `dereg column: no backend field for ${fields}; using the rules inferred from dtaostats.io (see config.js)`);
  }
  if (unknown.length) {
    log.info('unknown', `${unknown.length} field(s) without a column of their own, offered in the column picker: ${unknown.join(', ')}`);
  }
  for (const [id, sns] of typeIssues) {
    const some = `${sns.slice(0, 5).join(', ')}${sns.length > 5 ? ', ...' : ''}`;
    log.warn(`type:${id}`, `column "${id}" has non-numeric values for ${sns.length} subnet(s) (sn ${some}); shown blank`);
  }
}
