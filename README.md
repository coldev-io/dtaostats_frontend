# dtaostats frontend

Part 1 of the dtaostats work: the dtaostats.io page, drawn in the browser from `dtaostats.json` and `dtaostats.csv`,
with the site's terminal look, 22 columns and 44 page names, plus the improvements listed below. A static site
behind nginx: one HTML file, one stylesheet, 7 small scripts, no packages and no build step.

![The page, drawn from the bundled sample of block 9,631,888](docs/page.png)

## Quick start
```
docker compose up
```

Then open http://localhost:8080; nothing needs configuring. The page takes its numbers from the first of these:

1. **Your files.** Put `dtaostats.json`, `dtaostats.csv` or both into `./data`, or point `DATA_DIR` at the folder
   a backend writes them to. While the folder holds one of the two, the page shows its files and nothing else.
2. **The live source.** While the folder holds neither file, the server reads both from `DATA_URL` and hands them to
   the page. The default is `https://dtaostats.io`, so **a fresh clone shows live numbers while dtaostats.io answers
   with its files, and to do so your server sends requests to dtaostats.io**: it asks only when asked for a file (an
   open page does so once a minute) and it keeps each file a minute, unless its `X-Accel-Expires` says otherwise.
   Nothing about the viewer is passed on. To turn this off, set `DATA_URL=` (empty), in `.env` or in front of the
   command: `DATA_URL= docker compose up`. The server then asks no other server.
3. **The bundled sample**, when there is no live source, or it fails and the server has no copy it can use (see
   Known limits), and on a page's first load when the source's files cannot be read.

## What is the same, what is new
**The same as dtaostats.io**, as far as the tests compare it with the site's own pages:

- *The lines.* In the first view the header line and the lines of the subnets are the site's; the date line and the
  line under the rows differ (see Known limits). From the sample's files the header and all 128 rows come out byte
  for byte on each of the 37 sort pages the site served for that block (111 rows on the two `m.price` pages), and on
  the 11 it served at 2 other blocks, from their files; numbers as Python prints them. `m.price`, the `dereg` word
  and the order of rows of equal `m.price` are in no file today: the tests take them from the site's page, all else
  from the files (see Data). Their tooltips are the site's too. That is every line of the 42 pages the site serves,
  but a cell whose CSV value is a tie at the printed digit, which the site rounds from a value the CSV cannot show:
  the one such cell is subnet 126's 4-week price drop at block number 9,635,244 (CSV `6.8500`, the site `6.9%`). The
  site answers `alpha_heldd.html` and `alpha_heldu.html` with 404.
- *The page names.* All 44 names of the site's sort pages (`<name>d.html`, `<name>u.html`) open the page in that
  sort, with the site's row order down to the order of equal values and the highlighted rows of the price
  pages. Rows that show the same `m.price` are in the site's order only if the data has the decimals behind it.
- *The look.* Black page, green Courier at 9.5pt, a shell prompt above each part, bands of five rows, the green bar
  under the pointer and on the row named in the address (`#sn72`).
- *The links.* A subnet number picks its row, a price opens its taostats chart, the disclaimer the data files.

**New.** The first view adds only a link under the rows, and a note after the date when the numbers are not live.

1. *Straight columns on request.* On the site a number with one more digit moves the rest of its row. The link
   under the rows, or `?table` in the address, shows the same cells as a table with the subnet number kept left.
2. *The header stays* at the top when the page scrolls down, in both views.
3. *Sorting does not reload the page.* A click on a column name sorts in place and puts that page's name in the
   address, so Back, Forward, a reload and a copied link give the same view. A second click turns the column
   around; on the site every click gives the direction the current page does not have. The picked row stays.
4. *The last prompt is the control.* Start typing anywhere: `72 64 3` shows those three rows, parts of names
   work once the data has a `name`, Esc shows all rows. A word and Enter is a command: `table`, `text`, `help`.
5. *The numbers stay fresh.* The page asks once a minute, for a backend's folder once a block (every 12 s), and
   redraws on a change, keeping scroll and focus. New data waits while text is selected; hidden tabs do not ask.
6. *It says when the numbers are not live* (the sample, a last copy, data older than 10 minutes), in reverse
   video after the date. The date's tooltip tells the block, the number of subnets and where the files came from.
