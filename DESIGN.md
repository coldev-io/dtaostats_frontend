# dtaostats_frontend: design

A static page that renders `dtaostats.json` / `dtaostats.csv` as the dtaostats.io terminal
session. Reference: the live pages saved on 4 Dec 2026 in `test/fixtures/`: `index.html` with
both data files (block 9,645,574), and in `pages/` one complete run, index, 42 sort pages and
both data files (block 9,646,056).

## What the live page does (reverse-engineered, checked against the fixtures)

| Feature | Rule | Evidence |
|---|---|---|
| Palette | black background, `#0d0` text, `#0f0` links, `#ddd` prompt, `#333` bands on rows 1–5 of every 10, `#0f0` hover, red `.problem` | `test/fixtures/style.css` |
| Sort pages | `<key>d.html` sorts **ascending**, `<key>u.html` **descending**. Header links on the default page and on `u` pages go to `d`; on `d` pages they go to `u` | all 43 pages of one run, byte for byte |
| Default order | 4w est, descending | `index.html` |
| Ties | by SN; on the τde pages (mostly 0.0) by price, in both directions | same |
| `mprice*.html` | dereg order: non-immune subnets only (112 of 131), by moving price | `mpriced.html` |
| `alpha_held*.html` | linked from the header but **404 on the live site** | HTTP status; we serve it |
| `💀` marker | subnet younger than 180 days. Tooltip: `UNFAVORABLE DEREG LOGIC - DO NOT TOUCH (N days of immunity left)` while `age < NetworkImmunityPeriod`, else `(not immune)` | all rows; storage `NetworkImmunityPeriod` read on finney = 432,000 blocks (60 days, set by `admin-utils::sudo_set_network_immunity_period`; default 1,296,000), used by `coinbase/root.rs::get_network_to_prune`. The 180-day threshold equals the *default* (`runtime/src/lib.rs::SubtensorInitialNetworkImmunity`): it reproduces the page, not a live chain rule |
| `+` marker | `180 days ≤ age < ONE_YEAR`. Tooltip `N days old, not ready for takeover` | 15/15 rows; `staking/lock.rs::ONE_YEAR` (7200·365+1800 blocks) gates `change_subnet_owner_if_needed` |
| `now` (dereg column) | the prune candidate: lowest moving price among non-immune subnets, ties to the earliest registration | `coinbase/root.rs::get_network_to_prune` with `staking/stake_utils.rs::get_moving_alpha_price` |
| `NH` (dereg column) | e.g. `40H` beside a subnet whose moving price, falling toward its current price, will make it the candidate | seen on the 9,646,056 run; needs `EMAPriceHalvingBlocks`, `SubnetMovingAlpha`, `FirstEmissionBlockNumber` (`update_moving_price`), so it comes from the backend (`dereg_eta_hours`) |
| Highlight (price pages only) | a row whose `alpha_in/alpha_held` is higher than every row above it | exact match on `priced.html` and `priceu.html` |
| `mcap` tooltip | `price × (alpha_in + alpha_held)`, `%.1fkτ` | 131/131 rows |
| Burn tooltip | `round(alpha_out) α out - round(alpha_held) α held = round(alpha_burned) α burned` | all rows |
| Liquidation tooltip | from the trading price `tp` to `eq_price` along the pool curve: `Δα = alpha_in·\|√(tp/eq) − 1\|`, `Δτ = tao_in·\|1 − √(eq/tp)\|`, `selling` if `tp > eq`; under 1 kα: `price is (roughly) equal to liquidation price` (cut-off assumed between the observed 356 α and 1000.1 α) | 390/390 tooltips in three live snapshots. The page's constant-product model, not the chain's: v498 pools are weighted (`swap/src/pallet/balancer.rs`) |
| `tao_locked`, `low_price` | `tao_in·alpha_in / (alpha_in + alpha_held − alpha_protocol)`; `low_price = tao_locked /` the same | exact, 131 rows |
| Footer totals | `Σ tao_in`, `Σ tao_locked`, their ratio | exact |
| CSV precision | `%` columns are rounded to 4 decimals, base columns are not; low%, burn% and liq ratio are computed from the base columns | the 9,646,056 run (`35.5500` stored, page shows `35.6`) |
| JSON keys | `yield_4wpct` = CSV `est_yield_per_4week%`; `burnpct` = `miner_burn/100 × 0.41`; `alpha_ratio` = `alpha_in/alpha_held` | max diff ≤ 5e-5 over 131 rows |

