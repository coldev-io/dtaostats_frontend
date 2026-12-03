// The server's rules for a live source that fails, read from its configuration. What nginx then does with them
// is the smoke test's part (tests/smoke/server.test.js).

import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "./sample.js";

const CONF = read("../nginx/site.conf.template");
const LIVE = CONF.slice(CONF.indexOf("location @live {"));
const span = (from, to) => Array.from({ length: to - from + 1 }, (unused, i) => from + i);

test("the page's policy allows its own files and nothing else, and the policy of a data file allows nothing", () => {
    const map = /^map \$uri \$policy \{\n((?: .*\n)+)\}$/m.exec(CONF)[1];
    const entries = [...map.matchAll(/^ +(\S+) +"([^"]+)";$/gm)].map((match) => [match[1], match[2]]);
    assert.equal(entries.length, map.trimEnd().split("\n").length); // every line of the map is read
    const rules = (policy) => {
        const list = policy.split("; ").map((rule) => rule.split(" "));
        assert.ok(list.every((rule) => rule.length === 2), policy); // one name and one source each
        return Object.fromEntries(list);
    };
    const none = { "default-src": "'none'", "base-uri": "'none'", "form-action": "'none'", "frame-ancestors": "'none'" };
    const own = { "script-src": "'self'", "style-src": "'self'", "img-src": "'self'", "connect-src": "'self'" };
    assert.deepEqual(Object.fromEntries(entries.map(([path, policy]) => [path, rules(policy)])), {
        "default": { ...none, ...own },
        "~^/(folder|live|sample)/": none,
    });
    // the one policy header takes its value from there on every answer; no place sets another, or one that only reports
    assert.deepEqual(CONF.match(/add_header Content-Security-Policy.*/g), ["add_header Content-Security-Policy $policy always;"]);

    // the inner paths the map names are the ones a data file can come from, and no other path is one of them
    const sources = new Set([...CONF.matchAll(/^ +set \$source (\w+);$/gm)].map((match) => match[1]));
    for (const match of read("../nginx/data-source.envsh").matchAll(/^ +DATA_SOURCE=(\w+)$/gm)) sources.add(match[1]);
    assert.deepEqual([...sources].sort(), ["folder", "live", "sample"]);
    assert.match(CONF, /^ +rewrite \^ \/\$source\$uri last;$/m);
    const inner = [...CONF.matchAll(/^ +location (?:\/(\w+)\/|@(\w+)) \{$/gm)].map((match) => match[1] ?? match[2]);
    assert.deepEqual([...new Set(inner)].sort(), ["folder", "live", "sample"]);
    // the icon a browser asks for by itself gets an empty answer
    assert.match(CONF, /^ +location = \/favicon\.ico \{\n +access_log off;\n +return 204;\n +\}$/m);
});

test("what a source sends along to make a browser act for it is held back", () => {
    const held = [...LIVE.matchAll(/^ +proxy_hide_header (\S+);$/gm)].map((match) => match[1]);
    assert.equal(held.length, LIVE.match(/proxy_hide_header/g).length);
    assert.equal(new Set(held).size, held.length);
    const kinds = {
        cookie: ["Set-Cookie"],
        caching: ["Cache-Control", "Expires", "Pragma"],
        security: ["Alt-Svc", "Strict-Transport-Security", "Content-Security-Policy", "Content-Security-Policy-Report-Only",
            "Access-Control-Allow-Origin", "Access-Control-Allow-Credentials", "Clear-Site-Data"],
        reporting: ["NEL", "Report-To", "Reporting-Endpoints"],
        acting: ["Link", "Refresh", "Content-Disposition"],
    };
    assert.deepEqual(held, Object.values(kinds).flat());
    // the smoke test's stand-in sends each of them, so the real server is seen to hold each one back
    const smoke = read("./smoke/server.test.js");
    const sent = /^const MEDDLING = \{\n((?: .*\n)+?)\};$/m.exec(smoke)[1];
    assert.deepEqual([...sent.matchAll(/^ +"([^"]+)": /gm)].map((match) => match[1]), held);
    // the life of a copy is this server's: the source's caching headers do not set it
    for (const name of ["Set-Cookie", "Cache-Control", "Expires", "Vary"]) assert.match(LIVE, new RegExp(`^ +proxy_ignore_headers .*\\b${name}\\b`, "m"));
});

test("an answer of the live source that is not the file gives the sample, or the last copy where nginx can", () => {
    assert.ok(CONF.includes("location @live {"));
    assert.match(LIVE, /^ +proxy_intercept_errors on;$/m);
    const pages = [...LIVE.matchAll(/^ +error_page ([0-9 ]+) = (\S+);$/gm)];
    assert.ok(pages.length > 0);
    assert.equal(CONF.match(/^ +error_page /gm).length, pages.length); // every such line is of this form, in this place
    for (const page of pages) assert.equal(page[2], "/sample$file");
    const codes = pages.flatMap((page) => page[1].split(" ").map(Number));
    // every status code with a registered meaning from 300 on, but 304 (the answer for an unchanged file), and
    // the codes of a CDN that cannot reach the source behind it
    const failures = [
        ...span(300, 303), ...span(305, 308), ...span(400, 418), ...span(421, 426), 428, 429, 431, 451,
        ...span(500, 508), 510, 511, ...span(520, 527), 530,
    ];
    assert.deepEqual(codes, failures);

    // The last copy comes first where nginx can serve one. Each code among those is in the list above too, so
    // that it gives the sample when there is no copy.
    const stale = /^ +proxy_cache_use_stale ([^;]+);$/m.exec(LIVE)[1].split(" ");
    for (const kind of ["error", "timeout", "invalid_header"]) assert.ok(stale.includes(kind), kind);
    const withCopy = stale.filter((kind) => kind.startsWith("http_")).map((kind) => Number(kind.slice(5)));
    assert.ok(withCopy.length > 0);
    for (const code of withCopy) assert.ok(codes.includes(code), String(code));
});

test("the server checks the live source's certificate, and passes on nothing of the viewer's request", () => {
    const set = (name) => [...LIVE.matchAll(new RegExp(`^ +${name} ([^;]+);$`, "gm"))].map((match) => match[1]);
    // The source is read over TLS under its own name, and its certificate must lead to an authority on the
    // system's list. With the check off, anyone on the way could hand the page other numbers.
    assert.deepEqual(set("proxy_ssl_verify"), ["on"]);
    assert.deepEqual(set("proxy_ssl_server_name"), ["on"]);
    assert.deepEqual(set("proxy_ssl_trusted_certificate"), ["/etc/ssl/certs/ca-certificates.crt"]);
    assert.equal(set("proxy_ssl_verify_depth").length, 1);
    assert.ok(Number(set("proxy_ssl_verify_depth")[0]) >= 1);
    // No header and no body of the viewer's request reach the source. It is told this server's own name for itself.
    assert.deepEqual(set("proxy_pass_request_headers"), ["off"]);
    assert.deepEqual(set("proxy_pass_request_body"), ["off"]);
    assert.deepEqual(set("proxy_set_header"), ['User-Agent "dtaostats-frontend"']);
    // This is the one place where the server reads from another one.
    assert.equal(CONF.match(/^ +proxy_pass /gm).length, 1);
    assert.match(LIVE, /^ +proxy_pass \$\{DATA_URL\}\$file;$/m);
});