7. *It works on a phone:* the same page and the same two views, with the header kept in sight.
8. *Either file is enough.* The JSON or the CSV alone draws the page, with empty cells for what it lacks.
9. *A backend's simulated α yields, one click away.* When the JSON holds them, a link under the rows adds
   them: each sell scenario after 1, 7 and 28 days. The address keeps the choice (`?sim`). Off at first.

## The brief
| the owners' message in the SN72 channel, 2026-12-02 | what answers it here |
|---|---|
| "Does not have to be exactly the same." | The header and rows of the first view are the same, byte for byte. What is new waits behind a link, a key or a word at the prompt. |
| "Fixed width font and color scheme should stay." | The site's Courier, and only colours of the site's own stylesheet: a test reads every rule of ours. |
| "Should still look and feel like you bumped into a terminal session someone left open on a vt100 terminal." | Lines of text between shell prompts; the last prompt takes commands; a note is reverse video, a tooltip one more line of text. |
| "Anti-polished." | No rounded corner, shadow, gradient, animation, picture or button: the same test bans them. |
| "People come for the numbers not the design." | Each addition is about the numbers: sorting in place, a filter, fresh data and a note when it is not, straight columns. |

## Design
### Choices
- *Static files, no packages, no build step.* A browser draws a table of about 130 rows from two small files.
  Not taken: a framework with a build step, because every package is something to update and to trust; and
  rendering on the server, because the data is public and the browser sorts and filters it without a request.
- *nginx is the only process, and it reads the live source, not the browser.* A browser may read another
  site's files only where that site allows it; the server needs no permission, and nothing about the viewer
  reaches the source. Not taken: a separate application server, because nginx has the copy and the fallback.
- *The address is the state.* Sort and picked row are in the address, as on the site, so every link to the old
  site has a working counterpart. Not taken: sort state kept in the page only, which a reload would lose.
- *Data is text.* Values from the files reach the page as text, never as markup. The page may load only its own
  files, and a data file opened by itself nothing at all (Content-Security-Policy).

### Assumptions
- The files have the fields and meanings of dtaostats.io's files of 2026-12-02. An unknown field is ignored; a
  missing one, or a JSON number sent as text, gives empty cells.
- The page shows the file's forecasts and computes none. The sell scenario of each, in the site's tooltip words:

  | columns | sell scenario |
  |---|---|
  | `DPY WPY FPY APY` | `none`: a yield in α that "ignores α depreciation due to root sell pressure" |
  | `d/w/4w pricedrop`, `4w yld` | `root`: "simulated price drop due to root selling" |
  | `4w est` | `root_miner`: "assuming miners sell all their earnings" |

### Exact vs forecast
- OBSERVED, the state of one block and plain arithmetic on it: every column from `tr.price` to `prop`, the miner
  `burn%`, and the four yields, which are one per-block rate scaled to a day, a week, four weeks and a year.
- SIMULATED, 1, 7 and 28 days under a sell scenario: the price drops, `4w yld`, `4w est`; on request α yields.
- PROJECTED, the state one block ahead: nothing in the first view.

### Next steps
- Subnet names as a tooltip of the number, once the data carries them; the filter reads them already.
- Browser checks in this repo: clicks, keys and the look were checked in a headless browser outside it.
- A backend's newer keys, such as the block and age of its simulation (`meta.sim_block`, `meta.sim_age_blocks`).

## Accessibility
- *A table to a screen reader.* The lines of text carry the roles of a table, its rows, column headers and cells,
  and a caption that names the sort; the other view is a real table. A test pins both on every sort page.
- *Without a mouse.* The first link of the page skips the rows and leads to the last prompt, and every link
  shows an outline while the keyboard is on it. A touch on a column name or a cell that has an explanation
  shows it in a line at the bottom of the window; so does reaching a link with the Tab key.
- *Without scripts* the page says so in one line and links the two data files. Nothing is said by colour alone:
  the notes are words in reverse video.
- *How this was checked:* by the unit tests, and with keys, focus and touch in a headless Chrome. No screen
  reader was run on it, so how one reads the lines aloud is not tested; such a run is a next step.

## Data
The page reads `dtaostats.json` and `dtaostats.csv` in the form dtaostats.io serves them, and joins them by subnet
number. Where both carry a value, the JSON's is used. Prices are in τ per α and are printed in mτ/α; the `kα`
columns are α per 1000.

