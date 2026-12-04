# dtaostats frontend

The dtaostats.io page as a static site: `dtaostats.json` and `dtaostats.csv` rendered as the
terminal session the live page shows, byte for byte, with sorting, grep, pins, permalinks,
auto-refresh, a phone layout and a screen-reader table on top. Plain HTML, CSS and ES modules:
no framework, no npm dependencies, no build step. Served by the official nginx image.

## Run

### Docker (recommended)

```sh
docker compose up -d          # http://localhost:8080
```

The page shows data from, in order: `./data/dtaostats.{json,csv}` if the backend writes them
there, else `https://dtaostats.io` (proxied, cached 60 s), else the bundled sample. The status
line at the bottom says which (`source local|upstream|sample`). Offline, it starts and shows the
sample.

The container runs as uid 101, read-only, with all capabilities dropped and `no-new-privileges`;
the only writable path is a tmpfs at `/tmp` (rendered config, proxy cache). The image is pinned by
digest. Logs are one line per data request, `time status uri src=… cache=… seconds`, and contain no
upstream or node URLs.

### Bare metal

Any static server works; it gets local files, then the sample (no proxy, no old-URL routing):

```sh
python3 -m http.server 8080 -d www        # copy dtaostats.json/.csv into www/ for real data
```

For the full behaviour without Docker, use nginx ≥ 1.25 with `nginx/nginx.conf` and render
`nginx/templates/site.conf.template` with `envsubst` (`UPSTREAM`, `NGINX_LOCAL_RESOLVERS`), as
the nginx image's entrypoint does.

### Tests

```sh
node --test test/*.test.mjs   # offline, Node ≥ 20, no install: 67 tests
node test/live.mjs            # optional: render the live data and diff with the live page (3 requests)
```

## Configuration

| Setting | Where | Default | Effect |
|---|---|---|---|
| `PORT` | env / `.env` | `8080` | host port |
| `UPSTREAM` | env / `.env` | `https://dtaostats.io` | where data files are proxied from when `./data` has none; empty disables the proxy |
| `./data/` | volume | empty | backend output folder (`dtaostats.json`, `dtaostats.csv`); either file alone works |
| `?watch=N` | URL | `60` | refresh interval in seconds, `0` off; never refreshes in a background tab |
| `?narrow` | URL | on below 700 px | the phone column set |
| `?sort=&dir=` `/<col>(d|u).html` | URL | `est_yieldu` | sort; old URLs keep working |
| `?grep=` `?pin=1,64` | URL | – | filter rows (regex on the row text), keep subnets on top |

## Using it

The last line is a prompt. `help` lists commands: `sort <col> [--asc|--desc]`, `grep <regex>`,
`pin <sn>…`, `unpin`, `cols full|narrow`, `watch <s>|off`, `refresh`, `clear`, `help <col>`
(meaning and formula of a column), or the page's own `python tokenomics.py --sort … --grep …`
line. Keys: `/` grep, `:` prompt, `r` refresh, `p` pin the row you jumped to (`#snN`, e.g. by clicking its SN), `?` help, `Esc` clear.
The command line at the top always shows the flags of the current view and the address bar holds
the same state, so any view is a link. Every header links to its sort page with a tooltip, every
price to its taostats chart with the market cap as tooltip, every SN to its own row.

## Data contract

The page reads both files and merges them per subnet; the JSON wins where both have a value.
Files from different sources are never mixed: if `./data` has only the JSON, the upstream or
sample CSV is ignored and CSV-only columns show `-`.
Unknown keys pass through; `null`, `None`, `NaN` or a missing key prints `-` in the column's
width. A value is derived only when it is missing and every input is present.

