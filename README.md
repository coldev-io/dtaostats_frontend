# dtaostats frontend

The page of [dtaostats.io](https://dtaostats.io) as a static frontend. It reads
`dtaostats.json` in the browser and prints the subnet table the way the site
does: a terminal session someone left open, fixed-width, green on black,
numbers first.

Plain HTML, CSS and JavaScript modules. No framework, no packages, no build
step: the files in `web/` are what the browser runs. Any browser from 2022 or
later will do.

## Quick start

```sh
docker compose up -d
```

Open <http://localhost:8080>. The page shows the snapshot in `sample/`
(block 9640282). The red `# stale: ...` behind the date is expected, the
snapshot is old.

Without Docker any static file server will do, for example from this directory:

```sh
python3 -m http.server 8080
```

and open <http://localhost:8080/web/?data=../sample/dtaostats.json>.

## Using the page

- Click a column header to sort by that column, click it again to reverse.
  Hover over a header, or over some of the values, for an explanation.
- Type subnet numbers behind `--sn` to narrow the table: `1,19,64-70`, `100-`, `-20`.
- Click a subnet number to mark its row.
- Sorted by `m.price`, the deregistration order, the table leaves out the
  subnets that are still immune, as the original does.
- Sort, filter and marked row are part of the address
  (`/?sort=tao_ind&sn=1-70#sn64`), so a view can be bookmarked or shared and
  the back button works. With the nginx configuration of this repository the
  addresses of the old pages (`/priced.html`, `/tao_inu.html`, ...) lead to
  the same sort.
- The page asks for new data every 12 seconds and updates in place; sort,
  filter, scroll position and marked row stay as they are. Trouble shows up as
  a red shell comment behind the date: `# stale: 31 min old`,
  `# refresh failed (dtaostats.json: HTTP 503)`.

## Showing live data

The page loads `dtaostats.json` from the directory it is served from.

1. **With Docker.** Point `DTAOSTATS_DATA` at the directory the backend writes to:

   ```sh
   DTAOSTATS_DATA=/var/www/html docker compose up -d
   ```

   nginx serves the `.json` and `.csv` files of that directory, read-only, as
   if they were next to the page. Nothing else in the directory is served.

2. **Without Docker.** Copy the contents of `web/` into the directory that
   holds `dtaostats.json` and is already served by a web server. A backend that
   still writes its own `index.html` there would overwrite the page; use a
   directory of its own in that case.

3. **Data somewhere else.** Set `dataUrl` in `web/config.js`. If that is
   another host, it has to allow the request (CORS) and the `connect-src` of
   the Content-Security-Policy in `nginx.conf` has to name it.

The backend should replace the file in one step (write a temporary file, then
rename it). A half-written file is reported as `not a JSON object`; the table
keeps the previous numbers until the next check.

To try the page with current numbers before a backend exists, refresh the sample:

```sh
curl -o sample/dtaostats.json https://dtaostats.io/dtaostats.json
curl -o sample/dtaostats.csv https://dtaostats.io/dtaostats.csv
```

## Input

`dtaostats.json` is an object with `time` (unix seconds), `block` and one
object per subnet under the key `sn<N>`.
[web/js/normalize.js](web/js/normalize.js) is the only file that knows field
names; everything else works with the row model it returns. Fields are looked
up by name, so both layouts below work, and so does a file that mixes them.

### The files dtaostats.io publishes today

| Read from | Fields |
| --- | --- |
| `dtaostats.json` | `price`, `trading_price`, `low_price`, `tao_in`, `alpha_in`, `alpha_out`, `alpha_held`, `alpha_burned`, `tao_locked`, `tao_dereg_excess`, `liq_price`, `root_prop`, `yield_4wpct`, `burnpct` |
| `dtaostats.csv` | `registered_at`, `eq_price`, `alpha_protocol`, `yield_per_day%`, `yield_per_week%`, `yield_per_4week%`, `yield_per_year%`, `price_drop_one_day%`, `price_drop_one_week%`, `price_drop_four_weeks%`, `net_yield_per_4week%`, `miner_burn`, `est_yield_per_4week%` |

This JSON has no yields or price drops, so the page also reads
`dtaostats.csv` from the same place and merges the two by subnet. A field is
looked up in the JSON first and in the CSV line second, under the same name.
The CSV is no longer requested once the JSON carries `yield_per_year%`.

### Schema 2

The layout the Python backend of this project writes (`meta.schema` is 2). It
keeps the fields above and adds what the original page shows but the files of
today lack. Everything is in the JSON; the CSV is not requested.

| On the page | Read from |
| --- | --- |
| `DPY WPY FPY` | `sn<N>.proj.<horizon>.<scenario>.yield_pct`, for the horizons of 7200, 50400 and 201600 blocks in `meta.horizons` and the first scenario in `meta.scenarios` |
| `APY` | the four-week yield times 365.25/28, as the original computes it |
| `d/w/4w pricedrop` | `price_chg_pct` of the same projections, with the sign turned |
| `4w yld` | `net_yield_pct` of the four-week projection |
| `4w est` | `yield_4wpct` |
| miner `burn%` | `miner_burned`, as a percentage |
| `m.price` | `moving_price` |
| `dereg` | `now` for the subnet whose `prune_rank` is 1 |
| 💀 and its tooltip | `unfavorable_dereg`, `immune_blocks` |
| last line | `block_emission`, `chain_buy`, `burned_tao` and `locked_increase` of `meta.network`; also `root_selling`, should a backend report it |

`sample/dtaostats-schema2.json` is such a file, for the block after the one in
`sample/dtaostats.json`: <http://localhost:8080/?data=dtaostats-schema2.json>.
A horizon the file does not have leaves its column blank.

A value that is missing, or is not a number, prints as blanks of the same
width. The page never prints `NaN` or `undefined`, and nothing from the files
is ever inserted as HTML.

## Configuration

[web/config.js](web/config.js), read by the browser on every page load:

| Key | Default | Meaning |
| --- | --- | --- |
| `dataUrl` | `dtaostats.json` | the JSON to show, relative to the page; a `.csv` shows the CSV alone |
| `csvFallback` | `true` | read the `.csv` of the same name while the JSON lacks yields; set to `false` if there is no CSV. A schema 2 file never needs it |
| `refreshSeconds` | `12` | seconds between checks for new data, `0` loads once |
| `staleSeconds` | `900` | age from which data is flagged as stale, `0` never flags |
| `taostatsUrl` | `https://taostats.io/subnets/` | a price links to `<taostatsUrl><N>/chart` |
| `align` | `true` | widen a column when a value does not fit; `false` gives the widths of the original page |

In the address: `?sort=<column>d` or `<column>u` (the column keys of
`columns.js`, the names of the old pages), `&sn=<list>`, `#sn<N>`, and
`&data=<path>` to show another file of the same site, for instance a kept
snapshot (`?data=archive/9640282.json`).

For `docker compose`, from the environment or a `.env` file:

| Variable | Default | Meaning |
| --- | --- | --- |
| `DTAOSTATS_DATA` | `./sample` | directory with the data files; an absolute path or one starting with `./` |
| `DTAOSTATS_PORT` | `8080` | port on the host |

nginx in the container runs as its own user, so the files have to be readable
by others. If the page answers 403: `chmod -R a+rX web sample`.

## Files

```
docker-compose.yml   the official nginx image serving web/ and the data directory
nginx.conf           site configuration: types, caching, security headers, old addresses
web/
  index.html         the prompt lines; the table is filled in by the scripts
  style.css          the look of the original page
  config.js          settings
  js/
    main.js          wiring: address -> view, polling, redraw
    normalize.js     input files -> row model (the only place with field names)
    columns.js       the table: one entry per column
    table.js         row model + view -> lines of text parts
    dom.js           text parts -> DOM, updated in place
    format.js        number, date and width helpers
    sort.js          sort names and ordering
    filter.js        the --sn list
    csv.js           CSV parser
    loader.js        fetches and merges the files
    poller.js        refresh timer
    urlstate.js      view <-> page address
sample/              dtaostats.json and dtaostats.csv of block 9640282, as dtaostats.io served them;
                     dtaostats-schema2.json of block 9640283, as the Python backend writes it
test/                node --test; fixtures/ holds the text of the live page for that block
tools/render-text.js prints the table as plain text
package.json         tells node the scripts are modules; no dependencies
```

## Columns

The table is the list `COLUMNS` in [web/js/columns.js](web/js/columns.js), one
entry per column, left to right:

```js
{
	key: 'tao_in', gap: 7, label: 'τ in', title: 'τ in the LP', width: 9, desc: true,
	sort: (r) => r.taoIn,
	cell: (r) => [text(num(r.taoIn, 8, 1, ' '))],
},
```

`key` names the column in `?sort=`. `gap`, `label` and `title` are the spaces
before the header text, the text and its tooltip. `width` is the number of
characters a cell takes. `sort` returns the value to sort by, `desc: true`
lists high values first on the first click, and a column without `sort` gets
no link. `cell` returns the text for one row; `num(value, width, decimals,
prefix, suffix)` formats like `printf("%w.df")` and returns blanks when the
value is missing.

To add a column, put the field into the row model in `normalize.js` and add an
entry here. Keep `gap` plus the length of `label` equal to `width`, so the
columns to its right stay under their headers. The layout tests pin the table
of the original page (215 characters, text equal to the capture) and have to
change with it.

## Tests

```sh
npm test        # the same as: node --test
```

Node 22 or newer; nothing to install. The tests cover the formatters, the CSV
parser, the normaliser, sorting, filtering, the layout, the DOM updates
(against a minimal stand-in for the DOM), loading and merging (with a fake
`fetch`), the refresh timer (with mock timers) and the address handling.

`test/table.test.js` lays out the sample with `align: false` and compares it,
line for line, with the text of dtaostats.io for the same block
(`test/fixtures/live-page.txt`); the three kinds of values that are in neither
file are added from `test/fixtures/live-extra.json`, under their schema 2
names. The schema 2 sample is laid out as well and checked against the
figures of its document.

`tools/render-text.js` prints what the page would show, for diffing against
another renderer:

```sh
node tools/render-text.js sample/dtaostats.json sample/dtaostats.csv --sort priced --sn 1-20
```

## Design choices

- **Nothing to install or build.** The only moving part in production is a
  static file server, and the scripts in `web/js` are short enough to read.
- **One place per kind of knowledge.** Field names live in `normalize.js`, the
  table in `columns.js`. The layout is a pure function from data to lines of
  text, which is why it can be tested, and compared with the original,
  without a browser.
- **The files are treated as untrusted.** Values reach the page as text nodes
  and attribute values only. Numbers too large to be amounts are dropped, and
  the one piece of text taken from a file, a scenario name, is cut short.
  `?data=` accepts files of the same site only, so a link cannot make the page
  show someone else's numbers. The policy in `nginx.conf` allows the page its
  own scripts, style sheet and data, nothing else.
- **The view lives in the address.** Sort, filter and marked row are kept
  there and nowhere else, so reload, back, bookmarks and shared links all do
  what one expects.
- **Refreshing is cheap and quiet.** Requests are conditional (an unchanged
  file is a 304 without a body), stop while the tab is hidden, and never
  overlap. A refresh changes text in place instead of rebuilding the table.
- **Sparse logging.** One console line each time new data arrives (block,
  subnet count, files, duration) and one per failure, however long it lasts.

## Differences from dtaostats.io

- **One page instead of one file per sort order.** A header link sorts in
  place. The first click gives the order of the old `...d.html` page, the
  second click on the same header reverses it, and the sorted column is shown
  in reverse video. On the original every header link flips direction
  together, depending on the page one is on.
- **Columns line up.** The original lets a long value (a price from 10 mτ/α,
  protocol α from 100 kα) push the rest of its line to the right, so its lines
  are 215 to 219 characters wide. Here the column is widened for all rows.
  With `align: false` the text is identical to the original, character for
  character.
- **The command line ends in `--sn` and an input.** The original line is
  `python tokenomics.py --step 20`.
- **Notes behind the date** (stale data, failed refresh, missing CSV) are new.
- **The date** is the `time` of the JSON. The original prints the moment its
  run started, about a minute earlier.
- **`m.price`, `dereg` and the per-block rates at the end of the last line**
  (emission, root selling, burned, increase of locked τ) are blank or left out
  with the files of today, which do not hold them. A schema 2 file fills them;
  see [Input](#input). The chain no longer sells for root stakers, so such a
  file gives the τ the chain spends buying α instead: `chain buys 0.317 τ/block`.
- **The marker next to the subnet number** is derived from `registered_at`
  with the files of today: 💀 for subnets younger than 180 days (the tooltip
  gives the days left of the 60 days of immunity), `+` from 180 to 365 days.
  Both limits were read off the live pages, not taken from the generator. On
  chain the rule behind the 💀 is a fixed block, not an age, so the 180 days
  go out of date; a schema 2 file says which subnets fall under it and how
  long each stays immune, and then the page follows the file.
- **The tooltip of `d/w/4w pricedrop`** names the scenario of a schema 2
  file. The original's "due to root selling" stays for the files of today.
- **Sorted by price,** the rows whose αin:αheld ratio beats all rows above
  them are highlighted. The rule was inferred from the original `priced.html`
  and `priceu.html`, where it selects the same rows.
- **Red** marks the notes and an unreadable filter. The original style sheet
  has a red `.problem` class as well, but none of the pages captured for this
  work used it, so what triggers it there is unknown.
- **The 💀** sits in a box two characters wide, so the row stays aligned
  whatever emoji font the browser picks.
- **The disclaimer** links to the files the page actually loaded.
- **Rounding.** Numbers are formatted by JavaScript instead of Python, and the
  percentages come from the CSV, which keeps four decimals. A value exactly
  halfway between two printed numbers can differ in the last digit. None does
  in the sample.
- **On a phone** the text keeps its size and the page scrolls sideways. The
  original sets no viewport, so phones show it zoomed out.
- **Without JavaScript** the page shows a line pointing at the raw files
  instead of the table.
