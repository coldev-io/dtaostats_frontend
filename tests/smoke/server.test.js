// Smoke test of the real container. It runs in the smoke container next to web-test (the image of web) on a network
// without a way out. This file also plays the live source: web-test reads http://smoke:9000, which is the stand-in
// below, so every request the server makes is seen here.
// Run: docker compose -p dtaostats-smoke --profile smoke up --build --exit-code-from smoke web-test smoke

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { after, before, test } from "node:test";
import { SORTS } from "../../site/js/columns.js";

const DATA = "/data"; // the data folder of web-test
const NAMES = ["/dtaostats.json", "/dtaostats.csv"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// The stand-in gives a copy 2 s to live. nginx counts in whole seconds, so that can last up to 3 s.
const outlive = () => sleep(3200);
const repo = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

/** One request to web-test, sent as it is given: no header is added and the body is not unpacked. */
function ask(path, headers = {}, method = "GET") {
    return new Promise((resolve, reject) => {
        const request = http.request({ host: "web-test", port: 8080, path, method, headers }, (response) => {
            const parts = [];
            response.on("data", (part) => parts.push(part));
            response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts).toString() }));
        });
        request.on("error", reject);
        request.end();
    });
}

const WRITTEN = "Wed, 02 Dec 2026 04:48:52 GMT";
// What a source may send along to make a viewer's browser act for it on this site. None of it may come through.
const MEDDLING = {
    "Set-Cookie": "tracker=1",
    "Cache-Control": "public, max-age=86400",
    "Expires": "Thu, 01 Jan 2099 00:00:00 GMT",
    "Pragma": "public",
    "Alt-Svc": 'h3=":9000"',
    "Strict-Transport-Security": "max-age=1",
    "Content-Security-Policy": "script-src *",
    "Content-Security-Policy-Report-Only": "default-src 'none'; report-uri http://smoke:9000/seen",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Credentials": "true",
    "Clear-Site-Data": '"storage"',
    "NEL": '{"report_to": "seen", "max_age": 86400}',
    "Report-To": '{"group": "seen", "max_age": 86400, "endpoints": [{"url": "http://smoke:9000/seen"}]}',
    "Reporting-Endpoints": 'seen="http://smoke:9000/seen"',
    "Link": "<http://smoke:9000/seen.js>; rel=preload; as=script",
    "Refresh": "0; url=http://smoke:9000/seen",
    "Content-Disposition": 'attachment; filename="other.exe"',
};
// The two policies of nginx/site.conf.template: for the page, and for a data file.
const NOTHING = "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const OWN_FILES = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// The stand-in for the live source. `answer` says how it answers a path: "ok", "hang", or a status code.
const source = {
    seen: [],
    answer: {},
    body: { "/dtaostats.json": '{"time": 1, "block": 1, "sn1": {"price": 0.5}}', "/dtaostats.csv": "sn,price\n1,0.5\n" },
};
const server = http.createServer((request, response) => {
    source.seen.push({ method: request.method, url: request.url, headers: request.headers });
    const answer = source.answer[request.url] ?? "ok";
    const body = source.body[request.url];
    if (answer === "hang") return;
    if (answer !== "ok" || body === undefined) {
        response.writeHead(answer === "ok" ? 404 : Number(answer), MEDDLING);
        response.end("no");
        return;
    }
    const etag = `"v${body.length}"`;
    // The copy lives 2 s here instead of a minute, so the test need not wait one.
    const headers = { ETag: etag, "Last-Modified": WRITTEN, "X-Accel-Expires": "2", ...MEDDLING };
    if (request.headers["if-none-match"] === etag) {
        response.writeHead(304, headers);
        response.end();
        return;
    }
    const type = request.url.endsWith(".json") ? "application/json" : "text/csv";
    response.writeHead(200, { ...headers, "Content-Type": type, "Content-Length": Buffer.byteLength(body), "Accept-Ranges": "bytes" });
    response.end(body);
});
const reached = (name) => source.seen.filter((request) => request.url === name).length;
/** The meddling headers that came through in an answer. Two of the names are this server's own, with its values. */
function meddled(answer) {
    assert.equal(answer.headers["cache-control"], "no-cache");
    assert.equal(answer.headers["content-security-policy"], NOTHING);
    const own = ["cache-control", "content-security-policy"];
    return Object.keys(MEDDLING).map((name) => name.toLowerCase()).filter((name) => name in answer.headers && !own.includes(name));
}

