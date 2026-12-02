# dtaostats frontend

The dtaostats.io page — the green-on-black terminal table of dTAO subnet
statistics — rebuilt as a static frontend that renders `dtaostats.json`
(and `dtaostats.csv`) in the browser. Same look, plus sorting on every
column, a header that stays in view, filtering, pinned rows and automatic
refresh.

No build step and no dependencies: plain HTML, CSS and JavaScript modules,
served by the official `nginx` image.

## Quick start

```sh
docker compose up -d --build
# open http://localhost:8080
```

Out of the box the page shows the live data of dtaostats.io: nginx fetches
`dtaostats.json` and `dtaostats.csv` from there through a 60-second cache,
so the upstream site sees at most one request per file per minute, however
many people have the page open, and the last good copy is served if it is
down.

### With a local backend

Anything written to `./data/` is served instead of the upstream copy:

```sh
cp /path/to/dtaostats.json ./data/     # schema 2 or legacy format
DTAOSTATS_UPSTREAM= docker compose up -d   # optional: local files only
```

A backend container can share the directory as a volume and overwrite the
file on every run (write to a temporary name and rename, so readers never see
a half-written file).

### Configuration

| setting | default | meaning |
|---|---|---|
| `DTAOSTATS_PORT` | `8080` | host port |
| `DTAOSTATS_UPSTREAM` | `https://dtaostats.io` | site to fetch data files from when they are not in `./data`; empty = local only |
| `web/js/config.js` | | data paths, refresh interval (60 s), stale threshold (15 min) |

## Features

- **Look and feel of the original**: same font, colours, zebra blocks of five
  rows, green hover, `#sn93` anchors, header and cell tooltips, the
  `date --utc` and `python tokenomics.py` prompt lines, the totals footer and
  the disclaimer.
- **Sort by any column**: click a header, click again to reverse. The sort is
  kept in the URL (`/?sort=price&dir=asc`), and the old sorted pages
  (`priced.html`, `est_yieldd.html`, ...) redirect to the matching sort, so
  existing links keep working.
- **Sticky header** while scrolling through all subnets.
- **Filter**: type into the `grep -E '…'` pattern of the command line (or press
  `/`): subnet numbers (`1 19 64`, `sn72`), names, or `pinned`. `Esc` clears.
- **Pinned rows**: click a row to highlight it; pins are remembered in the
  browser.
- **`[--wide]`**: click it in the command line for three extra columns that
  schema 2 data provides and the original page never had: TAO emission per
  day, the part of it the chain spends on chain buys, and the gamma share.
- **Auto refresh** every 60 s using conditional requests (an unchanged file
  costs a `304`). The status line shows the data source and its age, marks
  data older than 15 min as `STALE` in red, and on a failed refresh reports
  the error while keeping the last good data on screen.
- **Both data formats**: the current legacy files (JSON and CSV merged, or
  either alone) and *schema 2*, a single self-describing JSON document that
  carries every column — see [docs/schema.md](docs/schema.md). From the legacy
  files the page also derives the 💀 / + dereg markers (from the registration
  block and three chain constants, documented in `web/js/data.js`) and the
  footer's root selling and burn rates. Only the moving price, the `dereg now`
  marker that depends on it, and the emission figures of the footer need a
  schema 2 backend; until then those cells show a dash.

## Layout

```
docker-compose.yml        one service, builds the image below
Dockerfile                nginx:1.30-alpine + the files below
nginx/templates/          server config (data proxy + cache, redirects, headers)
nginx/snippets/           shared response headers (CSP, nosniff, no-cache)
web/index.html            page skeleton (prompt lines, table, footer)
web/style.css             the terminal look
web/js/main.js            state, URL, refresh loop, clicks and keys
web/js/data.js            loading and normalising legacy / schema 2 data
web/js/columns.js         column definitions: labels, tooltips, formats, sort keys
web/js/render.js          DOM rendering (text only, never innerHTML)
web/js/format.js          fixed-width number formatting
web/js/config.js          settings
tests/                    node --test suites and fixtures
docs/schema.md            the schema 2 data format
```

## Tests

```sh
node --test        # Node.js 20+, nothing to install
```

Besides unit tests for parsing, formatting and rendering, a golden test
renders every cell of every subnet from the captured `dtaostats.json` and
`dtaostats.csv` (block 9630639) and checks it against the HTML that
dtaostats.io served for the same block: values, number formats, tooltips,
dereg markers, footer totals and the default row order all match.

## Running without Docker

Any static file server works, as long as the data files come from the same
origin (dtaostats.io sends no CORS headers, so the browser cannot read them
cross-site):

```sh
mkdir -p web/data && cp /path/to/dtaostats.json /path/to/dtaostats.csv web/data/
python3 -m http.server -d web 8080
```

## Logging

- `docker compose logs -f`: one nginx access line per request; data requests
  show the cache result (`cache=HIT|MISS|STALE|UPDATING`) and the upstream
  status, so upstream load and outages are visible at a glance. Upstream
  errors go to the nginx error log (also on the container output).
- Browser console: one line per new data snapshot (source, block, subnet
  count) and one warning per failed refresh.

## Design notes

- The table is a real `<table>` styled as terminal output rather than one
  preformatted line per subnet. Each sortable header of the original page is
  one column, so combined cells such as `1.8 mτ/α=13.1%` are two adjacent
  columns rendered flush together; the four yields and three price drops got
  a column each so they can be sorted separately.
- Everything that is not data stays out of the data path: nginx proxies only
  `dtaostats.json` and `dtaostats.csv`, the page writes text with
  `textContent` only, and the Content Security Policy allows scripts, styles
  and requests from the page's own origin only.
- The legacy JSON reports miner burn as a fraction of the total emission
  (`burnpct = 0.41` when all miner emission is burned); the page converts it
  to the percentage of miner emission that the CSV and the original page
  show.
