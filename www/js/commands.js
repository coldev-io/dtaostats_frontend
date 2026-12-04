// The prompt's commands. Pure: (view, line) → {view, out, ...}; app.js applies the result.
import { ascending, BY_SORT, COLUMNS } from './columns.js';
import { DEFAULT_VIEW } from './render.js';

export const MIN_WATCH = 10;                                // seconds; the data changes every 12 s block

export const HELP = [
  'sort <column> [--asc|--desc]   sort by a column (sort alone lists them); or click a header',
  'grep <regex>                   show matching rows only (grep alone clears)',
  'pin <sn>...                    keep subnets on top; again to unpin, unpin alone clears',
  'cols full|narrow               all columns, or the phone set',
  'watch <seconds>|off            auto-refresh interval (paused in background tabs)',
  'refresh                        reload the data now',
  'help <column>                  what a column means and how it is computed',
  'python tokenomics.py --sort tao_in --desc --grep 9 --pin 1,64 --narrow   all at once',
  'keys: / grep   : prompt   r refresh   p pin the selected row   ? help   Esc clear   (keys off|on)',
];

const dirFor = (col, asc) => (ascending(col, 'd') === asc ? 'd' : 'u');

function sortBy(view, key, flag, cols) {
  const col = cols.get(key);
  if (!col) return { view, out: [`sort: unknown column '${key}'; try: ${[...cols.keys()].join(' ')}`] };
  const asc = flag === '--asc' ? true : flag === '--desc' ? false
    : view.sort === key ? !ascending(col, view.dir) : ascending(col, 'd');
  return { view: { ...view, sort: key, dir: dirFor(col, asc) } };
}

function togglePins(view, args) {
  const sns = args.flatMap((a) => a.split(',')).map(Number).filter(Number.isInteger);
  const pins = [...view.pins];
  for (const sn of sns) pins.includes(sn) ? pins.splice(pins.indexOf(sn), 1) : pins.push(sn);
  return pins;
}

/** `python tokenomics.py ...`: the command line shown on the page, edited and run again. */
function fromFlags(args, cols) {
  const view = { ...DEFAULT_VIEW, pins: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--sort') {
      const col = cols.get(args[++i]);
      const flag = args[i + 1];
      const asc = flag === '--asc' ? true : flag === '--desc' ? false : ascending(col, 'd');
      if (col) Object.assign(view, { sort: col.sort, dir: dirFor(col, asc) });
    } else if (a === '--grep') view.grep = (args[++i] ?? '').replace(/^'(.*)'$/, '$1');
    else if (a === '--pin') view.pins = togglePins(view, [args[++i] ?? '']);
    else if (a === '--narrow') view.narrow = true;
  }
  return view;
}

/** Split like a shell would, for the cases we need: spaces and single quotes. */
const words = (line) => (line.match(/'[^']*'|\S+/g) ?? []).map((w) => w.replace(/^'(.*)'$/, '$1'));

/** Run one prompt line. `extra` are the backend's columns (render.js extraColumns). */
export function run(view, line, extra = []) {
  const [cmd, ...args] = words(line.trim());
  const cols = new Map([...BY_SORT, ...extra.map((c) => [c.sort, c])]);
  switch (cmd) {
    case undefined: return { view };
    case 'sort':
      return args[0] ? sortBy(view, args[0], args[1], cols) : { view, out: [`columns: ${[...cols.keys()].join(' ')}`] };
    case 'grep': return { view: { ...view, grep: args.join(' ') } };
    case 'pin': return { view: { ...view, pins: togglePins(view, args) } };
    case 'unpin': {
      const drop = args.flatMap((a) => a.split(',')).map(Number);
      return { view: { ...view, pins: args.length ? view.pins.filter((p) => !drop.includes(p)) : [] } };
    }
    case 'cols':
      if (args[0] === 'narrow' || args[0] === 'full') return { view: { ...view, narrow: args[0] === 'narrow' } };
      return { view, out: ['usage: cols full|narrow'] };
    case 'watch': {
      const s = args[0] === 'off' ? 0 : Number(args[0]);
      if (s === 0 || s >= MIN_WATCH) return { view, watch: s };
      return { view, out: [`usage: watch <seconds ≥ ${MIN_WATCH}>|off`] };
    }
    case 'refresh': case 'r': return { view, refresh: true };
    case 'clear': return { view, clear: true };
    case 'keys': return { view, keys: args[0] !== 'off' };
    case 'python': case 'python3': return { view: fromFlags(args, cols) };
    case 'help': case '?': case '--help': {
      if (!args[0]) return { view, out: HELP };
      const col = [...COLUMNS, ...extra].find((c) => c.id === args[0] || c.sort === args[0] || c.head[0] === args[0]);
      if (!col) return { view, out: [`help: no column '${args[0]}'`] };
      return { view, out: [`${col.head[0]}: ${col.title}`, `  ${col.formula}`] };
    }
    default: return { view, out: [`bash: ${cmd}: command not found (try help)`] };
  }
}
