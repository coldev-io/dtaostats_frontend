# Design notes

Goal: the dtaostats.io page as people know it, fed by `dtaostats.json` /
`dtaostats.csv`, with the usability the static pages lacked, and nothing a
maintainer has to keep building or updating.

## No build step, no dependencies

The page is plain HTML, CSS and ES modules. There is no bundler, framework or
`package.json`; the only runtime is nginx, the only test runtime is Node's
built-in `node:test`, both from official Docker images. Reasons: the page is one
table, it has to keep working for years without dependency updates, and anyone
can read or patch the served files directly. The cost is about ten small module
requests instead of one bundle; nginx answers repeated visits with 304s because
every file is served with `Cache-Control: no-cache` + ETag, which also means an
upgrade is never hidden behind a stale cache (no fingerprinted file names
without a build step).

## Same look, real table

The original is preformatted text padded with `&nbsp;`. Here it is a `<table>`
with the original stylesheet's colours, Courier, five-row banding and green
hover, so columns stay aligned for any value width, the header and the subnet
column can be sticky, and screen readers get table semantics and `aria-sort`.
Labels, header tooltips and value tooltips are the original texts.

Fidelity is tested, not eyeballed: on the reference snapshot (block 9630140) all
3200 cells, the 💀 / `+` markers and 383 of 384 value tooltips are identical to
what dtaostats.io printed (one differs by a rounding step, 2698.9 vs 2699.0 τ).
The column tests keep a few of those rows as golden values.

Deliberate differences: `-0.0%` is printed `0.0%`; pairs the original prints as
one token (`1.8 mτ/α=13.1%`, `3093.4/367.5`) are two adjacent cells so each half
sorts on its own, which is why `/prot` has a header now; `d/w/4w pricedrop` is
three sortable headers (`d/`, `w/`, `4w drop`); `DPY WPY FPY APY` likewise.

For anyone who wants the original exactly, `[t]ext` (`?view=text`) prints the
original's lines instead of the table: the same `<i>` rows, Python-style field
widths, header links and the original stylesheet's rules, built from the same
prepared values as the table. On the reference snapshot 127 of 128 rows are
byte-identical HTML and the remaining one differs only in that rounded tooltip;
a test keeps the header and four rows as goldens. Filter, sort, pins and
permalinks work there too; the column picker does not, since the layout is
fixed.

## Data handling

- JSON and CSV are fetched in parallel and merged per subnet: the JSON has block
  and time, the CSV has about half of the page's columns. Earlier sources win.
- They are merged only if they describe the same snapshot (shared fields agree
  for 90% of subnets). Otherwise the CSV extras are dropped with a warning:
  showing two blocks in one row would be worse than showing fewer columns.
- Either file alone works. With only the JSON, columns that are simple
  functions of JSON fields are derived (equilibrium price, low%, liquidation
  ratio, burn%); the equilibrium formula matches the CSV's `eq_price` to 1e-9.
- The frontend does not model tokenomics. Derivations only recombine fields the
  backend provides. The dereg column uses the backend's chain-derived fields
  when present (`dereg_unfavorable` for 💀, `takeover_possible` for `+`,
  `immune` / `immune_days_left`, `age_days`, `dereg_rank`, top-level
  `dereg_next`). Only for data without them, such as today's dtaostats.json,
  does it fall back to rules read off the reference page (60-day immunity, 💀
  for registrations from block 8.4M, `+` below one year), and the console says
  which rules were inferred. Equilibrium trades under 5 τ are shown as "roughly
  equal", as on the reference. `m.price` and the `now` marker appear as soon
  as a backend writes `moving_price` (the Python backend does).
- Unknown fields become generic columns, opt-in (one precision per column so decimals
  line up), unknown top-level scalars go into the summary line. Part 2 can add
  fields without touching the frontend. Alternative JSON layouts
  (`subnets: [...]`, `netuid`) are accepted for the same reason.
- Bad values in known numeric columns are blanked, never rendered as `NaN`.

## Data contract

What a backend can write, and what the page does with it:

