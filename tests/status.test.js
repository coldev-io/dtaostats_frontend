// The warnings on the date line: the bundled sample, old data, a source that cannot be reached, a failed refresh.

import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../site/js/load.js";
import { STALE_SECONDS, origin, warnings } from "../site/js/status.js";
import { PAIR, read } from "./sample.js";

const T = PAIR.time; // when the sample was written, in seconds
const at = (seconds) => (T + seconds) * 1000;
/** A state as load() gives it, with the sample's data from the named source. */
const state = (source, more = {}) => ({ data: { ...PAIR, source }, file: { cache: "" }, problems: [], ...more });

test("fresh data of the data folder or the live source carries no warning", () => {
    assert.deepEqual(warnings(state("folder"), "", at(0)), []);
    assert.deepEqual(warnings(state("live"), "", at(STALE_SECONDS)), []);
    assert.deepEqual(warnings(undefined, "", at(0)), []); // nothing is said before the first answer
});

test("the bundled sample is named as such, whatever its age", () => {
    assert.deepEqual(warnings(state("sample"), "", at(0)), ["bundled sample, not live data"]);
    assert.deepEqual(warnings(state("sample"), "", at(90 * 86400)), ["bundled sample, not live data"]);
});

test("data older than the limit is called old, by the clock that is passed in", () => {
    assert.deepEqual(warnings(state("folder"), "", at(STALE_SECONDS + 1)), [`data is ${STALE_SECONDS / 60} minutes old`]);
    assert.deepEqual(warnings(state("live"), "", at(119 * 60 + 59)), ["data is 119 minutes old"]);
    assert.deepEqual(warnings(state("live"), "", at(2 * 3600)), ["data is 2 hours old"]);
    assert.deepEqual(warnings(state("live"), "", at(47 * 3600 + 3599)), ["data is 47 hours old"]);
    assert.deepEqual(warnings(state("live"), "", at(48 * 3600)), ["data is 2 days old"]);
    const timeless = state("folder");
    timeless.data.time = NaN;
    assert.deepEqual(warnings(timeless, "", at(0)), ["the data does not say when it was written"]);
});

test("a stale copy of the live source, a failed refresh and the reader's problems are all said", () => {
    const stale = state("live", { file: { cache: "STALE" }, problems: ["the csv is of another run"] });
    assert.deepEqual(warnings(stale, "", at(0)), ["the live source cannot be reached, this is its last copy", "the csv is of another run"]);
    assert.deepEqual(warnings(state("folder"), "Failed to fetch", at(0)), ["refresh failed (Failed to fetch), this is the last data read"]);
    assert.deepEqual(warnings(undefined, "dtaostats.json: HTTP 500", at(0)), ["no data: dtaostats.json: HTTP 500"]);
});

test("newer data that waits for a selection to end is said, next to the age of what the page shows", () => {
    const WAITS = "newer data waits until no text is selected";
    assert.deepEqual(warnings(state("folder"), "", at(0), true), [WAITS]);
    assert.deepEqual(warnings(state("folder"), "", at(0), false), []);
    assert.deepEqual(warnings(state("live"), "", at(STALE_SECONDS + 60), true), [WAITS, `data is ${STALE_SECONDS / 60 + 1} minutes old`]);
    assert.deepEqual(warnings(state("sample"), "", at(0), true), [WAITS, "bundled sample, not live data"]);
    // a refresh that fails while newer data waits: what the page shows is then not the last data read
    assert.deepEqual(warnings(state("folder"), "Failed to fetch", at(0), true), ["refresh failed (Failed to fetch)", WAITS]);
    assert.deepEqual(warnings(undefined, "", at(0), true), []); // before the first table nothing waits
});

test("the tooltip of the date line names the block, the files and their source", () => {
    assert.equal(origin(state("sample")), `block ${PAIR.block}, ${PAIR.subnets.length} subnets, read from dtaostats.json and dtaostats.csv of the bundled sample`);
    assert.equal(origin(state("folder")).split(" of ").pop(), "the data folder");
    assert.equal(origin(state("")).split(" of ").pop(), "this server");
    const alone = state("live");
    alone.data.inputs = "csv";
    delete alone.data.block;
    assert.equal(origin(alone), `${PAIR.subnets.length} subnets, read from dtaostats.csv of the live source`);
});

test("what load() gives is what the warnings and the tooltip take", async () => {
    const answer = (name) => new Response(read(`../sample/${name}`), { headers: { "X-Data-Source": "sample", Date: new Date(at(5)).toUTCString() } });
    const loaded = await load({}, async (name) => answer(name));
    assert.deepEqual(warnings(loaded, "", loaded.now), ["bundled sample, not live data"]);
    assert.ok(origin(loaded).endsWith("of the bundled sample"));
    loaded.data.source = "folder";
    assert.deepEqual(warnings(loaded, "", loaded.now), []);
    assert.deepEqual(warnings(loaded, "", loaded.now + (STALE_SECONDS + 60) * 1000), [`data is ${STALE_SECONDS / 60 + 1} minutes old`]);
});

test("a copy the server kept of a source that fails is called one, also when it comes with a 304", async () => {
    const COPY = "the live source cannot be reached, this is its last copy";
    /** The server's answers while its own cache says `cache` about the live source. */
    const answering = (cache) => async (name, options) => {
        const headers = { "X-Data-Source": "live", "X-Cache-Status": cache, "ETag": '"e1"', Date: new Date(at(5)).toUTCString() };
        if (options.headers["If-None-Match"] === '"e1"') return new Response(null, { status: 304, headers });
        return new Response(read(`../sample/${name}`), { headers });
    };
    const first = await load({}, answering("STALE"));
    assert.deepEqual(warnings(first, "", first.now), [COPY]);
    const reached = await load(first, answering("HIT"));
    assert.equal(reached.data, first.data); // the same files, by a 304
    assert.deepEqual(warnings(reached, "", reached.now), []);
    const lost = await load(reached, answering("STALE"));
    assert.equal(lost.data, first.data);
    assert.deepEqual(warnings(lost, "", lost.now), [COPY]);
});