| you provide | you get |
|---|---|
| both files of one run | every column but `m.price` and `dereg` |
| `dtaostats.json` alone | the same, without the `/prot` part, the yields, the price drops, `4w yld` and the `+` marks |
| `dtaostats.csv` alone | every column but `m.price` and `dereg`, without the `+` marks and the block number; the time of the file stands in for the time of the data |

- A backend's JSON has `m.price` and `dereg` (`schema/`: `observed.moving_price`, `dereg_next`) and alone draws
  every column; its `block_emission` and `totals.root_sell_tao_per_block` continue the line under the rows.
- *An empty cell instead of a guess.* The page computes only what the site prints and no file has, such as `low%`
  from `low_price` and `price`; each formula in `site/js/derive.js` is tested against the site's numbers on every
  subnet of the sample. Four constants there are in no file: 12 seconds a block, 60 days of immunity (exact on every
  immune row of the site's page), 365 days until a subnet is "ready for takeover" (an assumption: the page's `+`
  marks fit any limit from 345 to 370 days), and the 0.41 that links `burnpct` to `miner_burn`.
- A reader can catch the JSON of one run with the CSV of the next, so the page checks that the numbers both
  files carry at full precision are equal. On a pair that does not fit, a half-written file or a file the
  server fails on, it keeps its table once and asks again; then it shows the file it can use and names the trouble.
- A backend should write each file under another name and rename it into place, and leave it readable by all
  users (mode 0644): the server runs as a user of its own, and a file it may not read is named after the date.
  A CSV row shorter than its header marks a half-written file. Python's `NaN` and `Infinity` are empty cells.
- The example block is 9,631,888. `sample/` holds dtaostats.io's own two files of that block, as served on
  2026-12-02, unchanged. `tests/fixtures/page.json` is the site's page of that block in parts: the header, the 128
  rows with their 28 cells and tooltips, the lines around the table, and the order and highlights of the 37 sort
  pages served for it; each `block-<n>/` beside it, the same for another block with that block's two files.
  `tests/fixtures/python-formats.json` is 2,560 numbers with the text Python prints.

## Configuration
| setting | default | meaning |
|---|---|---|
| `PORT` | `8080` | port on the host; an address in front limits it to that address, e.g. `127.0.0.1:8080` |
| `DATA_DIR` | `./data` | folder with one or both data files; while it holds one, nothing else is shown |
| `DATA_URL` | `https://dtaostats.io` | where the two files are read from while `DATA_DIR` holds neither; empty = ask no other server |

Set them in `.env` (see `.env.example`) or in front of the command. The live address stands in one place, the
default of `DATA_URL` in `docker-compose.yml`; set `DATA_URL` to read from elsewhere. The image alone asks no server.

## Running with the other parts
Give the server the folder the backend writes to. The page then shows those files and asks no other server:

```
DATA_DIR=/path/to/backend/output DATA_URL= docker compose up
```

In another compose file the same is: this repo as the build context of a service, the backend's output mounted
read-only at `/srv/data`, and `DATA_URL` left out. The two files keep their addresses, `/dtaostats.json` and
`/dtaostats.csv`, so whoever reads them from the site today can go on doing so.

Deploy: under this compose file the service restarts unless stopped, has a health check on `/healthz`, and runs
on a read-only file system without kernel capabilities, with `/tmp` in memory. The image listens on port 8080 in
plain HTTP, runs as a normal user and keeps no state: its log goes to the container's output, and the copies of
the live source are in `/tmp`. Put it behind the web server that holds the site's certificate.

Measured on a shared test machine: the image takes 8 MB on disk and the container 5 MB of memory, in 4
processes. An answer with the JSON costs under 0.5 ms of CPU, one that it has not changed under 0.5 ms, and
60 s without a request under 0.1 s. It writes nothing to disk.

## Logs
One line at start, then one line per request. These are from real runs: the `live` line from the smoke
test, the others from the image started with its default settings and no network at all.

