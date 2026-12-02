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

## A terminal someone left open

The owners' guidance for this part: "Does not have to be _exactly_ the same.
Fixed width font and color scheme should stay. Should still look and feel like
you bumped into a terminal session someone left open on a vt100 terminal.
Anti-polished. People come for the numbers not the design."

So the first thing a visitor sees is the original's own output: `date --utc`,
the `python tokenomics.py --step 20` prompt, and the fixed-width lines with
Python-style field widths, the original's header links, tooltips and stylesheet
rules (Courier, green on black, bands of five rows, crosshair hover). Every
feature added since is expressed as something a terminal has:

- The prompt line is the control. It always shows the command that would print
  the current view (`--sort tao_in --reverse --table | grep apy>100`), and
  editing it changes the view. Valid edits apply while typing; Enter reports
  mistakes the way argparse and bash would (`tokenomics.py: error: argument
  --sort: invalid choice: 'x'`, `bash: rm: command not found`).
- Status is a shell comment after the date (`# data 47s old, 128/128 subnets,
  refresh in 58s`). Key hints are another comment line, and errors print like
  stderr.
- Help is `tokenomics.py --help` output. The column picker is `--columns`
  output with `[x]` / `[ ]` toggles. Pins use the original's own `highlight`
  row class.
- No borders, rounded corners, shadows, checkboxes or animation besides the
  blinking cursor. Changed values turn bold for a few seconds instead of
  flashing. Colours stay within the original's greys, greens and red, and a
  stylesheet test enforces all of this.

Fidelity is tested, not eyeballed. The JSON and CSV dtaostats.io served at
block 9633853 and all 42 per-column pages it printed at that block are in
`tests/fixtures/sortpages`. Every header line and every subnet line is
byte-identical, and every page lists the same rows in the same order. Matching
them taught the original's habits:
- The "d" page of τ in, αin:αheld and liq ratio is descending.
- The price-drop pages sort by the 7-day drop.
- Ties keep one order in both directions (Python's stable `sorted(reverse=True)`),
  and τde ties go by price.
- A negative zero prints as `-0.0%`.
- The tooltip's "roughly equal" means a trade under 1 kα.

The data cannot carry three things: m.price exists only as printed, a few
values tie at the CSV's 4 decimals, and the price pages highlight some rows
for reasons not in the data. The test names these. On the older reference
snapshot (block 9630140) one tooltip differs: 2698.9 vs 2699.0 τ. With the
CSV's own eq_price the value is 2698.94986, so the original must have used a
value about 5e-8 higher, right at the rounding boundary.

The first glance is the original's: its prompt, header and rows, plus one
short comment after the date (data age, next refresh, `[p]ause`, `[?]help`).
Everything else lives in `--help`.

Accessibility without changing the look:
- A skip link appears only on keyboard focus.
- Padded fixed-width text reads badly in a screen reader, so in the text view
  the lines are hidden from assistive technology. A visually hidden table with
  a caption naming the sort stands in for them.
- Links in both are out of the tab order. Keyboard users work through the
  labelled command line and the keys, and never focus anything invisible.
- On phones (below 760px) the text view prints compact fixed-width lines:
  subnet, prices, dereg, τ in, APY and the two 4-week yields.

## The table, on request

`--table` (key `t`) switches to a `<table>` with the same colours, banding,
labels and tooltips, for what fixed-width text cannot do: columns that stay
aligned for any value width, a sticky subnet column, a column picker, fields
the frontend has no layout for yet, and table semantics with `aria-sort` for
screen readers. Its 3200 cells match the reference too. Pairs the original
prints as one token (`1.8 mτ/α=13.1%`, `3093.4/367.5`, `d/w/4w pricedrop`) are
separate cells there, so each half sorts on its own.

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
  which rules were inferred. A test checks that with backend fields the
  markers stay the same when that block is moved or switched off
  (`unfavorableFromBlock` in config.js). Equilibrium trades under 1 kα are shown as "roughly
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
again. Failures back off exponentially (to 10 min) and the last good data stays
on screen with a red error line. Data older than 10 min is marked STALE in red.
In the table, values that changed since the previous snapshot are bold for a
few seconds. Sort, filter, scroll position and pins are kept.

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
  screen (`price<2` means 2 mτ/α). Unknown terms are reported under the prompt
  instead of being ignored.
- The state lives in the query string (`history.replaceState`, so filtering does
  not fill the back button) and in the command line, which are two spellings of
  the same thing. Default values are left out of both.
- Pins are personal, so they stay in `localStorage` and are not part of the URL.
  Re-renders keep keyboard focus on the control that had it.
- In the table, the default column set is the dtaostats.io page. Added columns
  and fields the registry does not know are opt-in through `--columns` (the
  console lists them). On phones the compact preset is the default.

## Code layout

`main.js` owns the page state (data, columns, view state) and renders it. The
parts that do not touch that state live in their own modules and are unit
tested without a browser: loading and merging into one signed snapshot
(`data.js`), the refresh loop and its backoff (`refresher.js`), URL state,
presets and pins (`state.js`), the command line (`cli.js`), and the column
registry, filter language and HTML builders. `events.js` only translates DOM events into calls of handlers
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
