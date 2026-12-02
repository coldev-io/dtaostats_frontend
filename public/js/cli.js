// The command line at the top of the page is its main control. It always
// shows the command that would print the current view, and editing it
// changes the view:
//
//   python tokenomics.py --step 20 [--sort COLUMN] [--reverse] [--table] [| grep TERMS]
//
// Errors read like argparse and bash, so the page stays a terminal.

import { findColumn } from './query.js';

export const PROGRAM = 'python tokenomics.py --step 20';

const sameSort = (a, b) => Boolean(a && b) && a.key === b.key && a.dir === b.dir;

/** The command for a view state; defaults are left out, as in the URL. */
export function formatCommand({ sort, q, view }, defaults) {
  let cmd = PROGRAM;
  if (sort && !sameSort(sort, defaults.sort)) cmd += ` --sort ${sort.key}${sort.dir === 'desc' ? ' --reverse' : ''}`;
  if (view === 'table') cmd += ' --table';
  if (q) cmd += ` | grep ${q}`;
  return cmd;
}

const fail = (error) => ({ error });
const argError = (msg) => fail(`tokenomics.py: error: ${msg}`);

/**
 * Parse an edited command. Returns { state: { sort, q, view }, help } or
 * { error }. `columns` are the columns that have data; a sort column may be
 * named by id, header label or data field, as in the filter.
 */
export function parseCommand(text, columns, defaults) {
  const bar = text.indexOf('|');
  const main = (bar < 0 ? text : text.slice(0, bar)).trim();
  let q = '';
  if (bar >= 0) {
    const pipe = text.slice(bar + 1).trim();
    const m = /^grep(?:\s+([^]*))?$/.exec(pipe);
    if (!m) return fail(`bash: ${pipe.split(/\s+/)[0] || '|'}: command not found`);
    q = (m[1] || '').trim();
  }

  const words = main.split(/\s+/).filter(Boolean);
  if (/^python3?$/.test(words[0])) words.shift();
  if (/^(\.\/)?tokenomics\.py$/.test(words[0])) words.shift();
  else if (words.length && !words[0].startsWith('-')) return fail(`bash: ${words[0]}: command not found`);

  let sortKey = null;
  let reverse = false;
  let view = 'text';
  let help = false;
  const unknown = [];
  for (let i = 0; i < words.length; i++) {
    const eq = words[i].startsWith('--') ? words[i].indexOf('=') : -1;
    const flag = eq > 0 ? words[i].slice(0, eq) : words[i];
    const value = () => (eq > 0 ? words[i].slice(eq + 1) : words[++i]);
    if (flag === '-h' || flag === '--help') help = true;
    else if (flag === '--step') {
      const v = value();
      if (!/^\d+$/.test(v || '')) return argError(`argument --step: invalid int value: '${v || ''}'`);
    } else if (flag === '--sort') {
      const v = value();
      if (!v) return argError('argument --sort: expected one argument');
      const col = findColumn(columns, v);
      if (!col) return argError(`argument --sort: invalid choice: '${v}'`);
      sortKey = col.id;
    } else if (flag === '--reverse') reverse = true;
    else if (flag === '--table') view = 'table';
    else if (flag === '--text') view = 'text';
    else unknown.push(words[i]);
  }
  if (unknown.length) return argError(`unrecognized arguments: ${unknown.join(' ')}`);

  let sort = defaults.sort;
  if (sortKey) sort = { key: sortKey, dir: reverse ? 'desc' : 'asc' };
  else if (reverse) sort = { key: defaults.sort.key, dir: defaults.sort.dir === 'asc' ? 'desc' : 'asc' };
  return { state: { sort, q, view }, help };
}
