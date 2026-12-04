# dtaostats frontend

The dtaostats.io page as a static site: it reads `dtaostats.json` and
`dtaostats.csv` and renders them as the classic terminal table, green on black,
fixed width, one subnet per line. Three files (`index.html`, `app.js`,
`style.css`) plus `config.js`; no framework, no build step, no dependencies.

The output matches the current page character for character: the tests render
a snapshot of the CSV/JSON and compare every row, the header, the tooltips, the
summary line and the sort order against dtaostats.io captured at the same block.

## Run

```sh
docker compose up -d        # http://localhost:8080
```

This serves `public/` with the stock `nginx:1.27-alpine` image. The data
comes from `DATA_DIR` (default `./data`) when the files are there, so point it at
the backend's output directory; otherwise nginx fetches them from
`https://dtaostats.io`. The browser cannot fetch from there itself, because the
site sends no CORS headers.

| variable             | default                | meaning                                   |
|----------------------|------------------------|-------------------------------------------|
| `PORT`               | `8080`                 | port on the host                          |
| `DATA_DIR`           | `./data`               | directory with `dtaostats.json` / `.csv`  |
| `DTAOSTATS_UPSTREAM` | `https://dtaostats.io` | fallback for missing files; empty = none  |

Without Docker, any static file server works when the data files sit next to
`index.html`:

```sh
cp /path/to/dtaostats.json /path/to/dtaostats.csv public/
python3 -m http.server -d public 8080
```

## Use

- Click a column heading to sort by it, and click it again to reverse the order. The URL
  keeps the classic page names (`?priced`, `?est_yieldu`, ...). Behind nginx the
  classic addresses (`/priced.html`, ...) work as well, so existing links and
  bookmarks still land on the right view. The default view is `4w est` descending,
  as before.
- `#sn64` jumps to and highlights a subnet. Hovering highlights a row, and tooltips
  carry the details (mcap, burned α, the trade to equilibrium, immunity).
- The filter prompt above the table accepts subnet numbers (`/` focuses it) to show only
  those subnets, e.g. `1 64 120`. Esc clears it.
- Press `j` or `k` outside the filter to move the highlight through the visible
  rows. The selected subnet stays highlighted when the table refreshes or sorts.
- The page polls the JSON every 30 s and redraws when it changes, so a backend
  that writes one file per block gives a live page. The CSV is fetched only when
  the JSON changed. Data older than 15 minutes is flagged next to the date.

## Data

The JSON is the reference: it carries `block` and `time`, and its values win.
The CSV supplies the columns the JSON lacks. Either file alone works; a column
that no subnet has data for is left out of the table. Both of today's formats
are read: the JSON as `{"block": .., "time": .., "sn86": {..}, ...}`, the CSV
with its current header. A new backend can also send
`{"block": .., "time": .., "subnets": [{"netuid": 86, ...}, ...]}`.

Field names, with the alternatives that are accepted:

| field              | also accepted                     | column                    |
|--------------------|-----------------------------------|---------------------------|
| `sn`               | `netuid`                          | SN                        |
| `price`            |                                   | tr.price (+ mcap tooltip) |
| `moving_price`     | `mprice`, `m_price`               | m.price, dereg            |
| `registered_at`    | `network_registered_at`           | 💀 / + markers, dereg     |
| `low_price`        |                                   | low price                 |
| `low_price/price%` | `low_ratio`                       | low%                      |
| `eq_price`         |                                   | eqpr                      |
| `tao_in`, `alpha_in`, `alpha_out`, `alpha_held`, `alpha_protocol`, `alpha_burned` | | τ in, kαin, kαheld/prot, kαbrnd |
| `alpha_burned%`    | `alpha_burned_pct`                | burn%                     |
| `alpha_in/alpha_held` | `alpha_ratio`                  | αin:αheld                 |
| `tao_locked`, `tao_dereg_excess`, `liq_price`, `root_prop` | | τlocked, τde, liq price, prop |
| `liq_price/price%` | `liq_ratio`                       | ratio                     |
| `yield_per_day%` .. `yield_per_year%` | `yield_day` .. `yield_year` | DPY WPY FPY APY   |
| `price_drop_one_day%`, `_one_week%`, `_four_weeks%` | `price_drop_day`, `_week`, `_4week` | d/w/4w pricedrop |
| `net_yield_per_4week%` | `net_yield_4week`             | 4w yld                    |
| `miner_burn`       |                                   | burn% (miner)             |
| `est_yield_per_4week%` | `yield_4wpct`, `est_yield_4week` | 4w est                 |

Values that follow directly from others are filled in when missing: burned α
and its percentage, the α ratio, the liquidation price and its ratio, low%, and
the equilibrium price (the point where α in the pool equals α held). Nothing
else is calculated. `burnpct` in today's JSON is the burned share of *total*
subnet emission, not the miner burn percentage, so it is not used for that
column.

Neither of today's files has the moving price, so the m.price and dereg
columns only appear once the backend adds `moving_price`. With it and
`registered_at`, `dereg` shows `now` for the subnet that would be pruned next:
the lowest moving price among subnets past their immunity, with the earliest
registration winning a tie (`get_network_to_prune` in subtensor).

Markers after the subnet number, derived from `registered_at`:

- `💀` registered after `TaoInRefundDeploymentBlock`: on deregistration the pool's
  α counts in the payout, which dilutes holders. The tooltip shows the remaining
  immunity.
- `+` younger than a year, so the owner cannot be taken over yet.

The chain constants behind them (`networkImmunityPeriod`,
`taoInRefundDeploymentBlock`, `takeoverAge`) are in `public/config.js`. A
backend can override them with top-level JSON keys of the same name. Optional
top-level `emission`, `root_selling`, `alpha_burn` and `locked_increase`
(τ/block) complete the summary line under the table.

## Configure

`public/config.js` sets the data URLs, the poll interval, the staleness
threshold, the chain constants and the chart link. To change them in Docker,
mount your own copy over `/usr/share/nginx/html/config.js`.

## Test

```sh
node --test
```

`test/fixtures` holds dtaostats.io captured at block 9645305: the page (default
view and `priced.html`), the JSON and the CSV. The moving price is taken from
the page, because neither file has it. One tooltip number differs by one in its
last digit: the old script works from slightly more precise internal values, and
`9848.25` rounds differently. The test allows for that; the visible text has to
match exactly.

## Changes from the classic page

- The heading row stays at the top while scrolling, and the sorted column is shown in
  inverse video.
- Sorting happens in place, without a page load per column.
- The filter prompt, the staleness note and the error line (`bash: ...`) when data
  cannot be loaded.
- Keyboard row navigation and visible focus indicators for the filter and links.
- Columns line up, and every heading sits exactly over its column. On the classic
  page the heading spacing is approximate, prices of 10 mτ/α and more and protocol
  α of 100k and more print one character wider, and the 💀 is wider than two
  characters, so rows end ragged. Here every cell and heading label is a box as
  wide as its column, and the labels are right-aligned like the numbers. The text of
  the rows is unchanged; the heading keeps its labels but not the old spacing.
- Missing values show as `-`, also in the totals, instead of 0. A filter that
  matches nothing says so, and a failed CSV or JSON is fetched again on the next poll.
- Columns without data are left out instead of being printed empty.
