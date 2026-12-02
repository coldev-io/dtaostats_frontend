# dtaostats frontend

The [dtaostats.io](https://dtaostats.io) page, rebuilt as a static page that reads
`dtaostats.json` / `dtaostats.csv`. It still looks like a terminal session someone
left open: `date --utc`, then `python tokenomics.py --step 20` and the original's
fixed-width lines, green on black, the same tooltips and taostats chart links. Fed
the same data, it prints every one of the original's 42 sort pages byte for byte
(tested). The only addition at first glance is a short comment after the date
(data age, next refresh, `[p]ause`, `[?]help`). Everything else is a terminal
affordance:

- the prompt line is the control: edit it to
  `python tokenomics.py --step 20 --sort tao_in --reverse | grep apy>100 !immune`
  and press Enter, or click a header; every view is a permalink (old
  `priced.html` / `apyu.html` URLs still work)
- keys: `/` grep, `t` table, `c` columns, `e` csv of the view, `r` refresh,
  `p` pause, `*` pin, `?` for the `--help` text
- auto-refresh (pauses in background tabs), stale-data warning, sticky header
- click a row to pin a subnet you watch (`grep pinned` shows only those)
- `--table` (key `t`) switches to a table with a column picker. Fields the
  frontend does not know yet show up there without a frontend change
- phones get compact fixed-width lines; screen readers get a hidden table
  with a caption instead of the padded text; a skip link leads to the numbers

No build step and no npm packages: plain HTML, CSS and JavaScript modules,
served by the official nginx image.

![screenshot: the default view, fed by the Python backend](docs/screenshot.png)

![screenshot: --sort tao_in --reverse --table | grep apy>40](docs/table-view.png)

<img src="docs/phone.png" alt="screenshot: the compact lines on a phone" width="300">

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

Press `?` for the `tokenomics.py --help` text: options, grep terms, markers
and keys. Every view is a permalink, e.g. `/?sort=tao_in&dir=desc&q=apy%3E100`
(add `&view=table` for the table). Schema drift (missing columns, new fields, bad values, a failing source) is
reported once in the browser console with a `dtaostats:` prefix. What the page
reads from the data files is described in [DESIGN.md](DESIGN.md#data-contract).

## Tests

```sh
docker compose run --rm test        # or, with Node >= 22: node --test 'tests/*.test.mjs'
```

The tests cover parsing, merging, formatting, derivations, filtering, sorting,
the command line, URL state and HTML escaping. The fidelity tests feed the
JSON and CSV dtaostats.io served at one block and compare the output with the
42 sort pages it printed at that block: every header and row line byte for
byte, every row order (`tests/sortpages.test.mjs`), plus the table cells of an
earlier snapshot. A stylesheet test keeps out rounded
corners, shadows, animation other than the cursor, and colours outside the
original palette.

## Layout

```
docker-compose.yml           nginx (web) + node (tests, profile "test")
nginx/default.conf.template  static files, data proxy + cache, /config.json
public/index.html, style.css page and terminal styling
public/js/
  main.js, cli.js            page state and rendering; the tokenomics.py command line
  refresher.js, state.js     refresh loop with backoff; URL state, presets, pins
  events.js, schema.js       DOM event wiring; console reports on the data's shape
  config.js, data.js         defaults and config.json; fetch, parse, merge
  columns.js, derive.js      column registry; values computed from other fields
  query.js, view.js          filter language and sorting; table HTML
  textview.js                the original's fixed-width lines (the default view)
  format.js, log.js          number/date formatting, de-duplicated console logging
tests/                       node:test unit tests and fixtures
data/                        optional local dtaostats.json / .csv (git-ignored)
```

## License

MIT-0, see [LICENSE](LICENSE).
