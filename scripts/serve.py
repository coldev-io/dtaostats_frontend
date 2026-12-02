#!/usr/bin/env python3
"""Serve the dtaostats frontend without Docker (Python 3.9+, standard library only).

    python3 scripts/serve.py                      # data proxied from https://dtaostats.io
    python3 scripts/serve.py --data-dir ../out    # data written by the backend

Legacy sorted pages (/priced.html, /est_yieldu.html, ...) are served by index.html,
and dtaostats.json / dtaostats.csv come from --data-dir when present there, else
from --upstream (cached for --cache seconds).
"""
import argparse
import http.server
import json
import logging
import re
import time
import urllib.request
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"
DATA_FILES = {"/dtaostats.json": "application/json", "/dtaostats.csv": "text/csv"}
LEGACY_PAGE = re.compile(r"^/[a-z_]+[du]\.html$")
log = logging.getLogger("serve")


class Handler(http.server.SimpleHTTPRequestHandler):
    args: argparse.Namespace
    cache: dict = {}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(SITE), **kw)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in DATA_FILES:
            return self.send_data(path)
        if path == "/config.json":
            body = json.dumps({"refreshSeconds": self.args.refresh}).encode()
            return self.send_bytes(body, "application/json")
        if LEGACY_PAGE.match(path):
            self.path = "/index.html"
        return super().do_GET()

    def send_data(self, path):
        local = Path(self.args.data_dir) / path.lstrip("/") if self.args.data_dir else None
        if local and local.is_file():
            return self.send_bytes(local.read_bytes(), DATA_FILES[path])
        cached = self.cache.get(path)
        if cached is None or time.monotonic() - cached[0] > self.args.cache:
            try:
                with urllib.request.urlopen(self.args.upstream + path, timeout=20) as r:
                    cached = (time.monotonic(), r.read())
                self.cache[path] = cached
            except OSError as e:
                log.warning("upstream %s%s failed: %s", self.args.upstream, path, e)
                if cached is None:
                    return self.send_error(502, f"upstream unavailable: {e}")
        return self.send_bytes(cached[1], DATA_FILES[path])

    def send_bytes(self, body, content_type):
        self.send_response(200)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    p.add_argument("--port", type=int, default=8080)
    p.add_argument("--bind", default="127.0.0.1")
    p.add_argument("--data-dir", help="directory with dtaostats.json / dtaostats.csv")
    p.add_argument("--upstream", default="https://dtaostats.io", help="fallback data source")
    p.add_argument("--cache", type=int, default=30, help="seconds to cache upstream data")
    p.add_argument("--refresh", type=int, default=60, help="seconds between browser refreshes")
    args = p.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    Handler.args = args
    with http.server.ThreadingHTTPServer((args.bind, args.port), Handler) as server:
        log.info("serving %s on http://%s:%d (data: %s)", SITE, args.bind, args.port,
                 args.data_dir or args.upstream)
        server.serve_forever()


if __name__ == "__main__":
    main()
