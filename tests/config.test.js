// The server's rules for a live source that fails, read from its configuration. What nginx then does with them
// is the smoke test's part (tests/smoke/server.test.js).

import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "./sample.js";

const CONF = read("../nginx/site.conf.template");
const LIVE = CONF.slice(CONF.indexOf("location @live {"));
const span = (from, to) => Array.from({ length: to - from + 1 }, (unused, i) => from + i);

test("the page's policy allows its own files and nothing else, the icon a browser asks for among them", () => {
    const policy = /^ +add_header Content-Security-Policy "([^"]+)" always;$/m.exec(CONF)[1];
    const rules = policy.split("; ").map((rule) => rule.split(" "));
    assert.ok(rules.every((rule) => rule.length === 2), policy); // one name and one source each
    assert.deepEqual(Object.fromEntries(rules), {
        "default-src": "'none'",
        "script-src": "'self'",
        "style-src": "'self'",
        "img-src": "'self'",
        "connect-src": "'self'",
        "base-uri": "'none'",
        "form-action": "'none'",
        "frame-ancestors": "'none'",
    });
    // no place sets another policy, or one that only reports
    assert.deepEqual(CONF.match(/add_header Content-Security-Policy\S*/g), ["add_header Content-Security-Policy"]);
    assert.match(CONF, /^ +location = \/favicon\.ico \{\n +access_log off;\n +return 204;\n +\}$/m);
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
