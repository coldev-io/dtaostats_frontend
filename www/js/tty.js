// The command line at the bottom of the page. `run` is pure: it takes the
// typed line and the current settings and returns the new settings, the
// lines to print and what the page should do next.

import { COLUMNS, GROUPS, BY_KEY, DEFAULT_VIEW, pageName } from './columns.js';
import { makeFilter } from './filter.js';

export const HELP = [
  'commands:',
  '  sort [COLUMN [asc|desc]]   order the lines; no COLUMN lists the columns',
  '  grep [PATTERN]             keep lines matching PATTERN: subnets (1 19 64, 120-133, sn72)',
  '                             or a regular expression (💀, now); no PATTERN shows all',
  '  show SN                    everything about one subnet, full precision',
  '  cols [all | GROUP... | +GROUP -GROUP...]   choose the columns; no GROUP lists them',
  '  pin SN...  /  unpin [SN...]   keep subnets at the top',
  '  stat                       block, age and source of the data',
  '  watch [SECONDS|off]        check for new data every SECONDS',
  '  refresh                    check for new data now',
  '  ls                         the pre-sorted pages',
  '  clear                      default view: order, grep, columns, pins; clear this screen',
  'keys (prompt empty): j/k or ↓/↑ move, Enter or o show, p pin, g/G top/bottom,',
  '  / grep, : (or any other letter) starts a command, Esc clears, ? this help;',
  '  while typing: ↑/↓ earlier commands, Esc cancels',
];

const groupKeys = GROUPS.map((g) => g.key);
const sns = (args) => args.map((a) => Number(a.replace(/^sn/i, ''))).filter((n) => Number.isInteger(n) && n >= 0);

/** `cols` arguments applied to the visible groups (null = all). */
function columns(args, current) {
  if (args[0] === 'all') return { cols: null };
  const bad = args.map((a) => a.replace(/^[+-]/, '')).filter((k) => !groupKeys.includes(k));
  if (bad.length) return { error: `cols: ${bad.join(' ')}: no such group (try: cols)` };
  let on = new Set(current ?? groupKeys);
  if (args.every((a) => /^[+-]/.test(a))) {
    for (const a of args) a[0] === '+' ? on.add(a.slice(1)) : on.delete(a.slice(1));
  } else on = new Set(args);
  const cols = groupKeys.filter((k) => on.has(k));
  if (!cols.length) return { error: 'cols: that leaves nothing to show' };
  return { cols: cols.length === groupKeys.length ? null : cols };
}

const MIN_WATCH = 10;

/**
 * state: {view: {key, suffix}, grep: string, watch: seconds (0 = off),
 *         cols: [group] or null, pins: [sn]}
 * ctx.stat(): lines for `stat`; ctx.show(sn): lines for `show`
 * Returns {state, out: [text lines], refresh: bool, clear: bool}
 */
export function run(line, state, ctx = {}) {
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
      res.out = ctx.stat?.() ?? [];
      break;
    case 'show': {
      const [sn] = sns(args);
      res.out = sn === undefined ? ['show: which subnet? (show 72)'] : ctx.show?.(sn) ?? [];
      break;
    }
    case 'cols': {
      if (!args.length) {
        const on = state.cols ?? groupKeys;
        res.out = ['groups (* shown): ' + groupKeys.map((k) => (on.includes(k) ? '*' : '') + k).join(' ')];
        break;
      }
      const c = columns(args, state.cols);
      if (c.error) res.out = [c.error];
      else res.state.cols = c.cols;
      break;
    }
    case 'pin': {
      const add = sns(args);
      if (!add.length) res.out = [state.pins?.length ? 'pinned: ' + state.pins.join(' ') : 'nothing pinned (pin 72 93)'];
      else res.state.pins = [...(state.pins ?? []).filter((n) => !add.includes(n)), ...add];
      break;
    }
    case 'unpin': {
      const drop = sns(args);
      res.state.pins = drop.length ? (state.pins ?? []).filter((n) => !drop.includes(n)) : [];
      break;
    }
    case 'ls':
      res.out = [COLUMNS.flatMap((c) => [pageName({ key: c.key, suffix: 'd' }), pageName({ key: c.key, suffix: 'u' })]).join('  ')];
      break;
    case 'clear':
      res.state.view = { ...DEFAULT_VIEW };
      res.state.grep = '';
      res.state.cols = null;
      res.state.pins = [];
      res.clear = true;
      break;
    default:
      res.out = [`bash: ${cmd}: command not found (try: help)`];
  }
  return res;
}