before(async () => {
    await new Promise((resolve) => server.listen(9000, "0.0.0.0", resolve));
    // The server gets 20 s to come up. The limit is on the clock, not on the number of tries: asking for a server
    // that has stopped can take seconds each time.
    const end = Date.now() + 20_000;
    while (Date.now() < end) {
        const up = await ask("/healthz").catch(() => undefined);
        if (up?.status === 200) return;
        await sleep(200);
    }
    throw new Error("web-test did not come up");
});
after(() => {
    for (const name of NAMES) rmSync(DATA + name, { force: true });
    server.closeAllConnections();
    server.close();
});

test("the page, its style and its scripts are served as they are in the repo, with the safety headers", async () => {
    const page = await ask("/");
    assert.equal(page.status, 200);
    assert.equal(page.headers["content-type"], "text/html; charset=utf-8");
    assert.equal(page.body, repo("site/index.html"));
    assert.equal(page.headers["cache-control"], "no-cache");
    assert.equal(page.headers["x-content-type-options"], "nosniff");
    assert.equal(page.headers["referrer-policy"], "no-referrer");
    assert.equal(page.headers["content-security-policy"], OWN_FILES);
    assert.equal(page.headers.server, "nginx"); // no version
    // the icon a browser asks for by itself: an empty answer, under the same policy
    const icon = await ask("/favicon.ico");
    assert.deepEqual([icon.status, icon.body, icon.headers["content-security-policy"]], [204, "", OWN_FILES]);
    assert.equal((await ask("/", { "If-None-Match": page.headers.etag })).status, 304);

    const style = await ask("/style.css");
    assert.equal(style.headers["content-type"], "text/css; charset=utf-8");
    assert.equal(style.body, repo("site/style.css"));
    const scripts = readdirSync(new URL("../../site/js/", import.meta.url));
    assert.ok(scripts.includes("main.js"));
    for (const name of scripts) {
        const script = await ask(`/js/${name}`);
        assert.equal(script.headers["content-type"], "application/javascript; charset=utf-8", name);
        assert.equal(script.body, repo(`site/js/${name}`), name);
        assert.ok(script.headers["content-security-policy"], name);
    }
    const packed = await ask("/js/columns.js", { "Accept-Encoding": "gzip" });
    assert.equal(packed.headers["content-encoding"], "gzip");
});

test("every page name of dtaostats.io is the app, and no other name is", async () => {
    const page = (await ask("/")).body;
    const names = [...SORTS.keys()].flatMap((id) => [`/${id}d.html`, `/${id}u.html`]);
    assert.equal(names.length, 2 * SORTS.size);
    // a query string names the same page: `?sim` is how the page keeps the choice of its added columns
    for (const name of [...names, "/index.html", "/?sim", "/priced.html?sim"]) {
        const answer = await ask(name);
        assert.equal(answer.status, 200, name);
        assert.equal(answer.body, page, name);
    }
    for (const name of ["/priced.htm", "/pricex.html", "/unknownd.html", "/js/nothing.js", "/tests/sample.js", "/.env", "/nginx/site.conf.template"]) {
        assert.equal((await ask(name)).status, 404, name);
    }
});

test("only reads are answered, and the server's inner paths are not", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) assert.equal((await ask("/", {}, method)).status, 405, method);
    assert.equal((await ask("/", {}, "HEAD")).status, 200);
    for (const path of ["/folder/dtaostats.json", "/live/dtaostats.json", "/live/", "/sample/nothing.json"]) {
        assert.equal((await ask(path)).status, 404, path);
    }
    // the bundled sample by its own path, which the page asks for when the live source sends files it cannot read
    for (const name of NAMES) {
        const answer = await ask(`/sample${name}`);
        assert.equal(answer.status, 200, name);
        assert.equal(answer.headers["x-data-source"], "sample", name);
        assert.equal(answer.headers["content-security-policy"], NOTHING, name);
        assert.equal(answer.body, repo(`sample${name}`), name);
    }
    assert.deepEqual(source.seen, []); // nothing so far made the server ask its source
});

