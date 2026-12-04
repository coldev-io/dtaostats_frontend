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
the only writable paths are two tmpfs mounts, `/tmp` (pid, proxy cache) and `/etc/nginx/conf.d`
(the rendered site config). The image is pinned by digest. The log has one line per unit of work, an upstream fetch or a fallback to the sample
(`time status uri src=… cache=… seconds`); cache hits, local files and static files are silent.

### Bare metal

Any static server works. It serves local files, then the sample; there is no proxy, and a
reload of a sort-page permalink (`/priced.html`) gives 404:

```sh
python3 -m http.server 8080 -d www        # copy dtaostats.json/.csv into www/ for real data
```

For the full behaviour without Docker, use nginx (tested with 1.29) and do what the image's
entrypoint does. The config expects the site in `/usr/share/nginx/html` (copy `www/` there), the
data folder at `/data`, and the CA bundle at `/etc/ssl/certs/ca-certificates.crt` (Debian and
Alpine; on Fedora/RHEL edit `proxy_ssl_trusted_certificate`). It keeps its pid, temp files and
cache under `/tmp`, so run it with a private `/tmp` (systemd `PrivateTmp=yes`):

```sh
cp nginx/nginx.conf /etc/nginx/nginx.conf
UPSTREAM=https://dtaostats.io NGINX_LOCAL_RESOLVERS=$(awk '/^nameserver/{print $2; exit}' /etc/resolv.conf) \
  envsubst '$UPSTREAM $NGINX_LOCAL_RESOLVERS' < nginx/templates/site.conf.template > /etc/nginx/conf.d/site.conf
nginx
```

### Tests

```sh
node --test test/*.test.mjs   # offline, Node ≥ 20, no install: 70 tests
node test/live.mjs            # optional: render the live data and diff with the live page (3 requests)
```

## Configuration

| Setting | Where | Default | Effect |
|---|---|---|---|
| `PORT` | env / `.env` | `8080` | host port |
| `UPSTREAM` | env / `.env` | `https://dtaostats.io` | where data files are proxied from when `./data` has none (no trailing slash); empty disables the proxy |
| `./data/` | volume | empty | backend output folder (`dtaostats.json`, `dtaostats.csv`); either file alone works. Write with a rename so readers never see half a file |
| `?watch=N` | URL | `60` | refresh interval in seconds (at least 10), `0` off; never refreshes in a background tab |
| `?narrow` | URL | on below 700 px | the phone column set |
| `?sort=&dir=`, `/<col>d.html`, `/<col>u.html` | URL | `est_yieldu` | sort; old URLs keep working, unknown keys fall back to the default |
| `?grep=`, `?pin=1,64` | URL | – | filter rows (regex on the row text), keep subnets on top |

## Using it

The last line is a prompt. `help` lists commands: `sort <col> [--asc|--desc]`, `grep <regex>`,
`pin <sn>…`, `unpin [sn…]`, `cols full|narrow`, `watch <s>|off`, `refresh`, `clear`,
`keys off|on`, `help <col>` (meaning and formula of a column), or the page's own
`python tokenomics.py --sort … --grep …` line. Keys: `/` grep, `:` prompt, `r` refresh, `p` pin
the row you jumped to (`#snN`, e.g. by clicking its SN), `?` help, `Esc` clear.

The command line at the top shows the flags of the current view and the address bar holds the
same state, so any view is a link. Every header links to its sort page with a tooltip, every
price to its taostats chart with the market cap as tooltip, every SN to its own row.

Screen readers get a table with real row and column headers (the visual screen is hidden from
them) and hear the status only when the source, staleness or an error changes. Keyboard users
tab from the prompt into that table, which appears on focus and holds the sort and chart links.

## Dependencies

| Dependency | Why |
|---|---|
| `nginx:1.29-alpine` (official image, pinned by digest) | static files, the upstream proxy with a shared 60 s cache and lock, the sample fallback and the old-URL routes in one process with no code of ours; ~93 MB, no build |
| Node ≥ 20, tests only | `node --test` and `fetch` are built in; nothing to install |

The page itself has no dependencies.

## Data contract

