# dtaostats frontend (power user)

A static page that renders `dtaostats.json` and `dtaostats.csv` the way
[dtaostats.io](https://dtaostats.io) does, and then lets you work with the
numbers from the keyboard like in `less` or `vi`: move a cursor over the
subnets, open one to see every number behind its line, pin the ones you
watch, choose the columns, grep, sort, and keep it all in the address to
share. Plain HTML, CSS and JavaScript modules, served by the official nginx
image; no build step, nothing to install.

Until you press a key, the screen is the live page, line for line.

## Run

```sh
docker compose up -d        # http://localhost:8080
```

The data files are served at `/dtaostats.json` and `/dtaostats.csv`, as on
dtaostats.io:

1. from `./data/` when the backend has written them there (mount or copy its
   output into `./data`; write to a temporary name and rename, so a reader
   never sees half a file);
2. otherwise from `DTAOSTATS_UPSTREAM` (default `https://dtaostats.io`),
   through a 30 s cache that keeps serving the last good copy for a day if
   the upstream fails.

A local file is never mixed with an upstream one: if only one of the two
files is in `./data`, the page uses just that one.

| Setting | Default | |
|---|---|---|
| `PORT` | `8080` | host port |
| `DTAOSTATS_UPSTREAM` | `https://dtaostats.io` | fallback for missing data files; empty = `./data` only |
| `?watch=N` in the address | `60` | seconds between checks for new data, `0` = off |

`docker compose logs` shows each request; the `X-Data-Source` response
header of a data file says `local` or `upstream HIT|MISS|EXPIRED|STALE`.
`/healthz` answers `ok` (used by the compose healthcheck).

Without Docker, any static server works if the data files sit next to
`index.html`, e.g. `cp data/* www/ && python3 -m http.server -d www`; only
reloading a sorted page such as `/priced.html` needs the nginx rule that maps
those names to `index.html`.

## What matches the live site

The page is the live page's HTML, generated in the browser:

- the same document: `<!DOCTYPE html5>` (which puts browsers in the same
  quirks mode as the original), dtaostats.io's `style.css` with a few rules
  appended for what is new, every line in `white-space: pre`;
- the prompt lines, the header with its links and tooltips, one `<i>` line
  per subnet with its `#snN` anchor, taostats link, market cap, 💀 / `+`
  markers, burn and liquidation tooltips, the totals line and the disclaimer;
- all 44 page names: `/` is `est_yieldu.html`; `<column>d.html` and
  `<column>u.html` are the two directions of each column, a "d" page links
  its headers to the "u" pages and back; equal values keep the order the
  live site gives them; the price pages highlight the same rows.

Checked against captures of dtaostats.io (see Tests): given the values
the page shows but the files do not hold, the generated body equals the
captured body **byte for byte on all 43 pages** of block 9,651,298, row
order and highlights included.

The files lack four things the live page prints, so these show `-` until a
backend writes them (see Data):

| Live page | Why not from the files | Here |
|---|---|---|
| m.price column, and the order of the m.price pages | moving price is in neither file | `-`; m.price pages list the non-immune subnets by price |
| dereg column (`now`, `16H`) | not in the files | blank; `now` is worked out when moving prices are given |
| `emission` and `increase of locked τ` in the totals line | chain figures, not in the files | `-` |
| the time of `date --utc` | the live page prints when the script started | the JSON's `time` (the CSV file's date when there is no JSON) |

Everything else on a line is in the files or follows from them:

- `low%`, `burn%`, `αin:αheld`, `ratio` are recomputed from full-precision
  inputs (the CSV rounds them to 4 decimals);
- `eqpr` and the liquidation tooltip ("selling 751.2 kα for 6856.9 τ would
  lead to equilibrium ...") are the trade that leaves as much α in the pool
  as is held, priced as a full-range liquidity position: L = √(τ_in·α_in)
  moving √price from √(trading price) to √(eqpr), τ = L·(√p0 − √p1),
  α = L·(1/√p1 − 1/√p0) (plain τ_in·α_in arithmetic is 0.1 τ off on a few
  lines); under 1 kα it reads "price is (roughly) equal to liquidation
  price", as the live page does;
- tr.price is the JSON's `trading_price` (alpha_sqrt², as the header
  tooltip says), `price` when there is none;