test("with an empty data folder a file is read from the live source, and nothing of the viewer reaches it", async () => {
    const [name] = NAMES;
    const viewer = { Cookie: "session=secret", Referer: "http://viewer.example/", "X-Forwarded-For": "203.0.113.9", Authorization: "Bearer secret", "User-Agent": "a-browser", "Accept-Language": "xx" };
    const first = await ask(name, viewer);
    assert.equal(first.status, 200);
    assert.equal(first.body, source.body[name]);
    assert.equal(first.headers["x-data-source"], "live");
    assert.equal(first.headers["x-cache-status"], "MISS");
    // The source's cookie and its rules for browsers stay behind. These are all headers of the answer: the
    // file's own (type, length, tag, date of writing, and that parts of it can be asked for), this server's, and
    // the two that say where the file is from. dtaostats.io's answers give the same list of names.
    const own = ["accept-ranges", "content-length", "content-type", "etag", "last-modified"];
    const servers = ["cache-control", "connection", "content-security-policy", "date", "referrer-policy", "server", "vary", "x-content-type-options"];
    assert.deepEqual(Object.keys(first.headers).sort(), [...own, ...servers, "x-cache-status", "x-data-source"].sort());
    assert.equal(first.headers["cache-control"], "no-cache");
    assert.equal(first.headers["x-content-type-options"], "nosniff");
    assert.equal(first.headers["content-security-policy"], NOTHING);
    assert.equal(first.headers["content-type"], "application/json; charset=utf-8"); // the source's type, this server's charset
    assert.equal(first.headers["last-modified"], WRITTEN);

    const again = await ask(name, viewer);
    assert.equal(again.headers["x-cache-status"], "HIT");
    assert.equal(again.body, source.body[name]);
    assert.equal(reached(name), 1, "the second viewer is served from the copy");
    // A query string or a doubled slash names the same file and the same copy: a viewer cannot make the server
    // ask its source by changing the address, and nothing of the address would reach the source.
    for (const path of [`${name}?a=1&b=%3Cscript%3E`, `${name}?`, `/${name}`]) {
        const odd = await ask(path, viewer);
        assert.deepEqual([odd.status, odd.headers["x-cache-status"], odd.body], [200, "HIT", source.body[name]], path);
    }
    assert.equal(reached(name), 1, "and the source was not asked again");
    assert.equal((await ask(name, { "If-None-Match": first.headers.etag })).status, 304);

    assert.equal(source.seen.length, 1);
    const [request] = source.seen;
    assert.equal(request.method, "GET");
    // the whole request: where it goes, who asks, and at most how the connection is kept
    assert.deepEqual(Object.keys(request.headers).filter((key) => key !== "connection").sort(), ["host", "user-agent"]);
    assert.equal(request.headers["user-agent"], "dtaostats-frontend");
    assert.equal(request.headers.host, "smoke:9000");
});

test("when the live source fails and the server has no copy, the bundled sample is served and marked", async () => {
    const name = "/dtaostats.csv"; // never read so far, so there is no copy of it
    const sample = repo("sample/dtaostats.csv");
    for (const answer of ["500", "404", "301", "418", "522"]) {
        source.answer[name] = answer;
        const tries = reached(name);
        const fallback = await ask(name);
        assert.equal(fallback.status, 200, answer);
        assert.equal(fallback.body, sample, answer);
        assert.equal(fallback.headers["x-data-source"], "sample");
        assert.deepEqual(meddled(fallback), [], answer); // nothing of the failing answer comes along
        assert.equal(reached(name), tries + 1, "the source was tried once");
    }
    // a source that accepts the request and never answers is given up after 5 s
    source.answer[name] = "hang";
    const started = Date.now();
    const late = await ask(name);
    const waited = Date.now() - started;
    assert.equal(late.body, sample);
    assert.equal(late.headers["x-data-source"], "sample");
    assert.ok(waited > 4000 && waited < 9000, `given up after ${waited} ms`);

    // the source is back: the file is live, and a copy now exists
    source.answer[name] = "ok";
    const live = await ask(name);
    assert.equal(live.body, source.body[name]);
    assert.equal(live.headers["x-data-source"], "live");
    assert.equal(live.headers["x-cache-status"], "MISS");
});

