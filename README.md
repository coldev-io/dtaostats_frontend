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
- a `[t]ext` view that prints the original fixed-width lines, character for character
- fields the frontend does not know yet are offered as extra columns in the
  column picker, so a newer backend's output shows up without a frontend change

No build step and no npm packages: plain HTML, CSS and JavaScript modules,
served by the official nginx image.

![screenshot: the classic view, fed by the Python backend](docs/screenshot.png)

![screenshot: the same data in the text view, ?view=text](docs/text-view.png)

## Install and run

```sh
docker compose up -d
```

Open http://localhost:8080. Out of the box this is a demo: with no local data
files, nginx fetches them from https://dtaostats.io (the browser cannot,
since the site sends no CORS headers), caches them for 20 s and shares them
with all visitors.

To show your own backend's numbers, put `dtaostats.json` and/or
`dtaostats.csv` in `./data/`, or point `DTAOSTATS_DATA_DIR` at the directory
your backend writes to. A local file wins over the upstream and needs no
restart. With the Python backend (`dtaostats_python`) checked out next to
this repository:

```sh
(cd ../dtaostats_python && docker compose up -d)    # writes out/dtaostats.{json,csv}
DTAOSTATS_DATA_DIR=../dtaostats_python/out docker compose up -d
```

The page then shows the backend's `m.price`, the dereg order and its summary
totals, as in the screenshot.

Without Docker, any static file server works. Use your backend's files, the
test fixtures, or a sample copy:

```sh
curl -o public/dtaostats.json https://dtaostats.io/dtaostats.json   # or: cp tests/fixtures/dtaostats.* public/
python3 -m http.server -d public 8080
```

## Configuration

Set these in the environment or in a `.env` file next to `docker-compose.yml`
(see `.env.example`):

| variable | default | meaning |
| --- | --- | --- |
| `DTAOSTATS_PORT` | `8080` | host port |
| `DTAOSTATS_DATA_DIR` | `./data` | local directory with the data files |
| `DTAOSTATS_UPSTREAM` | `https://dtaostats.io` | base URL of `dtaostats.json` / `.csv` when the data directory has no copy (no trailing slash) |
| `DTAOSTATS_CACHE_SECONDS` | `20` | how long nginx reuses an upstream response for all visitors |
| `DTAOSTATS_REFRESH_SECONDS` | `60` | browser auto-refresh interval, `0` = off |
| `DTAOSTATS_STALE_SECONDS` | `600` | data older than this is flagged in red |
| `NGINX_RESOLVER` | `127.0.0.11` | DNS server nginx uses for the upstream |

The browser reads its settings from `/config.json`, which nginx generates from
these variables. Defaults and the remaining options (data source URLs, default
sort, fallback rules for the dereg column, chart URL, prompt host) are in
[`public/js/config.js`](public/js/config.js). Every key there can be set in
`config.json`. Unknown keys and wrong types are ignored with a console warning.

## Using the page

| action | how |
| --- | --- |
| sort | click a header (ascending), click again (descending) |
| filter | type after `\| grep` or press `/`; terms are AND-ed, `!` negates. The grammar is in the page's `[?] help` |
| pin a subnet | click its row (or `*` with focus in the row); pins stay in this browser; filter `pinned` shows only them |
| columns | `[c]olumns`: presets *classic* (the original page, the default), *compact* (default on phones), *all* (adds age, underwater and every field the frontend has no column for) |
| text view | `[t]ext`: the original's fixed-width lines; filter, sort and pins still apply |
| export | `[e]xport csv`: the rows and columns shown, full precision |

Every view is a permalink: `/?sort=tao_in&dir=desc&q=apy%3E100&hide=TH,phi`.
Schema drift (missing columns, new fields, bad values, a failing source) is
reported once in the browser console with a `dtaostats:` prefix. What the page
reads from the data files is described in [DESIGN.md](DESIGN.md#data-contract).

## Tests

```sh
docker compose run --rm test        # or, with Node >= 22: node --test 'tests/*.test.mjs'
```

The tests cover parsing, merging, formatting, derivations, filtering, sorting,
URL state and HTML escaping. The fidelity tests compare the table cells and the
text view with what dtaostats.io printed for the same snapshot
(`tests/fixtures/`). The text view must match byte for byte.

## Layout

```
docker-compose.yml           nginx (web) + node (tests, profile "test")
nginx/default.conf.template  static files, data proxy + cache, /config.json
public/index.html, style.css page and terminal styling
public/js/
  main.js                    page state and rendering
  refresher.js, state.js     refresh loop with backoff; URL state, presets, pins
  events.js, schema.js       DOM event wiring; console reports on the data's shape
  config.js, data.js         defaults and config.json; fetch, parse, merge
  columns.js, derive.js      column registry; values computed from other fields
  query.js, view.js          filter language and sorting; table HTML
  textview.js                the original's fixed-width lines
  format.js, log.js          number/date formatting, de-duplicated console logging
tests/                       node:test unit tests and fixtures
data/                        optional local dtaostats.json / .csv (git-ignored)
```

## License

MIT-0, see [LICENSE](LICENSE).