- the market cap is price × (α in + α held);
- 💀 marks subnets registered from block 8,409,860 on (the live page puts
  the switch between 8,238,082 and 8,409,860; no subnet registered in that
  gap), with the days left of 60-day immunity; `+` marks other subnets in
  their first 365 days; both need `registered_at` (CSV) and `block` (JSON);
- root selling is Σ price × root_prop × 41 % and burned is
  Σ price × miner burn × 41 %, both τ per block;
- DPY, WPY and FPY are taken from APY / 365.25 × 1, 7, 28 when they agree
  with the CSV, so `%.1f` rounds the way the live page does on values such
  as 0.3500;
- numbers print exactly as Python's `%W.Pf` (round half to even on exact
  ties, `-0.0`), and a value too wide for its slot pushes the rest of the
  line, as on the live page.

Each of these rules is a named constant or a commented function in
`www/js/derive.js`.

Known gaps besides the four above: the CSV rounds to 4 decimals, so a value
that lands exactly on x.x5000 can print one tenth off the live page (three
lines in the captures), and two subnets whose rounded values are equal can
swap places on that column's sort page; the JSON's full-precision value is
used wherever it has one, so a backend that writes all columns to the JSON
closes this. And the rules above are read off the live page; a subnet that
registers between blocks 8,238,082 and 8,409,860 cannot happen any more,
but the 1 kα "roughly equal" limit and the 365-day `+` could be off by a
little at their edges.

## What is new

All of it stays out of sight until used.

### Keys

With an empty prompt:

| Key | |
|---|---|
| `j` / `↓`, `k` / `↑` | move the cursor down / up the lines (it looks like the mouse hover) |
| `g`, `G` | first, last line |
| `Enter` or `o` | `show` the subnet under the cursor |
| `p` | pin / unpin it |
| `/` | start a `grep` |
| `:` or any other letter | start a command; from then on every key types |
| `?` | help |
| `Esc` | drop the cursor and the grep |

While typing: `Enter` runs, `Esc` cancels, `↑` / `↓` recall earlier
commands. On a touch screen, tap the prompt.

### Commands

The last line `(.venv) root@dtaostats.io:/var/www/html# ` is a prompt;
output prints above it like in a shell.

```
show SN                     every number of one subnet at full precision, with
                            its unit and where it comes from; registration, immunity
cols                        list the column groups, * = shown
cols sn price tao_in        show just these, under a header of their own
cols -apy -price_drop       hide some; cols +apy brings one back; cols all
pin 72 93 / unpin [SN...]   keep subnets at the top whatever the order (boxed)
sort [COLUMN [asc|desc]]    same as clicking a header; no COLUMN lists them
grep [PATTERN]              keep lines: "1 19 64", "120-133", "sn72", or a
                            regular expression on the line: "💀", "now"
stat                        data block, age, source (local/upstream), errors
watch [SECONDS|off]         how often to check for new data (default 60)
refresh, ls, clear, help
```

`grep` shows on the command line as `python tokenomics.py --step 20 | grep
-iE '72 93'`. With `cols`, the chosen groups are laid out as columns:
each value right-aligned to the widest value or label, headers still link
to the sort pages. With all columns on, the line is the live page's line.

### State you can share

The sort is the page name (`/priced.html`), as on the live site; grep,
columns and pins go into the query (`/tao_ind.html?pin=72,93&cols=sn,price,tao_in`),
so any view is a link. Pins and columns are also kept in the browser for
the next visit.

### Also

- **Sorting in the browser.** Header links re-sort in place; the back button
  works; `alpha_heldd.html` and `alpha_heldu.html`, 404 on dtaostats.io,
  work.
- **Auto-refresh.** The files are checked every 60 s (not while the tab is
  hidden); the page is redrawn only when the block or time changes, keeping
  scroll position, cursor, sort, grep, pins and the `#snN` mark.
