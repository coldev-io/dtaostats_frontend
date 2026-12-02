// Pure formatting for the dtaostats table: one subnet record in, one row of HTML out.
// No DOM access here, so the same code runs in the browser and in the Node tests.

export const NBSP = '&nbsp;';

// printf-style helpers ----------------------------------------------------------------

export function fixed(value, decimals, width = 0) {
  const s = Number.isFinite(value) ? value.toFixed(decimals) : '-';
  return s.padStart(width);
}

function intStr(value) {
  return Number.isFinite(value) ? String(Math.round(value)) : '-';
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const u = (title, text) => `<u title="${escapeHtml(title)}">${text}</u>`;
const mt = (price) => price * 1000; // τ/α to mτ/α

// Derived values ----------------------------------------------------------------------

// Constant-product pool: the trade that moves the pool price to the target price.
export function tradeToPrice(taoIn, alphaIn, target) {
  const k = taoIn * alphaIn;
  const alphaAfter = Math.sqrt(k / target);
  const taoAfter = Math.sqrt(k * target);
  return { alpha: Math.abs(alphaIn - alphaAfter), tao: Math.abs(taoAfter - taoIn), buy: taoAfter > taoIn };
}

export function marketCap(r) {
  return r.price * (r.alpha_in + r.alpha_held);
}

// Row ---------------------------------------------------------------------------------

// The marker after the subnet number: skull for unfavourable dereg logic, plus for an old
// subnet not ready for takeover, else two spaces. The symbol keeps its hover tooltip, is
// hidden from screen readers, and the same words follow as visually hidden text.
function marker(r) {
  if (!r.marker) return NBSP + NBSP;
  const sym = escapeHtml(r.marker.symbol);
  const title = r.marker.title ? ` title="${escapeHtml(r.marker.title)}"` : '';
  const said = r.marker.title ? srOnly(`, ${r.marker.title}`) : '';
  return `<u aria-hidden="true"${title}>${sym}</u>${said}` + (r.marker.symbol === '+' ? NBSP : '');
}

// Text for screen readers only; takes no space on screen.
export const srOnly = (text) => `<span class="sr-only">${escapeHtml(text)}</span>`;

// One table cell. The row stays one line of fixed-width text on screen; the roles let
// screen readers move by row and column. A title becomes the cell's description.
const cell = (html, title) => `<span role="cell"${title ? ` title="${escapeHtml(title)}"` : ''}>${html}</span>`;

export function renderRow(r) {
  const sn = String(r.sn).padStart(3);
  const price = mt(r.price);
  const cells = [];

  cells.push(cell(`<a href="#sn${r.sn}">${sn}</a>` + marker(r)));
  cells.push(
    cell(`<a href="https://taostats.io/subnets/${r.sn}/chart" class="${r.price_problem ? 'problem' : ''}" title="mcap: ${fixed(marketCap(r) / 1000, 1)}kτ">${fixed(price, 3)} mτ/α</a>`),
  );
  cells.push(cell(Number.isFinite(r.moving_price) ? ` ${fixed(mt(r.moving_price), 3, 6)} mτ/α` : `      - mτ/α`));
  cells.push(cell(` ${escapeHtml(String(r.dereg ?? '').slice(0, 3).padEnd(3))}`));
  cells.push(cell(`${fixed(mt(r.low_price), 1, 7)} mτ/α=`));
  cells.push(cell(`${fixed(r.low_ratio, 1, 4)}%`));
  cells.push(cell(Number.isFinite(r.eq_price) ? fixed(mt(r.eq_price), 4, 9) : '        -'));
  cells.push(cell(fixed(r.tao_in, 1, 9)));
  cells.push(cell(fixed(r.alpha_in / 1000, 1, 8)));
  cells.push(cell(fixed(r.alpha_held / 1000, 1, 8) + (r.alpha_protocol > 0 ? `/${fixed(r.alpha_protocol / 1000, 1, 4)}` : '     ')));
  const burnTitle = `${intStr(r.alpha_out)} α out - ${intStr(r.alpha_held)} α held = ${intStr(r.alpha_burned)} α burned`;
  cells.push(cell(` ${fixed(r.alpha_burned / 1000, 1, 6)}=`, burnTitle));
  cells.push(cell(`${fixed(r.burn_ratio, 1, 4)}%`, burnTitle));
  const ratio = r.alpha_in / r.alpha_held;
  cells.push(cell(ratio >= 1 ? ` ${fixed(ratio, 2)}:1.00` : ` 1.00:${fixed(1 / ratio, 2)}`));
  cells.push(cell(fixed(r.tao_locked, 1, 10)));
  cells.push(cell(fixed(r.tao_dereg_excess, 1, 7)));

  let eqTitle = '';
  if (Number.isFinite(r.eq_price) && r.eq_price > 0) {
    const t = tradeToPrice(r.tao_in, r.alpha_in, r.eq_price);
    eqTitle = `${t.buy ? 'buying' : 'selling'} ${fixed(t.alpha / 1000, 1)} kα for ${fixed(t.tao, 1)} τ would lead to equilibrium between price and liquidation price at ${fixed(mt(r.eq_price), 2)} mτ/α`;
  }
  cells.push(cell(` ${fixed(mt(r.liq_price), 2, 6)} mτ/α=`, eqTitle));
  cells.push(cell(`${fixed(r.liq_ratio, 1, 5)}%`, eqTitle));

  cells.push(cell(` ${fixed(r.root_prop, 3)}`));
  cells.push(
    cell(
      ' ' +
        u('DPY; daily percentage yield of α', `${fixed(r.yield_day, 1, 3)}%`) +
        u('WPY; weekly percentage yield of α', `${fixed(r.yield_week, 1, 4)}%`) +
        u('FPY; 4-weekly percentage yield of α', `${fixed(r.yield_4week, 1, 5)}%`) +
        u('APY; annual percentage yield of α', `${fixed(r.yield_year, 1, 6)}%`),
    ),
  );
  cells.push(cell(` ${fixed(r.drop_day, 1, 4)}% ${fixed(r.drop_week, 1, 4)}%${fixed(r.drop_4week, 1, 5)}%`));
  cells.push(cell(` ${fixed(r.net_yield, 1, 5)}%`));
  cells.push(cell(` ${fixed(r.miner_burn, 1, 5)}%`));
  cells.push(cell(` ${fixed(r.est_yield, 1, 5)}%`));

  return `<i id="sn${r.sn}" class="" role="row">${cells.join('')}</i>`;
}

// Footer line with pool totals. Emission and flow figures only appear when the data has them.
export function renderFooter(block, rows, totals) {
  const total = rows.reduce((s, r) => s + (r.tao_in || 0), 0);
  const locked = rows.reduce((s, r) => s + (r.tao_locked || 0), 0);
  let line = `block #${block ?? '?'}: τ in pools: ${fixed(total, 1)} total, ${fixed(locked, 1)} locked (${fixed((locked / total) * 100, 1)}%)`;
  if (totals) {
    const flow = [
      ['emission', 'emission %s τ/block'],
      ['root_selling', 'root selling %s τ/block'],
      ['burned_as_alpha', '%s τ/block burned (as alpha)'],
      ['locked_increase', '%s τ/block increase of locked τ'],
    ];
    for (const [k, f] of flow) if (Number.isFinite(totals[k])) line += ', ' + f.replace('%s', fixed(totals[k], 3));
  }
  return `<b>${line}</b>`;
}