```
dtaostats frontend: nginx 1.30.8 on port 8080; data folder holds: nothing; while it holds neither file the page shows: the files of https://dtaostats.io, read through this server
2026-12-02T06:38:18+00:00 200 GET /dtaostats.json 57 bytes 0.002s live MISS
2026/12/02 06:58:20 [error] 33#33: *3 dtaostats.io could not be resolved (110: Operation timed out), client: 127.0.0.1, server: , request: "GET /dtaostats.json HTTP/1.1", host: "127.0.0.1:8080"
2026-12-02T06:58:20+00:00 200 GET /dtaostats.json 63458 bytes 3.003s sample MISS
```

A request line is: time, status, method, path, bytes sent, seconds, and for a data file its source (`folder`,
`live` or `sample`) and what the server did about the live source: asked it (`MISS`, `EXPIRED`, `REVALIDATED`),
used its copy (`HIT`), or used the last copy because the source failed (`STALE`). Health checks are not logged.
There is no debug level: nginx's own errors and warnings go to stderr with their cause, as in the third line.
The page writes one line to the browser console for each new set of data.

## Tests
```
docker compose --profile test run --rm test
```

126 unit tests, in a node container with no network and no packages. They compare the page's header and rows with
dtaostats.io's own sort pages (byte for byte, with tooltips and highlights), the number formats with Python's and
the formulas with the files' own numbers, and cover the join of the two files, the filter and the warnings. They
hold this README to the repo. `site/js/main.js` runs on a stand-in for the browser.

```
docker compose -p dtaostats-smoke --profile smoke up --build --exit-code-from smoke web-test smoke
docker compose -p dtaostats-smoke --profile smoke down --volumes --rmi local
```

11 smoke tests start the real image with a stand-in for the live source and again with no setting, on a network
with no way out. They check the site's files and headers, every page name, the three sources in their order, what
reaches the source and what comes back, and both fallbacks. The project name keeps `down` off a running site.

## Dependencies
Packages: 0 direct and 0 transitive, at run time and in the tests. The tests use node's built-in test runner.
There is no linter, because a linter would be the first package; the tests run `node --check` on every script.
Images: nginx 1.30 for the site and node 24 for the tests only. Both are Docker Official Images, pinned by digest
in `Dockerfile` and `docker-compose.yml`.

## Layout
```
docker-compose.yml, .env.example  the service and the two test profiles; the three settings and their defaults
Dockerfile                nginx with the site and the sample
.dockerignore, .gitignore  keep all but nginx/, site/ and sample/ out of the image, and a local .env out of the repo
nginx/nginx.conf, nginx/site.conf.template  process settings; the site: files, data paths, page names, read-through
nginx/data-source.envsh, nginx/start-line.sh  run at start: pick the source from DATA_URL; print the first log line
site/index.html, site/style.css  the page (the prompts, the two empty views, the disclaimer) and its look
site/js/columns.js        the columns one by one: header text, tooltip, sort, cell format and width
site/js/derive.js, site/js/format.js  the values the page computes; number and date formats
site/js/load.js, site/js/status.js  read the two files and join them; the warnings after the date
site/js/table.js, site/js/main.js  order, filter and highlights, the rows; refresh, clicks and keys
sample/, data/            the bundled data (see Data), and the default DATA_DIR, empty
schema/dtaostats.schema.json  the backend's JSON Schema in plain words: a test holds the page's field names to it
tests/, docs/page.png     unit tests, fixtures/, smoke/, the parts' shared check_schema.py; the picture above
package.json              tells node that the scripts are modules; it lists no package
LICENSE, coldev.json, submit_work.py  come with the repository this one starts from
```

## Known limits
- With today's two files `m.price` and `dereg` are empty, the two `m.price` pages have nothing to sort by, and
  the line under the rows ends at the locked share. Its burn and locked-τ growth are in no file yet.
- Until a backend's file has its first `4w est`, the first page is sorted by `APY`, or by `tr.price` without that.
- The date line shows the JSON's `time`; dtaostats.io prints the start of its run there, about a minute earlier.
- Under the pointer, the site's green bar has one more pixel row on top over part of its width; here it has not.
- While the live source fails, the server asks it again once a minute for every open page and file, and the
  page waits as long as the server does: up to 3 seconds for a connection and 5 for the answer. The server uses
  its last copy when the source cannot be reached, is too slow, or answers 403, 404, 429, 500, 502, 503 or 504.
  A redirect, another error code or a name that no longer resolves gives the sample, also when there is a copy.
