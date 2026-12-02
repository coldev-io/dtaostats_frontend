# dtaostats frontend

The [dtaostats.io](https://dtaostats.io) table, rebuilt as a static page that reads
`dtaostats.json` / `dtaostats.csv`. It keeps the terminal look of the original
(`date --utc`, `python tokenomics.py --step 20`, green on black, bands of five rows,
the same column headers and tooltips, taostats chart links) and adds what the
static pages could not do:

- sorting by any column with one click, as a permalink (the old `priced.html`,
  `apyu.html`, ... URLs still work)
- a filter prompt: `93`, `1-10`, `apy>100`, `underwater`, `!immune`, `pinned`
- sticky header and subnet column, phone-sized layout
- auto-refresh (pauses in background tabs), stale-data warning, changed values flash
- pin subnets you watch (click a row), choose columns, export the view as CSV
- fields the frontend does not know yet are offered as extra columns in the
  column picker, so a newer backend's output shows up without a frontend change

No build step and no npm packages: plain HTML, CSS and JavaScript modules,
served by the official nginx image.

![screenshot](docs/screenshot.png)

## Install and run

```sh
docker compose up -d
```

Open http://localhost:8080. By default the data files are fetched from
https://dtaostats.io through nginx (the browser cannot fetch them directly, the
site sends no CORS headers), cached for 20 s and shared by all visitors.

To serve your own backend's output, write `dtaostats.json` and/or
`dtaostats.csv` into `./data/`: a file there takes precedence over the upstream
one, no restart needed.

### Running the full stack

With a checkout of the Python backend (`dtaostats_python`) next to this one,
which writes `out/dtaostats.json` and `out/dtaostats.csv`:

```sh
(cd ../dtaostats_python && docker compose up -d)
DTAOSTATS_DATA_DIR=../dtaostats_python/out docker compose up -d
```

The page then shows the backend's numbers, including `m.price`, the dereg
order and its summary totals. Any directory that receives `dtaostats.json` /
`dtaostats.csv` works the same way (e.g. the output of `dtaostats_native`).

Without Docker, any static file server works:

```sh
cp /path/to/dtaostats.json /path/to/dtaostats.csv public/
python3 -m http.server -d public 8080
```

## Configuration

Set these in the environment or in a `.env` file next to `docker-compose.yml`
(see `.env.example`):

| variable | default | meaning |
| --- | --- | --- |
| `DTAOSTATS_PORT` | `8080` | host port |
| `DTAOSTATS_UPSTREAM` | `https://dtaostats.io` | base URL of `dtaostats.json` / `.csv` when `./data` has no copy (no trailing slash) |
| `DTAOSTATS_DATA_DIR` | `./data` | local directory with the data files |
| `DTAOSTATS_CACHE_SECONDS` | `20` | how long nginx reuses an upstream response for all visitors |
| `DTAOSTATS_REFRESH_SECONDS` | `60` | browser auto-refresh interval, `0` = off |
| `DTAOSTATS_STALE_SECONDS` | `600` | data older than this is flagged in red |
| `NGINX_RESOLVER` | `127.0.0.11` | DNS server nginx uses for the upstream |

The browser reads its settings from `/config.json`, which nginx generates from
these variables. Defaults and the remaining options (data source URLs, default
sort, fallback rules for the dereg column, chart URL, prompt host) are in
[`public/js/config.js`](public/js/config.js); every key there can be set in
`config.json`. Unknown keys and keys of the wrong type are ignored, with a
console warning.

## Using the page

| action | how |
| --- | --- |
| sort | click a header (ascending), click again (descending) |
| filter | type after `\| grep` or press `/`; terms are AND-ed, `!` negates |
| pin a subnet | click its row (or `*` with focus in the row); pins stay in this browser; filter `pinned` shows only them |
| columns | `[c]olumns`: presets *classic* (the original page, the default), *compact* (default on phones), *all* (adds age, underwater and every field the frontend has no column for) |
| export | `[e]xport csv`: the rows and columns shown, full precision |
| keys | `/` filter, `Esc` clear, `r` refresh, `p` pause, `c` columns, `e` export, `*` pin, `?` help |

Filter terms:

```
93   1,3,5   10-20          subnet numbers and ranges
apy>100   tao_in<=500       compare a column in the units shown (prices in mτ/α, kα in thousands)
τin>1000  kαheld>500        a column is named by id, header label or data field name
underwater dereg immune young skull pinned     flags
```

Every view is a permalink: `/?sort=tao_in&dir=desc&q=apy%3E100&hide=TH,phi`.

## Data

The page reads every source in `sources` (default: `dtaostats.json`, then
`dtaostats.csv`) and merges them per subnet; earlier sources win on conflicts.
The JSON has the block number and time, the CSV adds the remaining columns of
the original page. If one file is missing the other is used alone; if the two
come from different snapshots the CSV extras are left out (with a console
warning) rather than mixing two blocks in one row. Columns that need a field
the data does not have are hidden; some are derived instead (equilibrium price,
ratios, burn breakdown).

For a backend author, the frontend understands:

- per subnet: the fields of today's `dtaostats.json` and `dtaostats.csv`
  (also under their unit-less JSON names such as `yield_per_day`), plus
  `moving_price` (enables `m.price`) and the dereg fields `dereg_rank`,
  `immune`, `immune_days_left`, `dereg_unfavorable` (💀), `takeover_possible`
  (`+`), `age_days`. Without them the dereg markers are inferred from
  `registered_at` with rules read off dtaostats.io;
- any other per-subnet field: offered as a generic column in the column
  picker (numbers get one precision per column, booleans show `yes`);
- top-level totals, printed in the original's wording on the summary line:
  `emission_per_block`, `root_selling_per_block`, `burned_per_block`,
  `locked_increase_per_block`, then `chain_buy_per_block`,
  `tao_injected_per_block`, `alpha_burned_total`, `dereg_next`; any other
  top-level scalar is appended as `key value`;
- the layouts `{"sn1": {...}}`, `{"subnets": [{"netuid": 1, ...}]}` and
  `{"subnets": {"sn1": {...}}}`.

Schema drift is reported once in the browser console (`dtaostats:` prefix):
missing columns, new fields, non-numeric values in numeric columns, a source
that fails or recovers.

## Tests

```sh
docker compose run --rm test        # or, with Node >= 22: node --test 'tests/*.test.mjs'
```

The tests cover parsing, merging, formatting, derivations, filtering, sorting,
URL state and HTML escaping. The column tests compare the output with the rows
dtaostats.io printed for the same snapshot (fixtures in `tests/fixtures/`).

## Layout

```
docker-compose.yml           nginx (web) + node (tests, profile "test")
nginx/default.conf.template  site config: static files, data proxy + cache, /config.json
public/
  index.html, style.css      page and terminal styling
  js/main.js                 wiring: loading loop, state, events
  js/config.js               defaults, config.json merge
  js/data.js                 fetch, JSON/CSV parsing, merging
  js/columns.js              column registry (labels, tooltips, formats)
  js/derive.js               values computed from other fields (dereg markers, equilibrium)
  js/query.js                filter language, sorting, URL state
  js/view.js                 HTML builders
  js/format.js, js/log.js    number/date formatting, de-duplicated console logging
tests/                       node:test unit tests and fixtures
data/                        optional local dtaostats.json / .csv (git-ignored)
```

Design notes: [DESIGN.md](DESIGN.md).

## License

MIT-0, see [LICENSE](LICENSE).