test("when the live source fails and the server has a copy, the copy is served and marked", async () => {
    const [name] = NAMES;
    await outlive();
    for (const answer of ["503", "404", "429"]) {
        source.answer[name] = answer;
        const asked = reached(name);
        const stale = await ask(name);
        assert.equal(stale.status, 200, answer);
        assert.equal(stale.body, source.body[name]);
        assert.equal(stale.headers["x-data-source"], "live");
        assert.equal(stale.headers["x-cache-status"], "STALE");
        assert.deepEqual(meddled(stale), [], answer);
        // a failure is not remembered: while the source fails, every request for the file asks it once more
        assert.equal(reached(name), asked + 1, answer);
    }
    // on a redirect, or an error code nginx keeps no copy for, the sample is served although there is a copy
    for (const answer of ["302", "522"]) {
        source.answer[name] = answer;
        const asked = reached(name);
        const fallback = await ask(name);
        assert.equal(fallback.status, 200, answer);
        assert.equal(fallback.body, repo(`sample${name}`), answer);
        assert.equal(fallback.headers["x-data-source"], "sample", answer);
        assert.deepEqual(meddled(fallback), [], answer);
        assert.equal(reached(name), asked + 1, answer);
    }
    // back again: a changed file replaces the copy
    source.answer[name] = "ok";
    source.body[name] = '{"time": 2, "block": 2, "sn1": {"price": 0.25}, "sn2": {"price": 2}}';
    const fresh = await ask(name);
    assert.equal(fresh.body, source.body[name]);
    assert.equal(fresh.headers["x-cache-status"], "EXPIRED");
    // and an unchanged file costs the source one short answer: the server asks with the copy's tag
    await outlive();
    const tries = reached(name);
    const same = await ask(name);
    assert.equal(same.headers["x-cache-status"], "REVALIDATED");
    assert.equal(same.body, source.body[name]);
    assert.equal(reached(name), tries + 1);
    assert.equal(source.seen.at(-1).headers["if-none-match"], fresh.headers.etag);
});

test("every request the server made to its source was a plain GET of one of the two files, with no viewer header", () => {
    assert.ok(source.seen.length > 0);
    for (const request of source.seen) {
        assert.equal(request.method, "GET");
        assert.ok(NAMES.includes(request.url), request.url);
        assert.equal(request.headers["user-agent"], "dtaostats-frontend");
        const others = Object.keys(request.headers).filter((key) => !["connection", "host", "user-agent", "if-none-match", "if-modified-since"].includes(key));
        assert.deepEqual(others, []);
    }
});

test("the data folder comes first: as soon as it holds a file, the page gets the folder's files and nothing else", async () => {
    const mine = '{"time": 3, "block": 3, "sn7": {"price": 7}}';
    writeFileSync(`${DATA}/.dtaostats.json.new`, mine);
    renameSync(`${DATA}/.dtaostats.json.new`, `${DATA}/dtaostats.json`);
    const asked = source.seen.length;
    const fromFolder = await ask("/dtaostats.json");
    assert.equal(fromFolder.status, 200);
    assert.equal(fromFolder.body, mine);
    assert.equal(fromFolder.headers["x-data-source"], "folder");
    assert.equal(fromFolder.headers["x-cache-status"], undefined);
    assert.equal(fromFolder.headers["content-security-policy"], NOTHING);
    assert.equal((await ask("/dtaostats.csv")).status, 404, "the folder has no csv, so there is none: no mix of sources");
    assert.equal(source.seen.length, asked, "the live source is not asked while the folder holds a file");

    rmSync(`${DATA}/dtaostats.json`);
    assert.equal((await ask("/dtaostats.json")).headers["x-data-source"], "live");
});