The page reads both files and merges them per subnet; the JSON wins where both have a value.
Files from different sources are never mixed: if `./data` has only the JSON, the upstream or
sample CSV is ignored and CSV-only columns show `-`. Unknown keys pass through; `null`, `None`,
`NaN` or a missing key prints `-` in the column's width. A file that arrives but does not parse is
named in the status line.

A derived value is used when the field is missing and all its inputs are present. low%, burn% and
liq ratio are always derived when their inputs are present, because the CSV rounds those three to
4 decimals while the inputs have full precision and the live page rounds the exact value.

| Column | Unit | JSON key | CSV column | Chain source (v498) | If missing |
|---|---|---|---|---|---|
| SN | – | `snN` key | `sn` | netuid | – |
| (markers) | block | – | `registered_at` | `NetworkRegisteredAt` | no `💀`, `+`, `now` |
| tr.price | mτ/α | `trading_price`, `price` | `trading_price`, `price` | `swap/src/pallet/impls.rs::current_price` | – |
| m.price | mτ/α | `moving_price` (new) | `moving_price` (new) | `staking/stake_utils.rs::get_moving_alpha_price` | `-`; no `now`, and `mprice*.html` lists the non-immune subnets by SN |
| dereg forecast | hours | `dereg_eta_hours` (new) | `dereg_eta_hours` (new) | backend forecast, see below | blank (also from 100 h, which does not fit the 3-character slot) |
| low price, low% | mτ/α, % | `low_price` | `low_price`, `low_price/price%` | derived, see formulas | low% = low_price / price |
| eqpr | mτ/α | – | `eq_price` | derived | tao_in · alpha_in / ((alpha_in + alpha_held)/2)² |
| τ in | τ | `tao_in` | `tao_in` | `SubnetTAO` | – |
| kαin | kα | `alpha_in` | `alpha_in` | `SubnetAlphaIn` | – |
| kαheld, prot | kα | `alpha_held` | `alpha_held`, `alpha_protocol` | held by stakers (backend); `SubnetProtocolAlpha` | – |
| kαbrnd, burn% | kα, % | `alpha_burned`, `alpha_out` | `alpha_burned`, `alpha_out`, `alpha_burned%` | alpha_out = `SubnetAlphaOut` | burn% = alpha_burned / alpha_out |
| αin:αheld | ratio | `alpha_ratio` | `alpha_in/alpha_held` | derived | alpha_in / alpha_held |
| τlocked, τde | τ | `tao_locked`, `tao_dereg_excess` | same | derived (backend) | – |
| liq price, liq ratio | mτ/α, % | `liq_price` | `liq_price`, `liq_price/price%` | backend | liq ratio = liq_price / price |
| prop | ratio | `root_prop` | `root_prop` | `coinbase/block_step.rs::root_proportion` | – |
| DPY WPY FPY APY | % | – | `yield_per_day%` … `yield_per_year%` | backend simulation | – |
| d/w/4w pricedrop | % | – | `price_drop_one_day%` … `price_drop_four_weeks%` | backend simulation | – |
| 4w yld, 4w est | % | `est_yield_28d`, `yield_4wpct` | `net_yield_per_4week%`, `est_yield_per_4week%` | backend simulation | – |
| burn% (miner) | % | `burnpct` | `miner_burn` | backend | burnpct / 0.41 (the old script's miner share) |

Top-level JSON keys: `block` (number) and `time` (Unix seconds), and optional new ones the page
shows when present:

| Key | Shown as |
|---|---|
| `emission`, `root_sell`, `burn_as_alpha`, `locked_increase` (τ/block) | the four footer figures, `-` without them |
| `network_immunity_period`, `block_time` (numbers) | override the chain constants below |
| `horizons` (`[{days, from_block, run_s}]` or `{label: {...}}`) | `# forecast: 1d from block #… (15 min old), 41.2 s run; …` under the command line |
| `settings` (object) | `# settings: key=value …` |
| `spec_version` | `# runtime spec_version N` |
| `columns` (`[{key, header, title, width, decimals, unit, formula}]`) | extra columns: sortable by header, URL and `sort`, with tooltip and `help` text; values read from each subnet's `key`. Keys must be identifiers; width 1–20, decimals 0–10 |

Part 2/3 backends add a column with one entry in `columns` (no frontend change), or, for a
permanent column, one object in `COLUMNS` in `www/js/columns.js`: header, gap, tooltip, formula,
sort value and cell formatter.

## Formulas and sources

Measured on 43 live pages of one run (`test/fixtures/pages/`, block 9,646,056), the earlier
saved page (`test/fixtures/index.html`) and three more live snapshots. Chain rules cite
subtensor v498; where the page follows its own rule rather than the chain's, the row says so.

| What | Rule | Source |
|---|---|---|
| Number format | Python `%W.Pf`: exact binary value, exact ties to even | `test/format.test.mjs`, cases checked with CPython |
| Immunity | non-immune when block ≥ registered_at + `NetworkImmunityPeriod`; live value 432,000 blocks (60 d) | storage `NetworkImmunityPeriod` (`lib.rs`) read on finney, 4 Dec 2026; default 1,296,000 (`InitialNetworkImmunityPeriod`), changed with `admin-utils::sudo_set_network_immunity_period` |
| `💀` | age < 1,296,000 blocks (180 d); tooltip `N days of immunity left` while immune, else `(not immune)` | the page's own rule: 180 d is the *default* immunity (`runtime/src/lib.rs::SubtensorInitialNetworkImmunity`), not a live chain rule. Kept for parity |
| `+` | 180 d ≤ age < `ONE_YEAR` = 7200·365+1800 blocks; tooltip `N days old, not ready for takeover` | `staking/lock.rs::ONE_YEAR`, gate in `change_subnet_owner_if_needed` |
| `now` | lowest moving price among non-immune subnets, ties to earliest registration | `coinbase/root.rs::get_network_to_prune` with `get_moving_alpha_price` (1.0 for mechanism-0 subnets) |
| `NH` (dereg column) | hours until a subnet's moving price, moving toward its current price, makes it the `now` candidate | seen on the live page (`40H`). Needs `EMAPriceHalvingBlocks`, `SubnetMovingAlpha` and `FirstEmissionBlockNumber` (`stake_utils.rs::update_moving_price`), which the files lack; shown from `dereg_eta_hours` |
| Sort pages | `<col>d.html` ascending, `u` descending; τ in, αin:αheld and liq ratio the other way round; pricedrop sorts by 7 d; `mprice` pages list non-immune subnets only; missing values last; ties by SN, on τde by price | all 43 pages of one run, byte for byte (`test/pages.test.mjs`) |
| Highlight | price pages only: a row whose alpha_in/alpha_held beats every row above it | same |
| mcap tooltip | price × (alpha_in + alpha_held), `%.1fkτ` | same |
| Liquidation tooltip | the page's constant-product model: from the trading price tp to eq_price, Δα = alpha_in·\|√(tp/eq) − 1\|, Δτ = tao_in·\|1 − √(eq/tp)\|; `selling` if tp > eq. Below 1 kα: `price is (roughly) equal to liquidation price` | 390/390 tooltips in three snapshots. Not chain behaviour: v498 pools are weighted (`swap/src/pallet/balancer.rs`). The 1 kα cut-off is an assumption between the observed 356 α ("roughly") and 1000.1 α (numbers) |
| tao_locked, low_price | tao_in·alpha_in / (alpha_in + alpha_held − alpha_protocol); low_price = tao_locked / same | exact on 131 rows (`test/schema.test.mjs`) |
| root proportion | root_tao·tao_weight / (root_tao·tao_weight + alpha_issuance) | `coinbase/block_step.rs::root_proportion` |
| Footer totals | Σ tao_in, Σ tao_locked, their ratio | exact |
| Date line | the live page prints the script's start time (~65 s before JSON `time`); we print `time` | assumption; tests mask this line |

## Verification

- `test/pages.test.mjs`: the index and all 42 sort pages of one live run (block 9,646,056) are
  rendered from that run's data files and match every line byte for byte except the date and
  the command line. The moving price, dereg forecast and four footer figures, which the files
  lack, are read from each page.
- `test/golden.test.mjs`: the same for the first saved page (block 9,645,574).
- `test/schema.test.mjs`: JSON only, CSV only, nulls, NaN, unknown fields, mixed sources,
  unparseable files, markup in data strings, out-of-range metadata, backend additions.
- `test/live.mjs` on 4 Dec 2026, block 9,646,075: 136/137 lines identical; the other differs by
  one digit of a CSV-only yield that the file stores as an exact 4-decimal tie.
- Browser check (Chromium, scripted): grep, pin, sort by header click, back button, permalinks,
  phone layout, tab order into the table, live region quiet while the age ticks, unknown sort
  reset, `keys off`, no console errors under the Content-Security-Policy.

## Measured performance

Ryzen 9 3900, Node 24, Docker 29.

| | |
|---|---|
| Parse both files, merge, render 131 rows | 13.0 ms median, 17.2 ms p95 |
| Re-render on sort/grep | 8.0 ms median |
| Page weight (gzip) | 19.8 kB HTML, CSS and JS; data 23.7 kB JSON + 44.0 kB CSV per refresh |
| Container | 4.4 MiB RAM; image 92.6 MB (official nginx alpine, unchanged) |
| Upstream load | 300 requests in 61 s → 1 upstream fetch per file. With nothing cached, an upstream 404 is cached too (1 fetch for 5 requests); with a good copy cached, a 404 or error keeps serving that copy |
| Log volume | 2 lines a minute while upstream serves (one per file), none for local files |

## Changes from the old script

| Old | Now |
|---|---|
| Static HTML per sort, regenerated by the script | one page; the old `/<col>d.html` and `/<col>u.html` URLs still work |
| `alpha_heldd.html`/`u.html` linked but 404 | served |
| Command line always `python tokenomics.py --step 20` | shows the view's flags and can be edited and run at the prompt |
| Date line = script start | data time, plus data age and a stale warning in the status line |
| No refresh | 60 s refresh, paused in background tabs |
| No filter | grep, pins, permalinks, prompt and keys |
| Desktop only | phone column set below 700 px; sticky header |
| Screen readers get a wall of spans | a table with row and column headers and links |
| Moving price, dereg forecast and footer figures always present | `-` until the backend exports them |
| New fields need script changes | backend `columns`, `horizons`, `settings` appear without frontend changes |

## Trade-offs and known limits

- **HTML strings, not DOM nodes.** Tests compare rows with the live page in Node without a DOM
  shim. The cost is a full re-render (~8 ms) on every change; a DOM diff would be faster and
  would need either a library or much more code.
- **Values the files lack stay blank.** The moving price, dereg forecast and four footer
  figures are `-` with today's files. Estimating them in the browser would need chain state the
  files do not carry, so we don't. `liq_price` has no single formula that fits the old data and
  is never derived.
- **Page rules kept for parity.** The 180-day `💀` threshold, the constant-product liquidation
  tooltip and its 1 kα cut-off reproduce the page, not the chain. They are marked as such
  above, so a backend that wants chain rules can override them.
- **A failing upstream.** With nothing cached and the upstream unreachable, each data request
  waits the 3 s connect timeout before the sample is served. With a good copy cached, readers
  get that copy at once (its age shows in the status line), but every request then retries the
  upstream until it answers again: nginx caches a fresh 404 or error only when no good copy
  exists. We chose correct data for readers over a strict 1-per-minute limit during an outage.
- **Layout fixed at load.** The phone layout is chosen when the page loads; resizing does not
  switch it (`cols full|narrow` does).
- **Markers need both files' data.** They need `block` (JSON) and `registered_at` (CSV); with
  one file some are blank.

## What we'd do next

- Read `dereg_eta_hours`, `moving_price` and the footer figures from the Part 2/3 backend as
  soon as it exports them, and add a golden test against its first real output.
- Have nginx answer a failing upstream from a local backup server (`upstream` block with
  `backup`), so a cold start offline costs nothing instead of 3 s per request.
- Re-run `test/live.mjs` after every change on the live site; a new column or marker there
  shows up as a failing line.

Source size: 1,135 lines (www, nginx, compose); tests 450 lines.
