# dtaostats frontend (minimal)

dtaostats.io's page, drawn in the browser from `dtaostats.json` and
`dtaostats.csv`. One JavaScript module of about 300 lines, dtaostats.io's
own `style.css`, and the official nginx image. No build step, no
dependencies, nothing new on the screen.

This variant reproduces the live page and adds only what keeps it useful
when it is static: sorting without a round trip to the server and a page
that refreshes itself. There is no command line, no filter, no extra
markup: if you know dtaostats.io, there is nothing to learn.

## Run

```sh
docker compose up -d        # http://localhost:8080
```

`/dtaostats.json` and `/dtaostats.csv` are served from `./data/` when the
backend writes them there, else fetched from `DTAOSTATS_UPSTREAM` (default
`https://dtaostats.io`; empty = local only) through a 30 s cache that
serves the last good copy for a day if the upstream fails. A local file is
never mixed with an upstream one. `PORT` sets the host port (8080). The
`X-Data-Source` header of a data file says `local` or `upstream ...`;
`/healthz` answers `ok`.

Without Docker: copy the two files into `www/` and serve it with any static
server (`python3 -m http.server -d www`). Reloading a sorted page such as
`/priced.html` needs the nginx rule that maps those names to `index.html`.

## What matches dtaostats.io

The page is generated as the HTML dtaostats.io serves: the same
`<!DOCTYPE html5>` (same quirks-mode rendering), the same `style.css`
byte for byte (one rule in `index.html` marks the `#snN` row after a redraw), the same prompt lines, header links and tooltips, one `<i>`
line per subnet with the same anchors, taostats links, market caps, 💀 and
`+` markers with their tooltips, burn and liquidation tooltips, the totals
line, the disclaimer, and the same 44 page names (`/` = `est_yieldu.html`,
`<column>d.html` / `<column>u.html`) with the same row order, ties and
highlighted rows.

Tested against pages captured from dtaostats.io together with the data
files of the same block: given the four things the files do not carry, the
generated page body equals the captured one byte for byte on all 43 pages
of block 9,651,298.

What the files do not carry, and so shows `-` (or blank) until a backend
writes it:

| On the live page | Here, from the current files | Filled by (optional field) |
|---|---|---|
| m.price | `-` | `moving_price` per subnet |
| m.price page order | non-immune subnets by price | `moving_price` |
| dereg column | blank | `dereg` per subnet (or `now` from `moving_price`) |
| emission, increase of locked τ | `-` | top-level `emission`, `locked_increase` in the JSON |
| time of `date --utc` | time the JSON was written | – |

Everything else follows from the files. The rules that are not obvious, all
read off the live page and named as constants in `www/dtaostats.js`:

- 💀 for subnets registered from block 8,409,860, with the days left of
  60-day immunity; `+` for other subnets younger than 365 days;
- liquidation tooltip: the trade that leaves as much α in the pool as is
  held, priced as a full-range position L = √(τ_in·α_in) moving √price from
  √(trading price) to √(eqpr) ("roughly equal" under 1 kα);
- tr.price is the JSON's `trading_price` (alpha_sqrt²), else `price`;
- market cap = price × (α in + α held);
- root selling = Σ price × root_prop × 41 %, burned = Σ price × miner burn
  × 41 % (τ per block);
- the four yields are one daily rate (×1, 7, 28, 365.25), taken from APY
  where it agrees with the rounded CSV;
- numbers print as Python's `%W.Pf`, half to even on exact ties.

Known gaps: the CSV rounds to 4 decimals, so a value that lands on
x.x5000 can round to the other side of the live page (three lines in the
captures, pinned in the tests), and two subnets with equal rounded values
can swap places on that column's sort page. Where the JSON has a value it
is used instead, at full precision.

## What is new

- **Sorting in the browser.** Header links re-sort the page in place and put
  the page name in the address bar, so links, reloads and the back button
  work as on dtaostats.io. `alpha_heldd.html`, a 404 on the live site, works.
- **Auto-refresh.** The data files are checked every 60 s (not in a hidden
  tab); the page is redrawn when the block changes, keeping the scroll
  position and the `#snN` mark.
- **Data age.** Hovering the date shows the block and the age of the data.
  The date turns red (the live CSS's `.problem`) when the data is more than
  15 minutes old or the last check failed.
- Either file alone is enough.

## Data

The JSON wins where both files have a value; the CSV fills the rest; the
file order decides ties when sorting. `burnpct` (share of all α emission,
0.41 = all of the miners' part) is shown as a percentage of the miners'
part, like the CSV's `miner_burn`. Optional fields a backend can add:
`moving_price`, `dereg`, `registered_at` per subnet; `emission`,
`locked_increase`, `root_selling`, `burned` (τ per block) at the top level
of the JSON.

## Tests

```sh
node --test        # offline, Node 20+, no dependencies: 72 tests
```

- `golden.test.js`: each captured page byte for byte (given moving price,
  dereg, the two footer rates and the date, read off the page); every line
  from the files alone once those are blanked on both sides; row order and
  highlights of every page from the files alone. Captures of dtaostats.io
  with the data files of the same block: 9,651,270 (front page), 9,651,298
  (all 43 pages), 9,651,373 (5), 9,651,457 (6). Three lines differ, all
  CSV x.x5000 roundings (see Known gaps); the test pins exactly those.
- `units.test.js`: Python number formatting, page names, `date --utc`,
  merging, either file alone, stable sorting.
- `browser.test.js`: `main()` in a fake browser: the drawn page, a header
  click, stale data, missing data.

## Files

```
docker-compose.yml                      nginx:1.27-alpine with ./www, ./data
nginx/templates/default.conf.template   data from ./data or upstream; page names
www/index.html, www/style.css           the document; dtaostats.io's CSS
www/dtaostats.js                        everything else
test/                                   node --test, captured fixtures
```

MIT-0, see `LICENSE`.
