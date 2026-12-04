// The command line at the bottom of the page. `run` is pure: it takes the
// typed line and the current settings and returns the new settings, the
// lines to print and what the page should do next.

import { COLUMNS, BY_KEY, DEFAULT_VIEW, pageName } from './columns.js';
import { makeFilter } from './filter.js';

export const HELP = [
  'commands:',
  '  sort [COLUMN [asc|desc]]   order the lines; no COLUMN lists the columns',
  '  grep [PATTERN]             keep lines matching PATTERN: subnets (1 19 64, 120-133, sn72)',
  '                             or a regular expression (💀, now); no PATTERN shows all',
  '  stat                       block, age and source of the data',
  '  watch [SECONDS|off]        check for new data every SECONDS (now: see stat)',
  '  refresh                    check for new data now',
  '  ls                         the pre-sorted pages',
  '  clear                      default order, no grep, clear this screen',
  'keys: / grep, Esc clear grep, click a header to sort, click a subnet number to mark it',
];

const MIN_WATCH = 10;

/**
 * state: {view: {key, suffix}, grep: string, watch: seconds (0 = off)}
 * info: () => lines for `stat`
 * Returns {state, out: [text lines], refresh: bool, clear: bool}
 */
export function run(line, state, info = () => []) {
  const [cmd = '', ...args] = line.trim().split(/\s+/);
  const rest = line.trim().slice(cmd.length).trim();
  const res = { state: { ...state }, out: [], refresh: false, clear: false };
  switch (cmd) {
    case '':
      break;
    case 'help':
    case '?':
      res.out = HELP;
      break;
    case 'sort': {
      if (!args.length) {
        res.out = ['columns: ' + COLUMNS.map((c) => c.key).join(' ')];
        break;
      }
      const key = args[0].replace(/[du]\.html$/, '');
      const col = BY_KEY.get(key);
      if (!col) { res.out = [`sort: ${args[0]}: no such column (try: sort)`]; break; }
      const dir = args[1] || (col.first === 'desc' ? 'desc' : 'asc');
      if (dir !== 'asc' && dir !== 'desc') { res.out = [`sort: ${dir}: say asc or desc`]; break; }
      const desc = dir === 'desc';
      res.state.view = { key, suffix: desc === (col.first === 'desc') ? 'd' : 'u' };
      break;
    }
    case 'grep':
      try {
        makeFilter(rest);
        res.state.grep = rest;
      } catch (e) {
        res.out = [`grep: ${e.message}`];
      }
      break;
    case 'watch':
      if (!args.length) res.out = [state.watch ? `watching every ${state.watch} s` : 'not watching'];
      else if (args[0] === 'off' || args[0] === '0') res.state.watch = 0;
      else if (Number(args[0]) >= MIN_WATCH) res.state.watch = Math.round(Number(args[0]));
      else res.out = [`watch: give seconds (${MIN_WATCH} or more) or off`];
      break;
    case 'refresh':
      res.refresh = true;
      break;
    case 'stat':
      res.out = info();
      break;
    case 'ls':
      res.out = [COLUMNS.flatMap((c) => [pageName({ key: c.key, suffix: 'd' }), pageName({ key: c.key, suffix: 'u' })]).join('  ')];
      break;
    case 'clear':
      res.state.view = { ...DEFAULT_VIEW };
      res.state.grep = '';
      res.clear = true;
      break;
    default:
      res.out = [`bash: ${cmd}: command not found (try: help)`];
  }
  return res;
}