**Not in the data files:** the moving price (`m.price` column, which also drives `now` and
`mprice*.html`), the dereg forecast, and four footer figures (emission, root selling, burned as
alpha, increase in locked τ). Old files render these as `-` or blank. A backend that exports
them (`moving_price` and `dereg_eta_hours` per subnet; `emission`, `root_sell`, `burn_as_alpha`,
`locked_increase` at top level, τ/block) makes them appear without frontend changes. The golden
tests read these from the saved pages; nothing else is masked but the date and command line.

## Architecture

```
compose.yaml        nginx:1.29-alpine@sha256, read-only, uid 101, tmpfs /tmp and /etc/nginx/conf.d
nginx/              nginx.conf + template: static files, old URLs, data lookup
www/index.html      shell: the terminal screen, status, prompt and the screen-reader table
www/js/columns.js   the column table (header, tooltip, formula, sort value, formatter)
www/js/data.js      fetch + parse JSON/CSV, merge into one row per subnet
www/js/format.js    Python-compatible number formatting, escaping, the date line
www/js/render.js    pure functions: order, markers, header, rows, footer, as HTML strings
www/js/view.js      the view and its URL spellings (old sort pages, query flags)
www/js/commands.js  the prompt's commands, pure (view, line) → result
www/js/app.js       state, keys, refresh, status line, screen-reader table
www/sample/         bundled sample (the fixture data)
test/*.test.mjs     node --test: golden pages, schema tolerance, commands, view, formatting
test/live.mjs       optional diff of the rendered live data against the live page
```

- **Data lookup in nginx:** `/dtaostats.{json,csv}` is served from `/data` (the mounted folder
  the backend writes), otherwise proxied from `UPSTREAM` (default `https://dtaostats.io`) and
  cached for 60 s with a cache lock, so upstream sees at most one request per file per
  minute. Otherwise the bundled sample is served. A response header `X-Data-Source` tells the
  page which source was used, and the page shows it.
- **Old URLs:** `/<key>(d|u).html` serves `index.html` (internal rewrite); the page reads the
  sort from the path. New state goes in the query string (`?sort=price&dir=d&grep=..&pin=..`).
- **Rendering:** each column is one entry in `columns.js` that produces its exact text segment,
  separator included. The full layout is the concatenation; the phone layout is a subset. The
  same table gives header tooltips, formulas for `help <col>`, and extra backend columns.
- **Terminal affordances:** the command line shows the current flags
  (`python tokenomics.py --step 20 --sort price --desc --grep 9`) and is the permalink. A prompt
  at the bottom takes `sort`, `grep`, `pin`, `unpin`, `cols`, `watch`, `keys`, `help`; keys `/`,
  `:`, `r`, `p`, `?`, `Esc`.
- **Refresh:** every 60 s while the tab is visible. Data age comes from the JSON `time` (else the
  file's `Last-Modified`), with a red warning past 10 minutes.
- **Untrusted data:** every value from the files is escaped where it is written, column keys
  must be identifiers, metadata is range-checked, and nginx sends a Content-Security-Policy that
  allows only the page's own scripts.
- **Logging:** one nginx line per upstream fetch or fallback; hits, local files and static files
  are silent.

## Trade-offs

- **HTML strings vs DOM building:** strings let the golden test compare our row HTML with the
  live row HTML byte for byte in Node, with no DOM shim.
- **Masking vs guessing:** columns not in the files are masked in tests, never approximated.
- **0.41 miner share:** used only to turn the old JSON `burnpct` back into `miner_burn` when no
  CSV is present, because that is how the old script produced it.
