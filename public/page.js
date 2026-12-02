// Builds the whole page body as a terminal transcript, like the original dtaostats.io.
// Pure: data and options in, HTML string out.

import { escapeHtml, renderRow, renderFooter, srOnly } from './format.js';
import { renderColumnHelp, renderHeader, sortWithNote } from './columns.js';

const PROMPT = '(.venv) root@dtaostats.io:/var/www/html# ';

const DISCLAIMER =
  'The information presented here does not constitute financial advice, and may contain errors. Use at your own risk, do your own research. For detailed calculations please use the numbers in the CSV at <a href="https://dtaostats.io/dtaostats.csv">https://dtaostats.io/dtaostats.csv</a> or the JSON at <a href="https://dtaostats.io/dtaostats.json">https://dtaostats.io/dtaostats.json</a>, as they have more decimals than those presented here.';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Same layout as GNU `date --utc`: "Wed Dec  2 05:49:32 AM UTC 2026".
export function gnuDate(seconds) {
  const d = new Date(seconds * 1000);
  const p2 = (n) => String(n).padStart(2, '0');
  const h = d.getUTCHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${p2(h12)}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'} UTC ${d.getUTCFullYear()}`;
}

const prompt = (cmd = '') => `<span>${PROMPT}${escapeHtml(cmd)}</span>`;

// data: from normalise(); sort: { key, dir }; time: seconds since epoch shown on the date line.
// opts.title: words for the hidden heading and table name; opts.paused: auto-refresh state.
export function renderPage(data, sort, time, opts = {}) {
  const sorted = sortWithNote(data.rows, sort);
  const title = opts.title ?? 'dtaostats';
  const table = [renderHeader(), ...sorted.rows.map(renderRow)].join('\n');
  const note = sorted.note ? `<span role="note"># ${escapeHtml(sorted.note)}</span>\n` : '';
  const lines = [
    `<a class="skip" href="#rows">Skip to the subnet rows</a>` + prompt('date --utc'),
    `<b>${time ? gnuDate(time) : 'unknown'}</b>`,
    prompt('python tokenomics.py --step 20'),
    `<main id="main"><h1 class="sr-only">${escapeHtml(title)}</h1>${note}<span id="rows" tabindex="-1" role="table" aria-label="${escapeHtml(title)}">${table}</span></main>` + renderColumnHelp(),
    renderFooter(data.block, data.rows, data.totals),
    prompt('echo "$DISCLAIMER"'),
    `<i class="disclaimer">${DISCLAIMER}</i>`,
    prompt() + `<button type="button" class="refresh" aria-pressed="${opts.paused ? 'true' : 'false'}">${opts.paused ? 'resume' : 'pause'} auto-refresh</button>`,
  ];
  // The live page's body starts with a newline, which shows as an empty first line.
  return '\n' + lines.join('\n');
}

export function renderError(message) {
  return [prompt('python tokenomics.py --step 20'), `<b class="problem" role="alert">${escapeHtml(message)}</b>`, prompt()].join('\n');
}