- Per subnet: the fields of today's `dtaostats.json` and `dtaostats.csv` (also
  under their unit-less JSON names such as `yield_per_day`), plus
  `moving_price` (enables `m.price`) and the dereg fields `dereg_rank`,
  `immune`, `immune_days_left`, `dereg_unfavorable` (💀), `takeover_possible`
  (`+`) and `age_days`.
- Any other per-subnet field is offered as a generic column in the column
  picker. Numbers get one precision per column; booleans show `yes`.
- Top-level totals are printed in the original's wording on the summary line:
  first `emission_per_block`, `root_selling_per_block`, `burned_per_block` and
  `locked_increase_per_block`, then `chain_buy_per_block`,
  `tao_injected_per_block`, `alpha_burned_total` and `dereg_next`. Any other
  top-level scalar is appended as `key value`.
- Accepted layouts: `{"sn1": {...}}`, `{"subnets": [{"netuid": 1, ...}]}` and
  `{"subnets": {"sn1": {...}}}`.

## Refresh

The backend updates about every two minutes; the page polls every 60 s (config)
with revalidation, so an unchanged file costs a 304 and an unchanged snapshot
does not re-render (a source that recovers within the same block does).
Polling stops while the tab is hidden and resumes at once when it is visible
again. Failures back off exponentially (to 10 min) and the
last good data stays on screen with a red status line. Data older than 10 min
turns the timestamp red. Values that changed since the previous snapshot flash
once; sort, filter, scroll position and pins are kept.

## nginx

- A data file in the mounted `./data` directory is served if it exists,
  otherwise nginx proxies the upstream (dtaostats.io by default; it sends no
  CORS headers, so a direct browser fetch is not possible). The proxy has a
  20 s shared cache with request collapsing and stale-on-error: a hundred open
  tabs cost the upstream one request per 20 s, and an upstream outage still
  serves the last copy.
- `/config.json` is generated from environment variables, so refresh interval
  and staleness need no file edits; `/healthz` serves the compose healthcheck.
- The original per-column pages (`priced.html`, `apyu.html`, ...) are routed to
  the app, which reads the sort from the name (`d` = ascending, `u` =
  descending, as on dtaostats.io). Existing bookmarks keep working.
- Content-Security-Policy without `unsafe-inline`, `nosniff`, no framing, no
  referrer. Everything from the data files is HTML-escaped (there is a test).

## Interaction choices

- First click sorts ascending, like the original's links from the index. Rows
  without a value always go last, in both directions.
- The filter is a small term language rather than a regex: what people ask of
  this table is "subnets with APY over 100" or "my five subnets", and a regex
  over formatted numbers cannot express that. Comparisons are in the units on
  screen (`price<2` means 2 mτ/α). Unknown terms are reported next to the input
  instead of being ignored.
- The state lives in the query string (`history.replaceState`, so filtering does
  not fill the back button); default values are left out to keep links short.
  The command line above the table mirrors it (`--sort tao_in --reverse`).
- Pins are personal, so they stay in `localStorage` and are not part of the URL.
  Re-renders keep keyboard focus on the control that had it.
- The default view is the classic column set, i.e. the dtaostats.io page;
  added columns and fields the registry does not know are opt-in through the
  column picker (the console lists them). On phones the compact preset is the
  default; the page scrolls sideways with the subnet column pinned.

## Code layout

`main.js` owns the page state (data, columns, view state) and renders it. The
parts that do not touch that state live in their own modules and are unit
tested without a browser: loading and merging into one signed snapshot
(`data.js`), the refresh loop and its backoff (`refresher.js`), URL state,
presets and pins (`state.js`), and the column registry, filter language and
HTML builders. `events.js` only translates DOM events into calls of handlers
that `main.js` passes in.

## Logging

Console output is for operators and backend authors, so it is about the data:
one message when a column has no data, when new fields appear, when values
have the wrong type, when a source fails or recovers, or when JSON and CSV
disagree. Messages are de-duplicated per key, so the refresh loop stays quiet
until something changes. nginx keeps its standard access/error logs; health
checks are not logged.

## Not done, on purpose

- No charts: each price links to the taostats chart, as before.
- No service worker / offline mode: stale numbers are a risk for this kind of
  data, and the staleness warning covers the "backend stopped" case.
- No server-side code: the frontend stays deployable on any static host.
