# dtaostats frontend

The dtaostats.io page, rebuilt as a small static site that reads `dtaostats.json`
(and `dtaostats.csv` when present) and keeps the look of today's page: the shell
transcript, Courier on black, green figures, zebra bands of five rows, tooltips on
every header, 💀 dereg markers.

No framework, no build step, no dependencies: plain HTML, CSS and ES modules served by
the official `nginx` image.

## Run

```sh
docker compose up -d          # http://localhost:8080
```

By default the data comes from https://dtaostats.io (proxied and cached for 30 s, so the
browser never needs CORS). To show your own backend's files, point the data directory at
its output; files there win over the upstream:

```sh
DTAOSTATS_DATA_DIR=../dtaostats_python/data docker compose up -d
```

| variable | default | |
|---|---|---|
| `DTAOSTATS_PORT` | `8080` | port on this machine |
| `DTAOSTATS_DATA_DIR` | `./data` | directory with `dtaostats.json` / `dtaostats.csv` |
| `DTAOSTATS_UPSTREAM` | `https://dtaostats.io` | where the files come from when that directory has none |
| `DTAOSTATS_REFRESH_SECONDS` | `60` | how often open pages reload the data |

Without Docker, Python 3.9+ serves it the same way:

```sh
python3 scripts/serve.py                      # http://127.0.0.1:8080, data from dtaostats.io
python3 scripts/serve.py --data-dir ../dtaostats_python/data
```

## Using it

- **Sort:** click a column header; click it again to reverse. The address follows the old
  page names (`/priced.html`, `/est_yieldu.html`, ...), so existing links and bookmarks
  still work, and `#sn93` still highlights a subnet.
- **Filter:** press `/` and type subnet numbers, ranges or names (`93 1-10 apex`);
  `Esc` clears. The command line shows it as `| grep`.
- **Details:** click a row to list every field the data has for that subnet.
- **Live:** the page reloads the data every minute and flashes the date line when a new
  block arrives. A stale file or a failed load is shown in red, in the terminal's words.
- The header and subnet column stay in view while scrolling; the page works on phones.

## Data

Today's files from dtaostats.io work as they are. The rebuilt backends
([python](https://github.com/coldev-io/dtaostats_python),
[native](https://github.com/coldev-io/dtaostats_native)) write the same files with more
fields, and the page uses them when present: `moving_price` (the `m.price` column),
`dereg_rank` (the `dereg` column), subnet names (searchable, and in the SN tooltip),
the equilibrium trade (tooltip on `liq price`) and network totals (the `block #` line).
Columns whose data is absent are left out rather than shown empty. The 💀 marker follows
the chain's dissolution rule: subnets registered after block 8,334,450 share the pool's
τ with the pool's own α when dissolved.

## Layout

```
site/index.html, site/style.css   the page
site/js/app.js                    loading, polling, sorting, filtering, events
site/js/model.js, csv.js          JSON + CSV -> one record per subnet, derived fields
site/js/columns.js                every column: header, tooltip, width, format, sort key
site/js/view.js, format.js        HTML of rows, header, details; fixed-width numbers
site/js/filter.js                 the grep filter
nginx/default.conf.template       old page names, data proxy, security headers
```

## Tests

```sh
node --test
```

Node's built-in runner, no packages. The tests check that every cell and header label is
exactly its column's width (so the grid never drifts), the number formats against today's
page, the JSON/CSV merge, the dereg rule, sorting, filtering and the old page names.