| Column | JSON key | CSV column | If missing |
|---|---|---|---|
| SN | `snN` key | `sn` | – |
| tr.price | `trading_price`, `price` | `trading_price`, `price` | – |
| m.price | `moving_price` (new) | `moving_price` (new) | `-`; no `now` marker, `mprice*.html` empty |
| low price, low% | `low_price` | `low_price`, `low_price/price%` | low% = low_price / price |
| eqpr | – | `eq_price` | tao_in · alpha_in / ((alpha_in + alpha_held)/2)² |
| τ in, kαin, kαheld, prot, kαbrnd | `tao_in`, `alpha_in`, `alpha_held`, –, `alpha_burned` | same, `alpha_protocol` | – |
| burn% | – | `alpha_burned%` | alpha_burned / alpha_out |
| αin:αheld | `alpha_ratio` | `alpha_in/alpha_held` | alpha_in / alpha_held |
| τlocked, τde, liq price | `tao_locked`, `tao_dereg_excess`, `liq_price` | same | – |
| liq ratio | – | `liq_price/price%` | liq_price / price |
| prop | `root_prop` | `root_prop` | – |
| DPY WPY FPY APY | – | `yield_per_day%` … `yield_per_year%` | – |
| d/w/4w pricedrop | – | `price_drop_one_day%` … `price_drop_four_weeks%` | – |
| 4w yld | – | `net_yield_per_4week%` | – |
| burn% (miner) | `burnpct` | `miner_burn` | burnpct / 0.41 (the old script's miner share) |
| 4w est | `est_yield_28d`, `yield_4wpct` | `est_yield_per_4week%` | – |

Top-level JSON keys: `block` and `time` (old), and optional new ones the page shows when present:

| Key | Shown as |
|---|---|
| `emission`, `root_sell`, `burn_as_alpha`, `locked_increase` (τ/block) | the four footer figures, `-` without them |
| `network_immunity_period`, `block_time` | override the chain constants below |
| `horizons` (`[{days, from_block, run_s}]` or `{label: {...}}`) | `# forecast: 1d from block #… (15 min old), 41.2 s run; …` under the command line |
| `settings` (object) | `# settings: key=value …` |
| `spec_version` | `# runtime spec_version N` |
| `columns` (`[{key, header, title, width, decimals, unit, formula}]`) | extra columns, sortable, with tooltip and `help` text, values read from each subnet's `key` |

Part 2/3 backends add a column by adding one entry to `columns` (no frontend change), or, for a
permanent column, one object to `COLUMNS` in `www/js/columns.js`: header, gap, tooltip, formula,
value for sorting and the cell formatter.

## Formulas and sources

Everything below was measured on the saved live page (`test/fixtures/`, 131 subnets and 42 sort
pages) and re-checked on two later live snapshots; chain rules cite subtensor v498.

| What | Rule | Source |
|---|---|---|
| Number format | Python `%W.Pf`: exact binary value, exact ties to even | `test/format.test.mjs` cases checked with CPython |
| `💀` | age < 1,296,000 blocks (180 d). Tooltip: `N days of immunity left` while block < registered_at + `NetworkImmunityPeriod`, else `(not immune)` | 180 d = `runtime/src/lib.rs::SubtensorInitialNetworkImmunity`, the *initial* value; the chain's live `NetworkImmunityPeriod` is 432,000 blocks and is what `coinbase/root.rs::get_network_to_prune` uses. The 180 d threshold reproduces the page, not a chain rule (assumption kept for parity) |
| `+` | 180 d ≤ age < `ONE_YEAR` = 7200·365+1800 blocks; tooltip `N days old, not ready for takeover` | `staking/lock.rs::ONE_YEAR`, gate in `change_subnet_owner_if_needed` |
| `now` | lowest moving price among non-immune subnets, ties to earliest registration | `coinbase/root.rs::get_network_to_prune`, `SubnetMovingPrice` (`lib.rs`) |
| Sort pages | `<col>d.html` ascending, `u` descending; τ in, αin:αheld and liq ratio the other way round; pricedrop sorts by 7 d; `mprice` pages list non-immune subnets only; missing values last | order of all 42 saved pages (`test/pages.test.mjs`) |
| Highlight | price pages only: a row whose alpha_in/alpha_held beats every row above it | `priced.html`, `priceu.html` |
| mcap tooltip | price × (alpha_in + alpha_held), `%.1fkτ` | 131/131 |
| Liquidation tooltip | from the trading price tp to eq_price along the pool curve: Δα = alpha_in·\|√(tp/eq) − 1\|, Δτ = tao_in·\|1 − √(eq/tp)\|; `selling` if tp > eq. Below 1 kα: `price is (roughly) equal to liquidation price` | 390/390 tooltips in three snapshots. The 1 kα cut-off is an assumption: the page says "roughly" at 76 and 356 α and prints numbers from 1000.1 α |
| tao_locked, low_price | tao_in·alpha_in / (alpha_in + alpha_held − alpha_protocol); low_price = tao_locked / same | exact on 131 rows (`test/schema.test.mjs`) |
| root proportion | root_tao·tao_weight / (root_tao·tao_weight + alpha_issuance) | `coinbase/block_step.rs::root_proportion` |
| Footer totals | Σ tao_in, Σ tao_locked, their ratio | exact |
| Date line | the live page prints the script's start time (~65 s before JSON `time`); we print `time` | assumption; the golden test masks this one line |

## Verification

- `test/golden.test.mjs`: all 135 header, row and footer lines of the saved `index.html` are
  reproduced byte for byte (the moving price and the four footer figures, which the files lack,
  are fed in from the page; the date line is masked).
- `test/pages.test.mjs`: row order of all 42 saved sort pages, markers, highlights.
- `test/live.mjs` on 4 Dec 2026: block 9,645,778, 137/137 lines identical; block 9,645,769,
  136/137 identical, the other differing by one digit that the CSV's 4-decimal rounding removed
  (`9.4500` stored for a value the page rounds up).
- Browser check (Chromium, scripted): grep, pin, sort by header click, back button, permalinks,
  phone layout, 131×20 hidden table, no console errors.

## Measured performance

Ryzen 9 3900, Node 24, Docker 29.

| | |
|---|---|
| Parse both files, merge, render 131 rows | 12.9 ms median, 16.4 ms p95 |
| Re-render on sort/grep | 8.1 ms median |
| Page weight | 16.5 kB gzip (HTML, CSS, JS) + data (65 kB JSON, 91 kB CSV) |
| Container | 3.5 MiB RAM idle; image 92.6 MB (official nginx alpine, unchanged) |
| Upstream load | 300 requests in 61 s → 1 upstream fetch per file (rest `HIT`, refresh in background) |

## Changes from the old page

| Old | Now |
|---|---|
| Static HTML per sort, regenerated by the script | one page; the old `/<col>(d|u).html` URLs still work |
| `alpha_heldd.html`/`u.html` linked but 404 | served |
| Date line = script start | data time, plus data age and a stale warning in the status line |
| No refresh | 60 s refresh, paused in background tabs |
| No filter | grep, pins, permalinks, prompt and keys |
| Desktop only | phone column set below 700 px; sticky header |
| Screen readers get a `<pre>`-like wall of spans | a hidden table with row and column headers |
| Moving price and footer figures always present | `-` until the backend exports them |
| New fields need script changes | backend `columns`, `horizons`, `settings` appear without frontend changes |

## Trade-offs and known limits

- Rows are built as HTML strings, not DOM nodes, so tests compare them with the live page in
  Node without a DOM shim. Cost: a full re-render (~8 ms) on every change.
- The moving price and four footer figures are not in the data files; they stay `-` with old
  files. `liq_price` has no single formula that fits the old data, so it is never derived.
- The 180-day `💀` threshold and the 1 kα tooltip cut-off are reproduced from the page, not from
  the chain (see the table above).
- A plain static server has no proxy and no old-URL routing; use the nginx config for both.
- With the upstream unreachable and nothing cached yet, each data request waits the 3 s connect
  timeout before the sample is served. Once a copy is cached, a failing upstream is invisible: the
  cached copy is served at once (stale, with its age in the status line) and retried in the background.
- Highlights, markers and `now` need `block`/`registered_at`; with only one file some are blank.

Source size: 1,004 lines (www, nginx, compose); tests 394 lines.
