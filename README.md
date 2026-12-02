# dtaostats frontend

The dtaostats.io page, drawn in the browser from `dtaostats.json` and `dtaostats.csv`.

The first view is today's page: the same terminal look, the same 22 columns with the same texts and tooltips, the
same 44 page names. What it adds is under [What is new](#what-is-new). It is a static site behind nginx: one HTML
file, one stylesheet, seven small scripts, no packages and no build step.

## Run

```
docker compose up
```

Then open http://localhost:8080. There is nothing to configure first.

The page takes its numbers from the first of these that has them:

1. **Your files.** Put `dtaostats.json`, `dtaostats.csv` or both into `./data`, or point `DATA_DIR` at the folder
   your backend writes them to. As soon as the folder holds one of the two, the page shows the folder's files and
   nothing else.
2. **The live source.** While the folder holds neither file, the server reads both from `DATA_URL` and hands them
   to the page. The default is `https://dtaostats.io`, so **a fresh clone shows live numbers, and to do so your
   server sends requests to dtaostats.io**: at most one a minute per file, and none while nobody has the page
   open. Nothing about the viewer is passed on. To turn this off, set `DATA_URL=` (empty), in `.env` or in
   front of the command: `DATA_URL= docker compose up`. The server then asks no other server for anything.
3. **The bundled sample**, when there is no live source or it cannot be reached and no copy of it is left.

The page says in red, next to the date, when it shows the sample, a last copy of a source that stopped answering,
or data older than ten minutes. The settings (`PORT`, `DATA_DIR`, `DATA_URL`) and their defaults are in
`.env.example`.

## What is the same

The tests compare the page with dtaostats.io's own page of the same block (see [Sample and fixtures](#sample-and-fixtures)).

- **The text.** The header, every cell of every row and every tooltip are the site's, character for character.
  Numbers are printed the way Python prints them, which is how the site prints them; JavaScript's `toFixed`
  alone differs from it on exact halves.
- **The page names.** Each column has two pages on dtaostats.io, `<name>d.html` and `<name>u.html`. All 44 names
  open the page in that sort. The 37 sort pages the site served for the sample's block have the same row order
  here: the three columns that run the other way, the order of equal values, the short list of the `m.price`
  pages and the highlighted rows of the price pages included. The other names follow the same rules, among them
  `alpha_heldd.html` and `alpha_heldu.html`, which the header links to and which do not exist on the site today.
- **The look.** Black page, green Courier at 9.5pt, a shell prompt above each part, bands of five rows, the green
  bar under the pointer and on the row named in the address (`#sn72`). Drawn next to the captured page in a
  browser, every line sits at the same height.
- **The links.** A subnet number picks its row, the price leads to the subnet's taostats chart, the disclaimer
  leads to the two data files.

## What is new

1. **The columns line up.** On dtaostats.io a row is a line of text, and a number with one digit more moves the
   rest of its row to the right. Here the same texts are the cells of a table: every column is straight, and
   every bar is as wide as the table.
2. **The header stays** at the top when the page scrolls down, and the subnet number stays at the left when it
   scrolls sideways.
3. **Sorting does not reload the page.** A click on a column name sorts in place and puts that page's name in the
   address, so Back, Forward, a reload and a copied link give the same view as before. A second click on the same
   column turns it around. (On dtaostats.io a click leads to the other direction than the current page's,
   whichever column is clicked.) The picked row stays picked.
4. **Typing filters.** Type subnet numbers at the last prompt, or just start typing anywhere: `72 64 3` shows
   those three rows. Parts of names work when the data carries a `name`. Esc shows all rows again.
5. **The numbers stay fresh.** The page asks its server once a minute and redraws when a file has changed, without
   a reload and without losing the scroll position, the focus or a text selection. An unchanged file costs one
   short answer. A hidden tab does not ask.
6. **It says when the numbers are not live:** in red, after the date. The tooltip of the date tells the block,
   the number of subnets and where the files came from.
7. **Tooltips without a mouse.** A touch on a column name or a cell that has an explanation shows it in a line at
   the bottom of the window. So does reaching a link with the Tab key.
8. **It works on a phone:** same page, same sticky header and first column.
9. **Either file is enough.** The JSON alone or the CSV alone draws the page, with empty cells for what that file
   does not carry.

Nothing new is shown in the first view: it is today's 22 columns.

## Data

The page reads `dtaostats.json` and `dtaostats.csv` in the form dtaostats.io serves them, and joins them by subnet
number. Where both carry a value, the JSON's is used.

| you provide | you get |
|---|---|
| both files of one run | every column but `m.price` and `dereg` |
| `dtaostats.json` alone | the same, without the `/prot` part, the yields, the price drops, `4w yld` and the `+` marks |
| `dtaostats.csv` alone | every column but `m.price` and `dereg`, without the `+` marks and the block number; the time of the file stands in for the time of the data |

- `m.price` and the `dereg` word are in neither file today. Their cells stay empty until the JSON carries
  `moving_price` per subnet and `dereg_next` (a subnet number) at the top. The second half of the site's summary
  line (emission, root selling, burn, increase of locked τ) is in neither file and is not shown.
- The site writes both files in one run, about every two minutes. A reader can catch the JSON of one run with the
  CSV of the next. The page checks that the pair is of one run: the numbers both files carry at full precision
  must be equal. If they are not, it keeps what it shows until the next answer; if that pair does not fit either,
  it shows the JSON alone and says so.
- A backend should write each file under another name and rename it into place, so that the page never reads a
  half-written file.
- Python's `NaN` and `Infinity` in the JSON are read as empty cells.

## With a backend

Give the server the folder the backend writes to. The page then shows those files and asks no other server:

```
DATA_DIR=/path/to/backend/output DATA_URL= docker compose up
```

In another compose file the same is: this repo as the build context of a service, the backend's output mounted
read-only at `/srv/data`, and `DATA_URL` left out. The container listens on port 8080, answers `/healthz`, runs as
a normal user on a read-only file system and writes only to `/tmp`, which is in memory.

## Design

**Choices**

- *Static files, no framework, no build step, no packages.* The page is one table of about 130 rows, and a
  browser draws it from two small files. What is not there needs no update.
- *One place per concern.* `site/js/columns.js` is the table, column by column: header text, tooltip, sort and
  cell format. A new column is one entry there.
- *An empty cell instead of a guess.* What the page computes itself is what today's page prints and a file leaves
  out, for example `low%` from `low_price` and `price`. The formulas are in `site/js/derive.js`; each was checked
  against the site's own numbers on every subnet. A missing input gives an empty cell.
- *The server reads the live source, not the browser.* dtaostats.io does not allow a page on another address to
  read its files, and this way nothing about the viewer reaches it. The server keeps a copy for a minute, checks
  the source's certificate, and falls back to its last copy and then to the sample.
- *Data is text.* Values from the files reach the page as text, never as markup, and the page may load only its
  own files (Content-Security-Policy).
- *The address is the state.* Sort and picked row are in the address, as on dtaostats.io, so every link to the
  old site has a working counterpart.

**Assumptions**

- The files have the fields and meanings of dtaostats.io's files of 2026-12-02. An unknown field is ignored, a
  missing one gives empty cells.
- The page shows the file's forecasts as they are; it does not compute them. Which selling each one assumes, in
  the words of the site's tooltips:

  | columns | assumes |
  |---|---|
  | `DPY WPY FPY APY` | no selling: the yield in α, "ignores α depreciation due to root sell pressure" |
  | `d/w/4w pricedrop`, `4w yld` | root sells: "simulated price drop due to root selling" |
  | `4w est` | root sells and miners sell: "assuming miners sell all their earnings" |

- Four numbers are not in the files and are constants in `site/js/derive.js`: 12 seconds a block, 60 days of
  immunity, 365 days until a subnet is "ready for takeover", and the 0.41 that links `burnpct` to `miner_burn`.
  The two periods are read off the site's page, where they hold on every row.

**Exact and forecast**

- The state of one block: `tr.price`, `m.price`, `τ in`, `kαin`, `kαheld` and its `/prot` part, `kαbrnd` and
  its `burn%`, `prop`. The block is in the line under the table, its time in the date line.
- Computed from that state, with no time passing: `low price`, `low%`, `eqpr`, `αin:αheld`, `τlocked`, `τde`,
  `liq price` and its `ratio`. Their tooltips say what each one supposes.
- Forecasts over 1 to 28 days: the yields, the price drops, `4w yld`, `4w est` (the table above).
- The miner `burn%` is shown as the file gives it.
- The red text after the date is about freshness only: sample, last copy, old data, a pair of two runs.

**Next steps**

- Show the fields a backend adds beyond today's files, behind a switch that is off at first.
- Subnet names: as a tooltip of the number and in the filter, once the data carries them.
- Run the browser checks from this repo. Today the unit tests cover the logic and the smoke test covers the
  server; clicks, keys and the look were checked in a headless browser outside the repo.

## Logs

The container prints one line at start, then one line per request, for example:

```
dtaostats frontend: nginx 1.30.8 on port 8080; data folder holds: nothing; while it holds neither file the page shows: the files of https://dtaostats.io, read through this server
2026-12-02T06:38:18+00:00 200 GET /dtaostats.json 57 bytes 0.002s live MISS
2026-12-02T06:38:18+00:00 200 GET /dtaostats.json 57 bytes 0.000s live HIT
```

A request line is: time, status, method, path, bytes sent, seconds, and for a data file its source (`folder`,
`live` or `sample`) and what the server did about the live source: asked it (`MISS`, `EXPIRED`, `REVALIDATED`),
used its copy (`HIT`), or used the last copy because the source failed (`STALE`). Health checks are not logged.
nginx's own warnings and errors go to stderr. The page writes one line to the browser console for each new set
of data.

## Tests

```
docker compose --profile test run --rm test
```

The unit tests run in a node container with no network and no packages. They compare the page with dtaostats.io's
own page of the sample's block: the header, each cell and tooltip, the row order and the highlights of every sort
page the site served for that block, the number formats against Python's, the join of the two files, the filter
and the warnings.

```
docker compose -p dtaostats-smoke --profile smoke up --build --exit-code-from smoke web-test smoke
docker compose -p dtaostats-smoke --profile smoke down --volumes --rmi local
```

The smoke test starts the real image next to a stand-in for the live source, on a network with no way out, and
asks it for everything a browser and a live source would: the site's files and headers, every page name, the
three sources and their order, what reaches the source and what comes back, and both fallbacks. It runs under its
own project name, so the second command removes what the first started and leaves a running site alone.

## Sample and fixtures

- `sample/dtaostats.json` and `sample/dtaostats.csv` are dtaostats.io's own files as served on 2026-12-02 at
  04:49 UTC, block 9,631,888, unchanged.
- `tests/fixtures/page.json` is the site's page of the same block, cut into its parts: the header, the 128 rows
  with their 28 cells and tooltips, the lines around the table, and the row order and highlights of the 37 sort
  pages the site served for that block.
- `tests/fixtures/python-formats.json` is 2,560 numbers with the text Python prints for each.

## What is in the repo

```
compose.yaml          the service, and the two test profiles
Dockerfile            nginx with the site and the sample
nginx/                the server: process settings, the site, and two scripts that run at start
site/index.html       the page: the prompts, an empty table, the disclaimer
site/style.css        the look
site/js/columns.js    the table, column by column
site/js/derive.js     the values the page computes
site/js/format.js     number and date formats
site/js/load.js       reads the two files and joins them
site/js/table.js      order, filter and highlights; draws the rows
site/js/status.js     the warnings after the date
site/js/main.js       refresh, clicks and keys
sample/               the bundled data
tests/                unit tests, fixtures, smoke test
```

Software: nginx 1.30 and, for the tests only, node 24. Both are Docker Official Images pinned by digest. Packages:
0 direct and 0 transitive, at run time and in the tests.

## Known limits

- `m.price` and `dereg` are empty with today's two files, the two `m.price` pages have nothing to sort by, and
  the second half of the summary line is missing (see [Data](#data)).
- The date line shows the `time` of the JSON. dtaostats.io prints the start of its run there, about a minute
  earlier.
- The `+` mark and the days in the skull tooltip need the block number (JSON) and `registered_at` (CSV), so they
  need both files.
- The filter knows numbers only until the data has names.
- When the live source is down and no copy is left, each refresh of the page makes the server try it once more.
