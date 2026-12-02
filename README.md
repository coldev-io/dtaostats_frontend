# dtaostats frontend

A static page that reads `dtaostats.json` and `dtaostats.csv` and shows them the way
dtaostats.io does today: the same terminal look, columns, number formats, tooltips and
sort pages. It is plain HTML, CSS and JavaScript (ES modules). It needs no build step
and has no runtime dependencies.

## Run it

```
docker compose up -d          # http://localhost:8080
PORT=9000 docker compose up -d
```

The only image is the official `nginx:1.29-alpine`. The data files are found in this
order:

1. `./data/dtaostats.json` and `./data/dtaostats.csv`, if they exist. Point the Python
   backend's output here.
2. Otherwise they are fetched from `DATA_UPSTREAM` (default `https://dtaostats.io`), so
   the page works with no other setup.

Without Docker, serve `public/` with any static server and put the two data files next
to `index.html`. In that case use `?sort=priced` instead of `/priced.html`, because the
path rewrite is in the nginx config.

## Pages

Every column header links to the same page name as today, so existing links keep
working:

- `/priced.html`, `/tao_ind.html`, `/est_yieldd.html` and the rest are one page. It
  reads the sort order from the path.
- `/` sorts by estimated 4-week yield, highest first.
- The other pages use the same direction as the live site. Most sort ascending. `tao_ind`,
  `ratiod` and `liq_ratiod` sort descending.
- `#sn72` highlights and scrolls to a subnet, as before.

The page fetches the files again every 5 minutes (`data-refresh-minutes` on the script
tag). It redraws only when the block changes.

## Accessibility

The page looks like the original, but it is built so that more people can use it:

- The table is one line of text a row, as before, with ARIA table roles on it. Screen
  readers can move by row and column, and read each column header.
- The skull and `+` markers are read out in words; the symbol itself is hidden from
  screen readers.
- Tooltips show for keyboard users too, under the focused link.
- A skip link (first Tab) jumps past the 22 header links to the first subnet.
- After a refresh, keyboard focus goes back to the link it was on. The last line has a
  button to pause the auto-refresh; `?refresh=0` starts paused.
- Each sort page has its own title, for example "dtaostats: subnets sorted by τ in,
  highest first".
- Loading and error messages are announced.

Checked with axe-core 4.14 (WCAG 2.2 AA, no violations on any page) and a keyboard walk.
Automated tools find only part of the problems, so a screen-reader pass by a person is
still worth doing.

## Data contract

`public/data.js` merges the two files by subnet number:

- **CSV:** every column the table shows, but no block or time.
- **JSON:** the block, the time and the pool numbers. Where both files have a field, the
  JSON wins, and the price shown is `trading_price` (alpha_sqrt) when present.
- **Either file alone:** the page still renders. Columns the data lacks show `-`.

`burnpct` in today's JSON is the burned share of all emission (0.41 means the whole 41%
miner share). It is turned into the same percentage the CSV's `miner_burn` uses.

These optional fields are read when a newer backend adds them. Neither published file
carries them yet. A `marker` given by the backend replaces the one worked out below.

| JSON field     | Shown as                                       |
| -------------- | ---------------------------------------------- |
| `moving_price` | m.price column, and the m.price sort page      |
| `dereg`        | dereg column (up to 3 characters, e.g. `now`)  |
| `marker`       | `{ "symbol": "...", "title": "tooltip" }`       |
| `totals`       | footer flows (`emission`, `root_selling`, ...) |

The JSON can also carry the CSV columns under these names: `eq_price`, `alpha_protocol`,
`yield_per_day`, `yield_per_week`, `yield_per_4week`, `yield_per_year`, `price_drop_day`,
`price_drop_week`, `price_drop_4week`, `net_yield_4wpct`. With those, the JSON alone is
enough.

The skull and `+` markers are worked out from the CSV's `registered_at` and the block:
a skull for subnets registered at or after block 8,409,860 (newer dereg rules, with the
days of 60-day immunity left), and `+` for older subnets under a year old. This rule
reproduces all 24 skulls and 15 plus signs on the live page at block 9,632,198. The
true switch block lies somewhere between 8,238,082 and 8,409,860; no subnet registered
in that gap exists today. `SKULL_FROM_BLOCK` in `public/data.js` holds it.

## Logs and health

```
docker compose logs -f
```

Each request gets one line, with where a data file came from (`source=local` or
`source=upstream`), the upstream status, cache hit or miss, and the time taken. The
upstream is cached for 60 seconds and a stale copy is served if it goes down, so many
open tabs cost one fetch a minute. `/healthz` answers `ok`; compose uses it as the
container healthcheck. In the browser console the page logs the block and row count
after each redraw, and a warning when one of the two files fails to load.

## Code

| File                | What it does                                   |
| ------------------- | ---------------------------------------------- |
| `public/data.js`    | parse and merge JSON and CSV into rows         |
| `public/format.js`  | one row of HTML, fixed-width like the original |
| `public/columns.js` | header, page names, sort orders                |
| `public/page.js`    | the whole terminal transcript                  |
| `public/app.js`     | fetch, render, refresh, row highlight          |
| `public/style.css`  | the original stylesheet, plus `.highlight`     |

Only `app.js` touches the browser. The rest are pure functions, so the tests run them
in Node.

## Tests

```
npm test        # node --test, no packages to install (Node 20 or later)
```

The fixtures were saved from dtaostats.io at block 9,632,198: the JSON, the CSV and the
page. The tests check:

- every row, character for character. Only the moving price and dereg rank are blanked,
  because neither file has them;
- the header, the front-page order and the footer totals;
- the skull and `+` markers on every row;
- the order of all 21 sort pages (ties allowed, since live orders ties at random);
- that data values cannot inject HTML.

## Not done

- The moving price and dereg rank need chain data that today's files do not carry. The
  page shows them as soon as the backend adds the fields above. Until then the m.price
  page says so and shows the default order.
- The footer's emission, root-selling and burn figures work the same way. Without them,
  the footer shows the pool totals only.
