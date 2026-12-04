# dtaostats frontend

A browser frontend for dtaostats data. It reads `dtaostats.json` and/or
`dtaostats.csv` and shows every subnet in the familiar dtaostats.io terminal
look: same columns, same number formats, same tooltips, same colours.

What it adds to the original page:

- **Sort by any metric** by clicking its header label; click again to reverse.
  Links to the old pre-sorted pages (`/priced.html`, `/est_yieldd.html`, ...)
  redirect to the same order.
- **Filter** with the `grep` field: subnet numbers and ranges (`72 93 1-10`),
  or names when the data has them. Press `/` to jump there, `Esc` to clear.
- **Highlight** rows by clicking them (remembered in the browser);
  `#sn72` links highlight and scroll to that subnet.
- **Live data**: refreshes every 60 s and shows the block and age of the data
  (turns red when the data is more than 15 minutes old).
- Works with the JSON alone, the CSV alone or both. Columns the data does not
  contain are hidden instead of showing blanks.

## Run it

```sh
docker compose up -d
```

Then open <http://localhost:8080>. The only container is the official
`nginx:1.27-alpine` image; there is no build step and no npm package.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | Port on the host |
| `DATA_UPSTREAM` | `https://dtaostats.io` | Where `dtaostats.json` / `dtaostats.csv` are fetched from |
| `DATA_CACHE_SECONDS` | `60` | How long nginx caches the upstream files |

Data files placed in `./data` take precedence over the upstream. Point the
backend's output there (or mount its output directory on `/srv/data`) to
serve your own data:

```sh
cp /path/to/dtaostats.json /path/to/dtaostats.csv data/
```

Without Docker, any static web server works as long as the data is reachable
under `data/` (or pass `?json=<url>&csv=<url>`, an empty value skips that file):

```sh
mkdir -p public/data && cp dtaostats.json dtaostats.csv public/data/
python3 -m http.server -d public 8080
```

URL parameters: `sort=<key>`, `dir=asc|desc`, `grep=<filter>`,
`refresh=<seconds>`, `json=<url>`, `csv=<url>`.

## Data

The page understands the fields of the current dtaostats.io files:

| Shown as | JSON field | CSV column |
| --- | --- | --- |
| tr.price | `trading_price` / `price` | `price` |
| low price, low% | `low_price` | `low_price`, `low_price/price%` |
| eqpr | | `eq_price` |
| τ in, kαin, kαheld, kαbrnd | `tao_in`, `alpha_in`, `alpha_held`, `alpha_burned` | same |
| /prot | | `alpha_protocol` |
| burn% (α) | | `alpha_burned%` |
| αin:αheld | `alpha_ratio` | `alpha_in/alpha_held` |
| τlocked, τde | `tao_locked`, `tao_dereg_excess` | same |
| liq price, ratio | `liq_price` | `liq_price`, `liq_price/price%` |
| prop | `root_prop` | `root_prop` |
| DPY WPY FPY APY | | `yield_per_day%` ... `yield_per_year%` |
| d/w/4w pricedrop | | `price_drop_one_day%` ... `price_drop_four_weeks%` |
| 4w yld | | `net_yield_per_4week%` |
| burn% (miner) | | `miner_burn` |
| 4w est | `yield_4wpct` | `est_yield_per_4week%` |

Ratios, market cap, the burned-α breakdown and the trade that reaches the
equilibrium price (liq price tooltip) are computed in the browser when the data
does not contain them. When both files are loaded, JSON values win.

Optional fields a backend can add, picked up automatically:
`moving_price` (m.price column), `dereg_rank` (m.price tooltip),
`registered_at`, `dereg_unfavorable`, `immunity_left_blocks`, `name`, and at
the top level `network_immunity_period` and `summary` (`emission_per_block`,
`injected_per_block`, `chain_buys_per_block`, `root_selling_per_block`,
`burned_per_block`, `locked_increase_per_block`) for the footer line. The
dtaostats Python backend writes all of them.
The full alias list is in [`public/js/data.js`](public/js/data.js).

Right after the subnet number, as on dtaostats.io:

- 💀 marks subnets on the unfavorable deregistration rule. Unless the data
  says so explicitly (`dereg_unfavorable`), it is recognised from the
  liquidation price: on that rule it is `τ_in / (α_in + α_held)` instead of
  `τ_in / α_held`.