test("a data file the server may not read is refused, and no other source steps in for it", async () => {
    // What a writer leaves behind that makes its temporary file for itself alone and renames it into place.
    // The server runs as a user of its own, so the file has to be readable by all.
    const mine = '{"time": 4, "block": 4, "sn7": {"price": 7}}';
    writeFileSync(`${DATA}/.dtaostats.json.new`, mine, { mode: 0o600 });
    renameSync(`${DATA}/.dtaostats.json.new`, `${DATA}/dtaostats.json`);
    assert.equal(statSync(`${DATA}/dtaostats.json`).mode & 0o777, 0o600);
    const asked = source.seen.length;
    const refused = await ask("/dtaostats.json");
    assert.equal(refused.status, 403);
    assert.ok(!refused.body.includes("sn7"));
    assert.equal(source.seen.length, asked, "the live source is not asked: the folder holds the file");

    chmodSync(`${DATA}/dtaostats.json`, 0o644);
    const allowed = await ask("/dtaostats.json");
    assert.deepEqual([allowed.status, allowed.body, allowed.headers["x-data-source"]], [200, mine, "folder"]);
    rmSync(`${DATA}/dtaostats.json`);
});

test("the start script takes a plain http(s) address as the live source and refuses anything else", () => {
    const settle = (url) => {
        const script = '. /repo/nginx/data-source.envsh; printf "%s|%s|%s|%s" "$DATA_SOURCE" "$DATA_URL" "$DATA_RESOLVER" "$DATA_NOTE"';
        const env = { PATH: process.env.PATH, ...(url !== undefined && { DATA_URL: url }) };
        const [from, address, resolver, note] = execFileSync("sh", ["-eu", "-c", script], { env, encoding: "utf8" }).split("|");
        return { from, address, resolver, note };
    };
    for (const url of ["https://dtaostats.io", "https://dtaostats.io/", "https://dtaostats.io///"]) {
        const live = settle(url);
        assert.deepEqual([live.from, live.address, live.note], ["live", "https://dtaostats.io", ""], url);
        assert.match(live.resolver, /^resolver( [0-9a-f.:[\]]+)+ valid=30s;$/);
    }
    assert.equal(settle("http://backend:8000/out/").address, "http://backend:8000/out");
    const off = { from: "sample", address: "", resolver: "" };
    assert.deepEqual(settle(undefined), { ...off, note: "DATA_URL is empty" });
    assert.deepEqual(settle(""), { ...off, note: "DATA_URL is empty" });
    assert.deepEqual(settle("/"), { ...off, note: "DATA_URL is empty" });
    for (const url of ["dtaostats.io", "ftp://dtaostats.io", "https://", "file:///etc/passwd"]) {
        assert.deepEqual(settle(url), { ...off, note: "DATA_URL does not start with http:// or https://" }, url);
    }
    // an address that can never answer is not called the live source in the start line
    for (const url of ["https://:", "https://.", "http://-x", "https://:8000/out", "http://_"]) {
        assert.deepEqual(settle(url), { ...off, note: "DATA_URL names no host" }, url);
    }
    for (const url of ["http://http://x", "https://host//out", "https:////host"]) {
        assert.deepEqual(settle(url), { ...off, note: "DATA_URL holds a second //" }, url);
    }
    assert.equal(settle("http://0.0.0.0:8000").address, "http://0.0.0.0:8000"); // a host may start with a digit
    for (const url of ["https://a b", "https://x;}", 'https://x"', "https://x$y", "https://user:pw@host", "https://x\ny", "https://x?a=b", "https://x'"]) {
        assert.deepEqual(settle(url), { ...off, note: "DATA_URL holds a character that is not allowed" }, JSON.stringify(url));
    }
});
