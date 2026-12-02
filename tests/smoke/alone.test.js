// Smoke test of the image as it comes. web-alone is the image of web started with no setting and no data folder,
// as a bare `docker run` starts it, on the smoke test's network without a way out. It has no source to ask, so
// what it serves is the page and the bundled sample.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import { before, test } from "node:test";

const repo = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One request to web-alone. */
function ask(path) {
    return new Promise((resolve, reject) => {
        const request = http.request({ host: "web-alone", port: 8080, path }, (response) => {
            const parts = [];
            response.on("data", (part) => parts.push(part));
            response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts).toString() }));
        });
        request.on("error", reject);
        request.end();
    });
}

// The server gets 20 s to come up. The limit is on the clock, not on the number of tries: asking for a server
// that has stopped can take seconds each time.
before(async () => {
    const end = Date.now() + 20_000;
    while (Date.now() < end) {
        const up = await ask("/healthz").catch(() => undefined);
        if (up?.status === 200) return;
        await sleep(200);
    }
    throw new Error("web-alone did not come up");
});

test("the image started with no setting serves the page and the bundled sample, and says that it is the sample", async () => {
    const page = await ask("/");
    assert.equal(page.status, 200);
    assert.equal(page.body, repo("site/index.html"));
    for (const name of ["dtaostats.json", "dtaostats.csv"]) {
        // twice: the second answer is as the first, there is no copy of another server to take its place
        for (const round of ["first", "second"]) {
            const file = await ask(`/${name}`);
            assert.equal(file.status, 200, `${name} ${round}`);
            assert.equal(file.body, repo(`sample/${name}`), `${name} ${round}`);
            assert.equal(file.headers["x-data-source"], "sample", `${name} ${round}`);
            assert.equal(file.headers["x-cache-status"], undefined, `${name} ${round}`);
        }
    }
    assert.equal((await ask("/healthz")).status, 200);
});
