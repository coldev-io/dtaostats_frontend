# dtaostats frontend

Coldev Part 1: a compact, terminal-inspired table that keeps the current dtaostats site's emphasis on comparative metrics while improving sorting, filtering, readability, mobile use, and error handling. No JavaScript framework, build step, external fonts, analytics or browser dependencies.

Previews: [desktop](docs/screenshots/desktop.png) · [mobile](docs/screenshots/mobile.png).

## Run

```bash
docker compose up --build -d
# Open http://localhost:8080
```

Or use Python 3.11+ directly:

```bash
python3 server.py
```

The bundled `public/data/dtaostats.json` is a **frozen runtime-498 example acquired on 7 December 2026**, covering 134 subnets. It contains the Python backend's explicitly approximate forecast and is not a live data service. Its timestamp and stale status remain visible. To serve a live producer, replace that file, or mount its output directory read-only at `/app/public/data` in the container. A different same-origin path can be selected with `?data=/path/dtaostats.json`; a remote HTTP(S) URL also works when its server permits CORS. Credentials and wallet access are not required.

## Features

- Supports the existing JSON's `time`, `block`, and `sn<N>` layout and the extended Python/native outputs. Metadata is never mistaken for a subnet.
- Sort any visible column in either direction. Unavailable numbers stay at the bottom and display an em dash; they are never converted into zero.
- Search by subnet number, choose overview/liquidity/forecast/all columns, upload a local JSON file, and download the normalized table as CSV.
- Block/time/source and freshness indicators, 60-second optional refresh, request timeout and previous-valid-snapshot retention on failure. Uploaded local files are not overwritten by auto-refresh.
- Horizontal scrolling with sticky subnet IDs and headings, keyboard controls, explicit sort state, metric definitions, accessible status messages and positive/negative return coloring.
- Dynamic data uses DOM text nodes. The server serves only `public/`, disables directory listings, and supplies content-type and content-security headers.

The legacy `burnpct` is a **fraction of total emission**, while `yield_4wpct` is an already-percent combined return. No conversion by a presumed 41% miner allocation is applied. Missing EMA, forecast or legacy dissolution metrics remain visibly unavailable. The UI displays the producer's forecast assumptions and horizon. Pool liquidation scenarios and displayed dissolution ratios are not guaranteed redemption proceeds.

## Verify

```bash
npm test       # Node 20+; no npm install needed
```

The data tests cover legacy field units, malformed rows, missing metrics, sorting and CSV export. Desktop (1440px) and mobile (390px) browser smoke checks cover loading, search, column selection, empty states and sort accessibility. A Docker build and read-only serving smoke check are also part of local validation.

## Submission

The public hotkey is in `coldev.json`. Keep `LICENSE` unchanged. Run `python3 tools/preflight.py`, commit the final source, and use the SDK-compatible submission script to commit the exact 40-character Git hash on SN72 before block **9680000**. Verify finalization. After the on-chain commitment, push and open the PR no later than 24 hours after the deadline, then leave the PR unchanged until evaluation. Local preparation performs no chain transaction or publication.

The original submission script is retained in `tools/upstream_submit_work.py`. The compatible `submit_work.py` preserves its UTF-8 Raw40 payload and whitelist, adds an offline `--dry-run`, checks a clean exact-HEAD checkout, waits for finalization and verifies the stored hash and commitment block. Install `requirements-submit.lock` in a separate Python 3.12 environment. The Raw40 call was successfully encoded against live Finney metadata. Live submission is a separate, explicit signing command; the application and tests never submit transactions.