- **Data age.** Hover over the date for the block and how old the data is;
  the date turns red (the live CSS's `.problem` class) when the data is
  older than 15 minutes or a check failed.
- Either file alone is enough; what it lacks prints as `-` in the width of
  its column.

## Data

`www/js/data.js` reads both files and merges them by subnet; where both have
a value the JSON wins. The file order (by price) decides the order of equal
values when sorting, as on the live site.

| Shown as | JSON | CSV |
|---|---|---|
| tr.price | `trading_price`, else `price` | `price` |
| low price | `low_price` | `low_price` |
| eqpr | – (derived) | `eq_price` |
| τ in, kαin, kαheld, kαbrnd | `tao_in`, `alpha_in`, `alpha_held`, `alpha_burned` | same |
| /prot | – | `alpha_protocol` |
| burn tooltip | `alpha_out` | `alpha_out` |
| τlocked, τde, liq price, prop | `tao_locked`, `tao_dereg_excess`, `liq_price`, `root_prop` | same |
| DPY WPY FPY APY | – | `yield_per_day%` ... `yield_per_year%` |
| d/w/4w pricedrop | – | `price_drop_one_day%` ... `price_drop_four_weeks%` |
| 4w yld | – | `net_yield_per_4week%` |
| burn% (miner) | `burnpct` (share of all α: 0.41 = 100 %) | `miner_burn` |
| 4w est | `yield_4wpct` | `est_yield_per_4week%` |
| 💀 / + | `block` | `registered_at` |

A backend can fill the gaps with these optional fields, in either file
(per subnet) or at the top level of the JSON:

| Field | Where | Fills |
|---|---|---|
| `moving_price` | per subnet, τ/α | m.price, the m.price pages, `now` |
| `dereg` | per subnet, text | dereg column (`now`, `16H`, ...) |
| `registered_at` | per subnet, block | 💀 / `+` from the JSON alone |
| `emission`, `locked_increase` | top level, τ/block | the totals line |
| `root_selling`, `burned` | top level, τ/block | used instead of the derived sums |

Any per-subnet field may use the CSV's column name in the JSON too
(`eq_price`, `alpha_protocol`, `yield_per_day%`, ...). Besides today's
`"sn93": {...}` entries, the JSON may list subnets under `"subnets"`, as a
list of objects with `netuid` (or `sn`) or as an object keyed by number,
in case a backend moves to a new schema.

## Tests

```sh
node --test                 # Node 20+, offline, no dependencies
```

109 tests. The fixtures in `test/fixtures/` are dtaostats.io captures: for
each, `dtaostats.json`, `dtaostats.csv` and the HTML the site served at the
same block.

- `golden.test.js`: for each captured page, the files plus the four values
  they lack (read off the captured page) render to the captured body byte for
  byte; from the files alone, every line matches once m.price, dereg, the two
  footer rates and the date are blanked on both sides; and every page has the
  same rows in the same order with the same highlights. Captures: blocks
  9,651,270 (front page), 9,651,298 (all 43 pages), 9,651,373 (5 pages),
  9,651,457 (6 pages). Three lines differ, and the test pins exactly those:
  the CSV gives sn89's 4-week price drop as -5.7500 (9,651,373), sn28's as
  -12.7500 and sn43's APY as 40.7500 (9,651,457); these print -5.8%,
  -12.8%, 40.8% where the live page, working from the unrounded values,
  printed -5.7%, -12.7%, 40.7%.
- `data`, `derive`, `columns`, `fmt`, `tty`, `detail` tests: parsing (JSON
  only, CSV only, both, CRLF, quotes), the inferred rules, stable sorting
  with ties, Python number formatting, every command, `show`.
- `app.test.js` runs `www/js/app.js` against a small fake browser: start-up
  on a sorted page, header clicks, typing commands, the navigation keys,
  pins and columns in the address, stale data, missing files, no mixing of
  local and upstream files.

## Files

```
docker-compose.yml              nginx:1.27-alpine, ./www, ./data, the config below
nginx/templates/default.conf.template   data from ./data or upstream, page names, /healthz
www/index.html                  the document shell
www/style.css                   dtaostats.io's style.css, plus prompt cursor, line cursor, pins
www/js/fmt.js                   Python's %W.Pf
www/js/data.js                  reading and merging the two files
www/js/derive.js                values the files do not hold (rules documented here)
www/js/columns.js               header, page names, sort orders, highlights
www/js/render.js                the page body as HTML text, and the `cols` layout (pure, tested)
www/js/filter.js, tty.js        grep and the commands (pure, tested)
www/js/detail.js                `show` (pure, tested)
www/js/app.js                   fetch, refresh, draw, keys, address and storage
test/                           node --test suites, fixtures, helpers
```

## License

MIT-0, see `LICENSE`.