- `+` marks the other subnets younger than one year ("N days old, not ready
  for takeover"): subtensor lets subnet ownership pass to the lock-conviction
  leader only after `ONE_YEAR` = 7200 × 365 + 1800 blocks. The age needs
  `registered_at` (CSV or backend JSON) and the block (JSON).

The `dereg` column says `now` for the subnet next in line for
deregistration, when the data has the order (`dereg_rank` 1).

## Design choices

- **No build step.** Plain ES modules and one stylesheet, served as they are
  by the official nginx image. `docker compose up -d` is the whole install,
  and the code in the browser is the code in the repository.
- **nginx proxy and cache instead of CORS.** The browser only talks to its own
  origin. nginx serves `./data` when it has the files and otherwise fetches
  them from `DATA_UPSTREAM`, caching them for `DATA_CACHE_SECONDS`. The data
  host gets one request a minute however many people watch the page, and it
  needs no CORS headers.
- **One field list for every source.** The JSON, the CSV and newer backends
  name the same metric differently; `ALIASES` in `data.js` maps them to one
  internal name. The project owner said the data schema is free and that
  backward compatibility helps, so the page reads today's dtaostats.io JSON
  and CSV and the new Python backend's output alike, separately or together.
- **Columns without data are hidden** instead of showing blanks, so a partial
  source (JSON only, CSV only, no moving prices) still gives a clean table.
- **Derived values in the browser.** Ratios, market cap, the 💀 rule, subnet
  ages and the equilibrium trade are computed from the fields that are there,
  so the public files alone give the same page as the original.
- **A table, not preformatted text.** Columns stay aligned when a value is
  wider than the original's fixed widths, sorting and filtering re-render
  rows, and narrow screens scroll the table sideways.

## Differences from dtaostats.io

Added: sorting by every column (the old pre-sorted page links redirect), the
grep filter, row highlighting, `#snN` links, background refresh with the data
age, and the backend's per-block totals in the footer when the data has them.

Not shown from the public dtaostats.io files, because they do not contain it:

- **m.price** and **`now`**: the moving price, and the deregistration order
  that follows from it, are computed by the original but are in neither
  `dtaostats.json` nor `dtaostats.csv`. The column stays hidden; with the
  Python backend's output (`moving_price`, `dereg_rank`) both appear.
- **Footer totals** (emission, root selling, burn and locked τ per block)
  come from the original's simulation; the backend's `summary` supplies them.
- **`+`** needs `registered_at`, which only the CSV has.
- **Rows the original highlights itself** (a darker background on a few rows
  at some blocks): the rule is not published and not in the data. Here the
  highlight is the reader's own click selection.

Small numeric differences: percentages read from the CSV have 4 decimals, so
a value on a rounding tie can print 0.1 apart from the original, which rounds
the full-precision number (2 of 128 rows at block 9631332). The equilibrium
trade in the liq price tooltip is computed on the pool's Balancer curve; it
matches 255 of the original's 256 tooltips in two captures, the other is
0.1 τ apart.

## Layout

```text
docker-compose.yml           nginx serving public/ and /data
nginx/default.conf.template  static files, data proxy + cache, legacy redirects
public/index.html            page skeleton (the terminal lines)
public/style.css             the dtaostats.io look
public/js/app.js             loading, rendering, sorting, filtering, refresh
public/js/columns.js         one entry per column: header, tooltip, cell
public/js/sort.js            sort keys and row ordering
public/js/filter.js          the grep filter
public/js/data.js            JSON/CSV parsing, field aliases, derived values
public/js/format.js          number and date formats
tests/                       node:test suites and fixtures
```

Adding a column is one entry in `columns.js` (plus an alias in `data.js` if
the field is new).

## Logs

- Browser console, prefixed `[dtaostats]`: each load (block, number of
  subnets, time taken), unchanged data, missing files, hidden columns.
- nginx access log: one line per request with the cache status of data
  requests (`docker compose logs -f`).

## Tests

```sh
node --test
```

No packages to install (Node 20+). The fixtures in `tests/fixtures` were
captured from dtaostats.io at block 9632643: the JSON, the CSV and the
original page's rows for subnets 40, 69, 72, 86, 93, 115 and 125, which cover
every row variant (💀 with `now`, 💀 with immunity left, `+`, protocol alpha,
plain). The tests check that every value and tooltip rendered for those
subnets is identical to the original page (m.price aside, see above), that
the default order matches the original index, and that each file alone still
renders.
