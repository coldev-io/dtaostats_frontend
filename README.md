# dtaostats frontend

A browser frontend for dtaostats data. It reads `dtaostats.json` and/or
`dtaostats.csv` and prints every subnet the way dtaostats.io does: the same
lines of fixed-width text, with the same links, tooltips, colours, stripes
and sort orders.

Checked against four captures of dtaostats.io (blocks 9632643, 9635272,
9642976 and 9645286: 518 rows, 84 pre-sorted pages):

- every line equals the original's, character for character, tooltips
  included, once the data carries the moving price (see
  [Differences](#differences-from-dtaostatsio));
- every header sorts in the order of the original's pre-sorted page, ties
  included, and the price order highlights the same rows as `/priced.html`;
- in Chromium every line sits at the same pixel position as on the original.

What it adds, without moving anything on the page:

- **Sorting in the browser.** A click on a header gives the order of the
  original's page for that column; a second click reverses it. Links to the
  old pages (`/priced.html`, `/est_yieldd.html`, ...) redirect to the same order.
- **Filter** with the `grep` field after the command: subnet numbers and
  ranges (`72 93 1-10`), or any text as it is printed (`now`, `💀`). Press `/`
  to jump there, `Esc` to clear.
- **Highlight** rows by clicking them (remembered in the browser);
  `#sn72` links highlight and scroll to that subnet.
- **Live data**: refreshes every 60 s and shows the block and age of the data
  after the date, in red once the data is more than 15 minutes old, because a
  stale page should not pass for a live one.
- Works with the JSON alone, the CSV alone or both.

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

Data files placed in `./data` take precedence over the upstream, so the
output of a backend only has to be pointed there (or its output directory
mounted on `/srv/data`):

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
`refresh=<seconds>`, `json=<url>`, `csv=<url>`. The sort keys are the names
of the original's pages without the `d.html` (`price`, `mprice`, `tao_in`, ...).

## Data

The page understands the fields of the current dtaostats.io files:

| Shown as | JSON field | CSV column |
| --- | --- | --- |
| tr.price | `trading_price` | `price` and `w2` |
| low price, low% | `low_price`, `price` | same |
| eqpr | | `eq_price` |
| τ in, kαin, kαheld, kαbrnd | `tao_in`, `alpha_in`, `alpha_held`, `alpha_burned` | same |
| /prot | | `alpha_protocol` |
| burn% (α) | `alpha_burned`, `alpha_out` | same |
| αin:αheld | `alpha_in`, `alpha_held` | same |
| τlocked, τde | `tao_locked`, `tao_dereg_excess` | same |
| liq price, ratio | `liq_price`, `price` | same |
| prop | `root_prop` | `root_prop` |
| DPY WPY FPY APY | | `yield_per_day%` ... `yield_per_year%` |
| d/w/4w pricedrop | | `price_drop_one_day%` ... `price_drop_four_weeks%` |
| 4w yld | | `net_yield_per_4week%` |
| burn% (miner) | `burnpct` | `miner_burn` |
| 4w est | `yield_4wpct` | `est_yield_per_4week%` |
| `+` | `block` | `registered_at` |

When both files are loaded, JSON values win. The percentages, the market cap,
the 💀 rule, the subnet's age and the trade behind the liq price tooltip are
computed in the browser from these fields.

Fields a backend can add, picked up automatically:

- `moving_price` fills the m.price column. `now` in the dereg column follows
  `dereg_rank` (1 = next) or a `dereg` field saying `now`; with moving prices
  alone it is worked out by the chain's rule, the lowest moving price among
  the subnets out of network immunity.
- top-level `summary` (`emission_per_block`, `injected_per_block`,
  `chain_buys_per_block`, `root_selling_per_block`, `burned_per_block`,
  `locked_increase_per_block`) completes the line under the rows.
- `registered_at`, `dereg_unfavorable`, `immunity_left_blocks`, `name` and
  top-level `network_immunity_period`.

The dtaostats Python backend writes all of them. The full alias list is in
[`public/js/data.js`](public/js/data.js).

## Design choices

- **The original's lines, not a table.** The first version was an HTML table.
  It kept columns aligned, but the look of dtaostats.io *is* its text: a value
  wider than its slot pushes the rest of its row instead of widening a
  column, and a stripe ends where the line ends. `columns.js` therefore builds
  each line from parts with the widths the original's Python uses, and the
  tests compare all 131 lines of a capture with the original.
- **Blanks instead of hidden columns.** A missing value leaves blanks of its
  width, so that every column stays under its header whatever the source has
  (JSON only, CSV only, no moving price).
- **Python's rounding.** The original is printed by Python, which rounds an
  exact tie to the even digit, where JavaScript's `toFixed` rounds it up. The
  CSV's 4-decimal values hit such ties (`0.2500`), so `format.js` rounds as
  Python does.
- **Standards mode, same geometry.** The original is served in quirks mode,
  which is why its inline-block rows are exactly 1.2em apart. Here the rows
  are blocks of that height instead, because a page should not depend on
  quirks mode to look right.
- **The original's markup where others rely on it.** Rows are `<i id="snN">`
  with the same links and `title` tooltips, so that `#snN` bookmarks, user
  styles and scrapers written for dtaostats.io keep working.
- **Sort orders taken from the original's pages.** Their names end in `d`
  but most list the smallest value first, so each sort key records the
  direction of its page instead of assuming one. Equal values keep the order
  of the data, as the original's stable sort does.
- **The sort arrow replaces a blank.** It takes the place of the first blank
  after its header label, otherwise it would shift the header against the rows.
- **No build step.** Plain ES modules and one stylesheet, served as they are
  by the official nginx image. `docker compose up -d` is the whole install,
  and the code in the browser is the code in the repository.
- **nginx proxy and cache instead of CORS.** The browser only talks to its own
  origin. nginx serves `./data` when it has the files and otherwise fetches
  them from `DATA_UPSTREAM`, caching them for `DATA_CACHE_SECONDS`, so the data
  host gets one request a minute however many people watch the page.
- **One field list for every source.** The JSON, the CSV and newer backends
  name the same metric differently; `ALIASES` in `data.js` maps them to one
  internal name. The project owner said the data schema is free and that
  backward compatibility helps, which means the page has to read today's
  files and a new backend's output alike, separately or together.
- **Percentages from the parts.** The CSV rounds low%, burn% and the liq
  ratio to 4 decimals; computing them from the full-precision fields avoids
  printing 0.1 apart from the original.

## Differences from dtaostats.io

Added: sorting in place with an arrow on the current order, the grep filter,
click highlighting, the block and age of the data after the date, a blinking
cursor, and extra per-block totals (`injected`, `chain buys`) when a backend
supplies them. The chart links open in a new tab, and the disclaimer links to
the two files this page shows instead of dtaostats.io's.

Blank with today's public files, because they do not contain it:

- **m.price and `now`.** The original computes the moving price itself; it is
  in neither file. The column is there and fills in as soon as the data has
  `moving_price`. Until then the m.price order (the deregistration queue,
  like `/mpriced.html`) uses the trading price, which the moving price averages.
- **The per-block totals** after "locked" in the line under the rows
  (emission, root selling, burned, increase of locked τ).
- **`+`** needs `registered_at`, which only the CSV has, and the block, which
  only the JSON has.

Small differences in numbers:

- Yields and price drops come from the CSV with 4 decimals, while the
  original rounds the full number. A CSV value exactly on a rounding tie
  (about one cell in 5,000) can therefore print 0.1 apart.
- The liq price tooltip says "price is (roughly) equal to liquidation price"
  when the trade to the equilibrium price is under 1 kα. That threshold is
  inferred from the original's pages: a trade of 0.94 kα is called equal and
  one of 1.1 kα is named, although the first is the larger one in τ.
- The date line shows the time in the JSON; the original prints the start of
  its run there, about a minute earlier.
- The original's `kαheld` header links to a page that does not exist; here it
  sorts.

## Layout

```text
docker-compose.yml           nginx serving public/ and /data
nginx/default.conf.template  static files, data proxy + cache, legacy redirects
public/index.html            page skeleton (the terminal prompts)
public/style.css             the dtaostats.io look
public/js/app.js             loading, printing, interaction, refresh
public/js/columns.js         the header line, a subnet's line, the totals line
public/js/data.js            JSON/CSV parsing, field aliases, derived values
public/js/format.js          fixed-width number formats, dates
public/js/sort.js            sort keys and the original's order for each
public/js/filter.js          the grep filter
tests/                       node:test suites and a dtaostats.io capture
```

Adding a column is one header entry and one part of the line in `columns.js`
(plus an alias in `data.js` if the field is new, and a key in `sort.js` if it
sorts).

## Logs

- Browser console, prefixed `[dtaostats]`: each load (block, number of
  subnets, time taken), unchanged data, and a warning for a data file that
  could not be loaded. The page shows the same problem in red above the
  table, because few readers open the console.
- nginx access log: one line per request with the cache status of data
  requests (`docker compose logs -f`).

## Tests

```sh
node --test
```

No packages to install (Node 20+). `tests/fixtures` is one capture of
dtaostats.io at block 9642976: its JSON, its CSV, the page itself and the
order of its 21 pre-sorted pages. The tests check that

- the header and all 131 lines equal the original's text, and carry its
  tooltips, with the moving price added to the data;
- with the two files as published, the lines equal the original with m.price
  and dereg blank, and the CSV alone prints the same lines but for the `+` marks;
- every header reproduces the order of its pre-sorted page, and the price
  order highlights the rows `/priced.html` highlights;
- numbers round as Python rounds them, the CSV parser handles quoting, and
  the grep filter matches numbers, ranges and text.
