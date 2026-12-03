// The page's own script, site/js/main.js, run against a stand-in page (page.js): what it draws at start, when it
// asks its server again, what a click, a key and a touch do, and what it says when the server fails.

import assert from "node:assert/strict";
import { test } from "node:test";
import { CELLS, COLUMNS, DEFAULT_SORT, MORE, MORE_CELLS, MORE_TEXT, SORTS, TABLE_TEXT } from "../site/js/columns.js";
import { utcDate } from "../site/js/format.js";
import { TIMEOUT_MS, join, readJson } from "../site/js/load.js";
import { STALE_SECONDS } from "../site/js/status.js";
import { captionOf, helpOf, highlighted, order, shownSort, sortOf, summary, titleOf } from "../site/js/table.js";
import { ORIGIN, open } from "./page.js";
import { read } from "./sample.js";

const JSON_TEXT = read("../sample/dtaostats.json");
const PERIOD = 60_000; // the README's "once a minute", in ms
const BLOCK = 12_000; // the README's "once a block", in ms

/** The sample's JSON as a later run of its writer leaves it: `blocks` blocks on. */
function later(blocks) {
    const doc = JSON.parse(JSON_TEXT);
    return JSON.stringify({ ...doc, time: doc.time + 12 * blocks, block: doc.block + blocks });
}
/** A JSON as a backend writes it: with simulated yields in α on every subnet's entry. */
function withYields(text) {
    const doc = JSON.parse(text);
    const horizons = { 7200: { alpha_yield_pct: 0.1 }, 50400: { alpha_yield_pct: 0.7 }, 201600: { alpha_yield_pct: 2.8 } };
    for (const key of Object.keys(doc)) if (/^sn\d+$/.test(key)) doc[key].sim = { none: horizons, root: horizons, root_miner: horizons };
    return JSON.stringify(doc);
}
/** What the page has of a JSON alone. */
const data = (text) => join(readJson(text));
const FIRST = data(JSON_TEXT);

/**
 * The page's server with a JSON in its data folder and no CSV. It answers as nginx does: with its clock, the
 * source and a tag, and with a 304 when the page names the tag it has. Setting `down` makes it unreachable;
 * `cache` is its word on the copy it serves, which nginx gives for a live source only. A promise in `held`
 * keeps its answers back until the promise is kept. `source` says where it has the file from.
 */
function server() {
    const it = { text: JSON_TEXT, now: (Math.ceil(FIRST.time) + 5) * 1000, down: "", cache: "", source: "folder", requests: [] };
    it.answer = async (name, options) => {
        it.requests.push(name);
        await it.held;
        if (it.down) throw new TypeError(it.down);
        const headers = { "Date": new Date(it.now).toUTCString(), "X-Data-Source": it.source, "X-Cache-Status": it.cache };
        if (name !== "dtaostats.json") return new Response("", { status: 404, headers });
        headers.ETag = `"${JSON.parse(it.text).block}"`;
        if (options.headers["If-None-Match"] === headers.ETag) return new Response(null, { status: 304, headers });
        return new Response(it.text, { headers });
    };
    return it;
}

/** A minute passes and the page's timer fires. Resolves when the page is done with what that started. */
async function minute(page) {
    page.clock.ms += PERIOD;
    page.timers[0].run();
    await page.settled();
}
/** The same for the time of one block, which is the time from one firing of the timer to the next. */
async function block(page) {
    page.clock.ms += BLOCK;
    page.timers[0].run();
    await page.settled();
}

const ids = (page) => page.rows().map((tr) => tr.id);
const named = (subnets) => subnets.map((s) => `sn${s.netuid}`);
const picked = (page) => page.rows().filter((tr) => tr.className.split(" ").includes("picked")).map((tr) => tr.id);
const links = (element) => element.querySelectorAll("a");
// Two elements are compared with ===. assert.equal would print both trees when they are not one.

test("the page draws the table its address names, the date line, the line under the table and the links to its two files", async () => {
    const files = server();
    const page = await open("/", files.answer);
    assert.deepEqual(files.requests, ["dtaostats.json", "dtaostats.csv"]);
    assert.deepEqual(ids(page), named(order(FIRST, DEFAULT_SORT)));
    assert.ok(links(page.head).length > 0);
    assert.equal(page.byId("date").textContent, utcDate(FIRST.time));
    assert.equal(page.byId("date").title, `block ${FIRST.block}, ${FIRST.subnets.length} subnets, read from dtaostats.json of the data folder`);
    assert.equal(page.byId("status").textContent, "");
    assert.equal(page.byId("summary").textContent, summary(FIRST));
    assert.deepEqual(links(page.byId("disclaimer")).map((a) => a.textContent), [`${ORIGIN}/dtaostats.csv`, `${ORIGIN}/dtaostats.json`]);
    assert.deepEqual(picked(page), []);
    // one line in the console for the data set
    assert.equal(page.said.length, 1);
    assert.match(page.said[0], /^dtaostats: block \d+, \d+ subnets, read from dtaostats\.json of the data folder, in \d+ ms$/);

    const other = await open("/priceu.html#sn72", server().answer);
    assert.deepEqual(ids(other), named(order(FIRST, sortOf("/priceu.html"))));
    assert.notDeepEqual(ids(other), ids(page));
    assert.deepEqual(picked(other), ["sn72"]);
    assert.deepEqual(other.rows().filter((tr) => tr.scrolled).map((tr) => tr.id), ["sn72"]); // the picked row is brought into view

    // a file that does not say when it was written: no date and a word about it, not a wrong date
    const timeless = server();
    timeless.text = JSON.stringify({ ...JSON.parse(JSON_TEXT), time: undefined });
    const undated = await open("/", timeless.answer);
    assert.equal(undated.rows().length, FIRST.subnets.length);
    assert.equal(undated.byId("date").textContent, "");
    assert.equal(undated.byId("status").textContent, "  the data does not say when it was written");
});

test("the page opens as the site's lines of text; the link under the rows, or `table` in the address, shows the table, and every link keeps the view", async () => {
    const page = await open("/priced.html#sn72", server().answer);
    const [lines, table, straight] = [page.byId("lines"), page.byId("subnets"), page.byId("straight")];
    const tags = (of = page) => [...new Set(of.rows().map((row) => row.tagName))];
    assert.ok(!lines.hidden && table.hidden);
    assert.deepEqual(tags(), ["DIV"]);
    assert.equal(page.rows().length, FIRST.subnets.length);
    assert.equal(straight.textContent, `[ ] ${TABLE_TEXT}`);
    assert.equal(straight.href, "/priced.html?table#sn72");
    assert.ok(links(page.head).every((a) => !a.href.includes("?")));

    // the link: the same rows in the same order as a table, the lines gone, and the address says so
    const before = ids(page);
    assert.ok(straight.fire("click", { button: 0 }).defaultPrevented);
    assert.deepEqual(page.pushed, ["/priced.html?table#sn72"]);
    assert.ok(lines.hidden && !table.hidden);
    assert.deepEqual(tags(), ["TR"]);
    assert.deepEqual(ids(page), before);
    assert.deepEqual(picked(page), ["sn72"]);
    assert.equal(lines.querySelectorAll("a").length, 0); // one view is drawn, the other is empty
    assert.equal(straight.textContent, `[x] ${TABLE_TEXT}`);
    assert.equal(straight.href, "/priced.html#sn72");
    assert.ok(links(page.head).every((a) => a.href.endsWith(".html?table")));

    // sorting in the table stays in the table, with the keyboard on the column's link
    const link = links(page.head).find((a) => a.href === "tao_ind.html?table");
    const at = links(page.head).indexOf(link);
    assert.ok(link.fire("click", { button: 0 }).defaultPrevented);
    assert.equal(page.pushed.at(-1), "/tao_ind.html?table#sn72");
    assert.deepEqual(tags(), ["TR"]);
    assert.deepEqual(ids(page), named(order(FIRST, sortOf("/tao_ind.html"))));
    assert.ok(page.document.activeElement === links(page.head)[at], "the keyboard is on the new link of the column");

    // any other click on the link is left to the browser; Back shows the lines again
    assert.ok(!straight.fire("click", { button: 0, ctrlKey: true }).defaultPrevented);
    page.go("/priced.html#sn72", "popstate");
    assert.ok(!lines.hidden && table.hidden);
    assert.deepEqual(tags(), ["DIV"]);
    assert.deepEqual(ids(page), before);
    assert.equal(table.querySelectorAll("a").length, 0);

    // a page that is opened with the word in its address is the table from the start
    const opened = await open("/?table", server().answer);
    assert.ok(opened.byId("lines").hidden && !opened.byId("subnets").hidden);
    assert.deepEqual(tags(opened), ["TR"]);
});

test("on every sort page the lines are a table to a screen reader: the roles of its parts, and a caption that names the order", async () => {
    const html = read("../site/index.html");
    for (const part of ['<div id="lines" role="table">', '<div id="linehead" role="row">', '<div id="linebody" role="rowgroup">']) {
        assert.ok(html.includes(part), part);
    }
    const names = [...SORTS.keys()].flatMap((id) => [`${id}d.html`, `${id}u.html`]);
    const captions = new Set();
    for (const name of ["", ...names]) {
        const page = await open(`/${name}`, server().answer);
        const sort = sortOf(`/${name}`);
        const count = order(FIRST, sort).length;
        const caption = page.byId("lines").attributes["aria-label"];
        assert.equal(caption, captionOf(sort, count), name);
        if (name) captions.add(caption);
        assert.ok(page.head === page.byId("linehead"), name);
        assert.ok(page.head.children.every((group) => group.attributes.role === "columnheader"), name);
        assert.equal(page.head.children.reduce((sum, group) => sum + Number(group.attributes["aria-colspan"]), 0), CELLS.length, name);
        assert.equal(page.head.children.filter((group) => group.attributes["aria-sort"]).length, 1, name);
        assert.equal(page.rows().length, count, name);
        for (const row of page.rows()) {
            assert.equal(row.attributes.role, "row", name);
            assert.ok(row.children.length === CELLS.length && row.children.every((cell) => cell.attributes.role === "cell"), name);
        }
    }
    assert.equal(captions.size, 2 * SORTS.size); // every sort page says its own order
    assert.equal(captionOf(sortOf("/priceu.html"), 3), "3 subnets by tr.price, highest first");

    // the caption counts the rows that are shown, and the table carries it as well
    const page = await open("/priceu.html", server().answer);
    page.byId("filter").value = "72 64 3";
    page.byId("filter").fire("input");
    assert.equal(page.byId("lines").attributes["aria-label"], captionOf(sortOf("/priceu.html"), 3));
    page.byId("straight").fire("click", { button: 0 });
    assert.equal(page.byId("subnets").attributes["aria-label"], captionOf(sortOf("/priceu.html"), 3));
});

test("a row is highlighted as on the whole page, with and without a filter", async () => {
    const page = await open("/priced.html", server().answer);
    const sort = sortOf("/priced.html");
    const rows = order(FIRST, sort);
    const marks = highlighted(rows, sort, FIRST);
    const lit = () => page.rows().filter((tr) => tr.className.split(" ").includes("highlight")).map((tr) => tr.id);
    assert.ok(marks.size > 0 && marks.size < rows.length);
    assert.deepEqual(lit(), named(rows.filter((s) => marks.has(s))));
    // alone in the table a row keeps the look it has on the whole page: being first there does not mark it
    const alone = (s) => {
        page.byId("filter").value = String(s.netuid);
        page.byId("filter").fire("input");
        assert.deepEqual(ids(page), named([s]));
        return lit();
    };
    assert.deepEqual(alone(rows.find((s) => !marks.has(s))), []);
    const marked = rows.findLast((s) => marks.has(s));
    assert.deepEqual(alone(marked), named([marked]));
});

test("the page asks for the files of a data folder once a block, not while its tab is hidden, and at once when the tab is shown again after a while", async () => {
    const files = server();
    const page = await open("/", files.answer);
    assert.deepEqual(page.timers.map((timer) => timer.ms), [BLOCK]);
    const [first] = page.rows();
    const written = page.byId("status").children;

    await block(page);
    assert.deepEqual(files.requests.slice(2), ["dtaostats.json", "dtaostats.csv"]);
    assert.ok(page.rows()[0] === first, "a file that did not change is not drawn again");
    assert.equal(page.said.length, 1, "and not logged again");
    assert.ok(page.byId("status").children === written, "a status line that did not change is not written again");
    // the next block brings the next round, and a new file is drawn
    files.text = later(1);
    await block(page);
    assert.equal(files.requests.length, 6);
    assert.equal(page.byId("date").textContent, utcDate(data(later(1)).time));

    // hidden: the timer goes on, the page does not ask
    page.document.hidden = true;
    page.clock.ms += 5 * BLOCK;
    const asked = files.requests.length;
    page.timers[0].run();
    assert.equal(files.requests.length, asked);
    // shown again: it asks at once, both files
    page.document.hidden = false;
    page.document.fire("visibilitychange");
    assert.equal(files.requests.length, asked + 2);
    await page.settled();
    // shown again a moment after it asked: not once more
    page.clock.ms += BLOCK / 3;
    page.document.fire("visibilitychange");
    assert.equal(files.requests.length, asked + 2);
});

test("the page asks for the files of a live source or of the sample once a minute, though its timer fires once a block", async () => {
    assert.ok(PERIOD > BLOCK && PERIOD % BLOCK === 0);
    for (const source of ["live", "sample"]) {
        const files = server();
        files.source = source;
        const page = await open("/", files.answer);
        const asked = files.requests.length;
        // the blocks of a minute pass, all but the last: the timer fires each time and the page does not ask
        for (let blocks = 1; blocks < PERIOD / BLOCK; blocks++) {
            await block(page);
            assert.equal(files.requests.length, asked, `${source}: after ${blocks} blocks`);
        }
        // the minute is over: one round, and the next one is a minute away again
        await block(page);
        assert.deepEqual(files.requests.slice(asked), ["dtaostats.json", "dtaostats.csv"], source);
        await block(page);
        assert.equal(files.requests.length, asked + 2, `${source}: a block after a round`);

        // a tab that is shown again asks at once only when a round is due
        page.document.hidden = true;
        page.clock.ms += PERIOD / 2;
        page.document.hidden = false;
        page.document.fire("visibilitychange");
        assert.equal(files.requests.length, asked + 2, `${source}: shown again within the minute`);
        page.clock.ms += PERIOD / 2;
        page.document.fire("visibilitychange");
        assert.equal(files.requests.length, asked + 4, `${source}: shown again after the minute`);
        await page.settled();
    }
});

test("the page asks one round at a time, and its time limit for an answer fits the server's and the minute", async () => {
    const files = server();
    const page = await open("/", files.answer);
    let release;
    files.held = new Promise((resolve) => {
        release = resolve;
    });
    files.text = later(10);
    page.clock.ms += PERIOD;
    page.timers[0].run();
    const asked = files.requests.length;
    assert.deepEqual(files.requests.slice(-2), ["dtaostats.json", "dtaostats.csv"]);
    // the answer is still out a minute later: neither the timer nor a tab that is shown again asks once more
    page.clock.ms += PERIOD;
    page.timers[0].run();
    page.document.fire("visibilitychange");
    assert.equal(files.requests.length, asked);
    release();
    await page.settled();
    assert.equal(page.byId("date").textContent, utcDate(data(later(10)).time));
    // with the answer in, the next minute asks again
    files.held = undefined;
    await minute(page);
    assert.deepEqual(files.requests.slice(asked), ["dtaostats.json", "dtaostats.csv"]);

    // The page gives up on an answer later than its server gives up on a live source (it then has the last copy
    // or the sample to send), and before the next round is due.
    const waits = [...read("../nginx/site.conf.template").matchAll(/^\s*(\w+_timeout) (\d+)s;/gm)];
    const names = waits.map((match) => match[1]);
    for (const name of ["resolver_timeout", "proxy_connect_timeout", "proxy_read_timeout"]) assert.ok(names.includes(name), name);
    assert.ok(TIMEOUT_MS / 1000 > waits.reduce((sum, match) => sum + Number(match[2]), 0));
    assert.ok(TIMEOUT_MS < PERIOD);
});

test("new data is drawn without moving the keyboard off its link, and it waits while text on the page is selected", async () => {
    const files = server();
    const page = await open("/", files.answer);
    const link = links(page.byId("sn72"))[0];
    link.focus();

    files.text = later(10);
    await minute(page);
    assert.equal(page.byId("date").textContent, utcDate(data(later(10)).time));
    assert.equal(page.byId("summary").textContent, summary(data(later(10))));
    assert.equal(page.said.length, 2);
    assert.ok(links(page.byId("sn72"))[0] !== link, "the row is a new one");
    assert.ok(page.document.activeElement === links(page.byId("sn72"))[0], "its link has the keyboard");

    // text is selected: the table stays as it is, and the date line says that newer data waits ...
    const WAITS = "newer data waits until no text is selected";
    const status = () => page.byId("status").textContent;
    page.selection.isCollapsed = false;
    files.text = later(20);
    const [row] = page.rows();
    await minute(page);
    assert.ok(page.rows()[0] === row, "the table is the one that was there");
    assert.equal(page.byId("date").textContent, utcDate(data(later(10)).time));
    assert.equal(status(), `  ${WAITS}`);
    page.document.fire("selectionchange"); // the selection changes and is still one
    assert.ok(page.rows()[0] === row, "the table is the one that was there");
    // the warnings are about the table: its data grows old, the data that waits is not old yet
    files.now += (STALE_SECONDS + 3 * 60) * 1000;
    await minute(page);
    assert.equal(status(), `  ${WAITS}; data is ${STALE_SECONDS / 60 + 1} minutes old`);
    // a refresh that fails meanwhile does not call the table the last data read
    files.down = "Failed to fetch";
    await minute(page);
    assert.equal(status(), `  refresh failed (Failed to fetch); ${WAITS}; data is ${STALE_SECONDS / 60 + 2} minutes old`);
    files.down = "";
    await minute(page);
    assert.equal(status(), `  ${WAITS}; data is ${STALE_SECONDS / 60 + 1} minutes old`);
    assert.ok(page.rows()[0] === row, "the table is the one that was there");
    // ... until nothing is selected any more
    page.selection.isCollapsed = true;
    page.document.fire("selectionchange");
    assert.ok(page.rows()[0] !== row, "the table is drawn anew");
    assert.equal(page.byId("date").textContent, utcDate(data(later(20)).time));
    assert.equal(status(), "");
    // a caret that moves while nothing waits draws nothing
    const [drawn] = page.rows();
    page.document.fire("selectionchange");
    assert.ok(page.rows()[0] === drawn, "nothing is drawn");

    // a page that opens while text is selected draws its first table all the same: there is nothing to lose yet
    const early = await open("/", server().answer, true);
    assert.equal(early.rows().length, FIRST.subnets.length);
    assert.equal(early.byId("status").textContent, "");
});

test("a plain click on a column name sorts in place and puts that page's name in the address; any other click is left to the browser", async () => {
    const page = await open("/#sn72", server().answer);
    const link = (href) => links(page.head).find((a) => a.href === href);
    const at = links(page.head).indexOf(link("priced.html"));
    assert.notDeepEqual(order(FIRST, sortOf("/priced.html")), order(FIRST, DEFAULT_SORT));
    assert.equal(page.document.title, titleOf(DEFAULT_SORT));

    assert.ok(link("priced.html").fire("click", { button: 0 }).defaultPrevented);
    assert.deepEqual(page.pushed, ["/priced.html#sn72"]); // the picked row stays in the address
    assert.deepEqual(ids(page), named(order(FIRST, sortOf("/priced.html"))));
    assert.deepEqual(picked(page), ["sn72"]);
    assert.equal(page.document.title, titleOf(sortOf("/priced.html"))); // the tab and the history name the sort
    // the keyboard stays on that column's link, which is a new element and now leads to the other direction
    assert.ok(page.document.activeElement === links(page.head)[at], "the keyboard is on the new link of the column");
    assert.equal(page.document.activeElement.href, "priceu.html");

    for (const how of [{ button: 1 }, { button: 0, ctrlKey: true }, { button: 0, metaKey: true }, { button: 0, shiftKey: true }, { button: 0, altKey: true }]) {
        assert.ok(!link("tao_ind.html").fire("click", how).defaultPrevented, JSON.stringify(how));
    }
    assert.ok(!page.head.children[0].fire("click", { button: 0 }).defaultPrevented); // a click beside the links
    assert.deepEqual(page.pushed, ["/priced.html#sn72"]);
    assert.deepEqual(ids(page), named(order(FIRST, sortOf("/priced.html"))));

    page.go("/#sn72", "popstate"); // Back
    assert.deepEqual(ids(page), named(order(FIRST, DEFAULT_SORT)));
    assert.equal(page.document.title, titleOf(DEFAULT_SORT));
    page.go("/#sn1", "hashchange"); // a click on a subnet number
    assert.deepEqual(picked(page), ["sn1"]);
});

test("until the data holds a 4-week estimate, the page without a sort name is sorted by a column that has values, and its address stays", async () => {
    /** The JSON as a backend writes it before its first simulation is through: no estimate on any subnet. */
    const before = (text) => {
        const doc = JSON.parse(text);
        for (const key of Object.keys(doc)) if (/^sn\d+$/.test(key)) doc[key].yield_4wpct = null;
        return JSON.stringify(doc);
    };
    /** The sorted column as the header says it: the text of its link and the direction. */
    const sortedBy = (page) =>
        page.head.children.filter((th) => th.attributes["aria-sort"]).map((th) => `${links(th).map((a) => a.textContent).join(" ")} ${th.attributes["aria-sort"]}`);
    const files = server();
    files.text = before(JSON_TEXT);
    const bare = data(files.text);
    const shown = shownSort(DEFAULT_SORT, bare);
    assert.ok(shown !== DEFAULT_SORT);

    const page = await open("/#sn72", files.answer);
    assert.deepEqual(ids(page), named(order(bare, shown)));
    assert.notDeepEqual(ids(page), named(order(bare, DEFAULT_SORT)));
    assert.deepEqual(sortedBy(page), [`${SORTS.get(shown.id).text} descending`]);
    assert.equal(page.document.title, titleOf(shown));
    assert.deepEqual(picked(page), ["sn72"]);

    // the simulation is through: the next file has the estimate, and the same address shows today's order
    files.text = later(1);
    await block(page);
    assert.deepEqual(ids(page), named(order(data(later(1)), DEFAULT_SORT)));
    assert.deepEqual(sortedBy(page), [`${SORTS.get(DEFAULT_SORT.id).text} descending`]);
    assert.equal(page.document.title, titleOf(DEFAULT_SORT));
    assert.deepEqual(page.pushed, []);
    assert.deepEqual(picked(page), ["sn72"]);

    // a page that is named in the address is that page, also while its column is empty
    const empty = server();
    empty.text = before(JSON_TEXT);
    const byName = await open("/est_yieldu.html", empty.answer);
    assert.deepEqual(ids(byName), named(order(bare, sortOf("/est_yieldu.html"))));
    assert.deepEqual(sortedBy(byName), [`${SORTS.get(DEFAULT_SORT.id).text} descending`]);
});

test("the link under the table adds a backend's simulated yields, is off at first, and keeps the choice in the address", async () => {
    const widths = (page) => [page.head.children.length, ...new Set(page.rows().map((tr) => tr.children.length))];
    const TODAY = [COLUMNS.length, CELLS.length];
    const WITH_MORE = [COLUMNS.length + MORE.length, CELLS.length + MORE_CELLS.length];
    const CLICK = { button: 0 };

    // before any data there is no link
    const none = server();
    none.down = "Failed to fetch";
    assert.ok((await open("/?sim", none.answer)).byId("more").hidden);
    // today's files hold no such numbers: no link, whatever the address says
    for (const address of ["/", "/?sim"]) {
        const today = await open(address, server().answer);
        assert.ok(today.byId("more").hidden, address);
        assert.deepEqual(widths(today), TODAY, address);
    }

    const files = server();
    files.text = withYields(JSON_TEXT);
    const page = await open("/priced.html#sn72", files.answer);
    const more = page.byId("more");
    assert.deepEqual([more.hidden, more.textContent, more.href], [false, `[ ] ${MORE_TEXT}`, "/priced.html?sim#sn72"]);
    assert.deepEqual(widths(page), TODAY); // off at first
    assert.ok(links(page.head).every((a) => !a.href.includes("?")));

    assert.ok(more.fire("click", CLICK).defaultPrevented);
    assert.deepEqual(page.pushed, ["/priced.html?sim#sn72"]);
    assert.deepEqual([more.hidden, more.textContent, more.href], [false, `[x] ${MORE_TEXT}`, "/priced.html#sn72"]);
    assert.deepEqual(widths(page), WITH_MORE);
    assert.deepEqual(ids(page), named(order(data(files.text), sortOf("/priced.html")))); // the same rows in the same order
    assert.deepEqual(picked(page), ["sn72"]);

    // a sort keeps the choice: every header link carries it for a new tab, and a plain click keeps the address's
    assert.ok(links(page.head).every((a) => a.href.endsWith(".html?sim")));
    assert.ok(links(page.head).find((a) => a.href === "tao_ind.html?sim").fire("click", CLICK).defaultPrevented);
    assert.equal(page.pushed.at(-1), "/tao_ind.html?sim#sn72");
    assert.deepEqual(widths(page), WITH_MORE);
    assert.equal(more.href, "/tao_ind.html#sn72");

    // any other click on the link is left to the browser
    for (const how of [{ button: 1 }, { button: 0, ctrlKey: true }, { button: 0, metaKey: true }, { button: 0, shiftKey: true }, { button: 0, altKey: true }]) {
        assert.ok(!more.fire("click", how).defaultPrevented, JSON.stringify(how));
    }
    assert.deepEqual(widths(page), WITH_MORE);

    // a second click takes the columns away, and Back shows them again
    more.fire("click", CLICK);
    assert.equal(page.pushed.at(-1), "/tao_ind.html#sn72");
    assert.deepEqual(widths(page), TODAY);
    page.go("/tao_ind.html?sim#sn72", "popstate");
    assert.deepEqual(widths(page), WITH_MORE);

    // data that comes without the numbers takes the link and the columns away, and data with them brings both back
    files.text = later(10);
    await minute(page);
    assert.ok(more.hidden);
    assert.deepEqual(widths(page), TODAY);
    files.text = withYields(later(20));
    await minute(page);
    assert.deepEqual([more.hidden, more.textContent], [false, `[x] ${MORE_TEXT}`]);
    assert.deepEqual(widths(page), WITH_MORE);

    // a page opened at an address with the choice shows the columns at once
    const direct = await open("/?sim", files.answer);
    assert.deepEqual(widths(direct), WITH_MORE);
});

test("a key typed anywhere goes to the last prompt, the table follows what the prompt holds, and Esc shows every row again", async () => {
    const files = server();
    const page = await open("/", files.answer);
    const filter = page.byId("filter");
    const key = (name, more = {}) => page.document.activeElement.fire("keydown", { key: name, ...more });

    // a shortcut, the space bar (it scrolls the page) and keys that write nothing stay where they are
    for (const [name, more] of [["c", { ctrlKey: true }], ["v", { metaKey: true }], ["d", { altKey: true }], [" "], ["Tab"], ["ArrowDown"]]) {
        key(name, more);
        assert.ok(page.document.activeElement === page.body, name);
    }
    key("7");
    assert.ok(page.document.activeElement === filter, "the prompt has the keyboard"); // the browser then writes the key into it
    const type = (text) => {
        filter.value = text;
        filter.fire("input");
    };
    // the data has no names, so a letter can fit nothing and is left out: the table stays
    const nomatch = page.byId("nomatch");
    type("s");
    assert.deepEqual(ids(page), named(order(FIRST, DEFAULT_SORT)));
    assert.deepEqual([nomatch.hidden, nomatch.textContent], [true, ""]);
    // a number that no subnet has leaves no row, and one line in the table's place says so
    type(" 99999 ");
    assert.deepEqual(ids(page), []);
    assert.deepEqual([nomatch.hidden, nomatch.textContent], [false, 'no subnet fits "99999": Esc shows all rows']);
    type("72 64");
    assert.deepEqual([nomatch.hidden, nomatch.textContent], [true, ""]);
    assert.deepEqual(ids(page), named(order(FIRST, DEFAULT_SORT).filter((s) => [64, 72].includes(s.netuid))));
    assert.equal(ids(page).length, 2);

    // new data keeps the filter
    files.text = later(10);
    await minute(page);
    assert.equal(page.byId("date").textContent, utcDate(data(later(10)).time));
    assert.equal(ids(page).length, 2);

    key("Escape");
    assert.equal(filter.value, "");
    assert.deepEqual(ids(page), named(order(FIRST, DEFAULT_SORT)));

    // a page with no rows of its own does not blame the filter: an m.price page while every subnet is immune
    const young = server();
    const doc = JSON.parse(JSON_TEXT);
    const born = ([key, value]) => [key, key.startsWith("sn") ? { ...value, registered_at: doc.block } : value];
    young.text = JSON.stringify(Object.fromEntries(Object.entries(doc).map(born)));
    const queue = await open("/mpriced.html", young.answer);
    assert.equal(queue.rows().length, 0);
    assert.ok(queue.byId("nomatch").hidden);
});

test("the last prompt takes a word and Enter as a command: table and text for the view, sim for data that holds the yields, help for the list", async () => {
    const files = server();
    const page = await open("/priced.html#sn72", files.answer);
    const [filter, tip, lines, table] = [page.byId("filter"), page.byId("tip"), page.byId("lines"), page.byId("subnets")];
    /** Types `text` at the prompt and presses a key there. Gives the key's event. */
    const enter = (text, key = "Enter") => {
        filter.value = text;
        filter.fire("input");
        return filter.fire("keydown", { key });
    };
    const before = ids(page);

    // `table` shows the table and the address says so, as the link under the rows does
    assert.ok(enter("table").defaultPrevented);
    assert.deepEqual(page.pushed, ["/priced.html?table#sn72"]);
    assert.ok(lines.hidden && !table.hidden);
    assert.deepEqual([filter.value, ids(page), picked(page)], ["", before, ["sn72"]]);
    assert.equal(page.byId("straight").textContent, `[x] ${TABLE_TEXT}`);
    // the word a second time changes nothing and adds no step to Back
    assert.ok(enter(" Table ").defaultPrevented);
    assert.equal(page.pushed.length, 1);
    assert.ok(lines.hidden && !table.hidden);
    // `text` shows the lines again
    assert.ok(enter("TEXT").defaultPrevented);
    assert.deepEqual(page.pushed, ["/priced.html?table#sn72", "/priced.html#sn72"]);
    assert.ok(!lines.hidden && table.hidden);
    assert.deepEqual(ids(page), before);

    // a word is a command only when Enter follows it, and only on its own: all else is a filter, as before
    for (const [text, key] of [["table", "Tab"], ["tables", "Enter"], ["72", "Enter"], ["", "Enter"], ["help me", "Enter"]]) {
        assert.ok(!enter(text, key).defaultPrevented, text + key);
        assert.equal(filter.value, text, text + key);
    }
    assert.equal(page.pushed.length, 2);
    assert.ok(tip.hidden && !lines.hidden);

    // `sim` is no command for data without those columns
    assert.ok(!enter("sim").defaultPrevented);
    assert.equal(page.pushed.length, 2);
    // `help` lists what the prompt takes in the line at the bottom of the window, and Esc takes the line away
    assert.ok(enter("help").defaultPrevented);
    assert.deepEqual([tip.hidden, tip.textContent, filter.value], [false, helpOf(false), ""]);
    assert.equal(page.pushed.length, 2);
    for (const word of ["names", "Esc", "table + Enter", "text + Enter", "help + Enter"]) assert.ok(helpOf(false).includes(word), word);
    // the field's tooltip, the line a touch or the Tab key shows, points to `help`
    const title = /<input id="filter" [^>]*\btitle="([^"]*)"/.exec(read("../site/index.html"))[1];
    assert.match(title, /; help and Enter lists the words this prompt takes$/);
    assert.ok(!helpOf(false).includes("sim") && helpOf(true).includes("sim + Enter"));
    assert.equal(helpOf(true).split(" | ").length, helpOf(false).split(" | ").length + 1);
    filter.fire("keydown", { key: "Escape" });
    assert.ok(tip.hidden);
    // a command other than `help` leaves no line there
    enter("help");
    enter("table");
    assert.deepEqual([tip.hidden, tip.textContent], [true, ""]);
    enter("text");

    // with a backend's yields in the data, `sim` shows the added columns and hides them again, in either view
    files.text = withYields(later(10));
    await minute(page);
    const cells = () => page.rows()[0].children.length;
    enter("help");
    assert.equal(tip.textContent, helpOf(true));
    assert.ok(enter("sim").defaultPrevented);
    assert.equal(page.pushed.at(-1), "/priced.html?sim#sn72");
    assert.equal(cells(), CELLS.length + MORE_CELLS.length);
    enter("table");
    assert.equal(page.pushed.at(-1), "/priced.html?sim&table#sn72");
    assert.ok(lines.hidden && !table.hidden);
    assert.equal(cells(), CELLS.length + MORE_CELLS.length);
    enter("sim");
    assert.equal(page.pushed.at(-1), "/priced.html?table#sn72");
    assert.ok(lines.hidden && !table.hidden);
    assert.equal(cells(), CELLS.length);

    // before any data the prompt takes no command
    const none = server();
    none.down = "Failed to fetch";
    const empty = await open("/", none.answer);
    empty.byId("filter").value = "help";
    assert.ok(!empty.byId("filter").fire("keydown", { key: "Enter" }).defaultPrevented);
    assert.ok(empty.byId("tip").hidden);
});

test("the first link of the page puts the keyboard at the last prompt and leaves the address as it is", async () => {
    const page = await open("/priced.html?table#sn72", server().answer);
    const skip = page.byId("skip");
    assert.ok(page.body.children[0] === skip, "it is the first thing of the page");
    assert.ok(skip.fire("click", { button: 0 }).defaultPrevented);
    assert.ok(page.document.activeElement === page.byId("filter"));
    assert.deepEqual(page.pushed, []);
    assert.deepEqual(picked(page), ["sn72"]);
    // any other click on it is left to the browser
    page.body.focus();
    assert.ok(!skip.fire("click", { button: 0, ctrlKey: true }).defaultPrevented);
    assert.ok(page.document.activeElement === page.body);
});

test("a touch, or the keyboard reaching a link or the last prompt, shows the explanation in a line of its own; Esc or a touch elsewhere takes it away", async () => {
    const page = await open("/", server().answer);
    const tip = page.byId("tip");
    const shown = () => (tip.hidden ? undefined : tip.textContent);
    const link = links(page.head).find((a) => a.title);
    const cell = page.rows().flatMap((tr) => tr.children).find((td) => td.title);
    assert.ok(link && cell && link.title !== cell.title);
    assert.equal(shown(), undefined);

    link.fire("pointerdown", { pointerType: "mouse" }); // a mouse has the tooltip itself
    assert.equal(shown(), undefined);
    link.fire("pointerdown", { pointerType: "touch" });
    assert.equal(shown(), link.title);
    cell.fire("pointerdown", { pointerType: "pen" });
    assert.equal(shown(), cell.title);
    page.byId("summary").fire("pointerdown", { pointerType: "touch" }); // a touch on something without an explanation
    assert.equal(shown(), undefined);

    link.fire("focusin"); // a click with the mouse moves the focus too
    assert.equal(shown(), undefined);
    link.focusVisible = true; // the Tab key
    link.fire("focusin");
    assert.equal(shown(), link.title);
    link.fire("keydown", { key: "Escape" });
    assert.equal(shown(), undefined);

    // the last prompt has no caret while it is empty: the line says what it takes when the keyboard or a finger gets there
    const filter = page.byId("filter");
    assert.ok(filter.title.length > 0 && filter.title !== link.title);
    filter.focusVisible = true;
    filter.fire("focusin");
    assert.equal(shown(), filter.title);
    page.byId("summary").fire("pointerdown", { pointerType: "touch" });
    assert.equal(shown(), undefined);
    filter.fire("pointerdown", { pointerType: "touch" });
    assert.equal(shown(), filter.title);
});

test("a refresh that fails keeps the table and says so after the date, next to the age of what the page shows", async () => {
    const FAILED = "refresh failed (Failed to fetch), this is the last data read";
    const files = server();
    const page = await open("/", files.answer);
    const [row] = page.rows();
    const status = (of = page) => of.byId("status").textContent;

    // what the server says about the file it has is taken up although the file, and so the table, stays
    files.cache = "STALE";
    await minute(page);
    assert.ok(page.rows()[0] === row, "the table is the one that was there");
    assert.equal(status(), "  the live source cannot be reached, this is its last copy");
    files.cache = "";
    await minute(page);
    assert.equal(status(), "");

    files.down = "Failed to fetch";
    await minute(page);
    assert.ok(page.rows()[0] === row, "the table is the one that was there");
    assert.equal(status(), `  ${FAILED}`);
    // The age is the server's clock at its last answer plus the time that passed on the page since: here the
    // limit and two minutes.
    page.clock.ms += STALE_SECONDS * 1000;
    await minute(page);
    assert.equal(status(), `  ${FAILED}; data is ${STALE_SECONDS / 60 + 2} minutes old`);

    // the server is back with the same file: the failure is gone, the age is the server's
    files.down = "";
    files.now += (STALE_SECONDS + 2 * 60) * 1000;
    await minute(page);
    assert.ok(page.rows()[0] === row, "the table is the one that was there");
    assert.equal(status(), `  data is ${STALE_SECONDS / 60 + 2} minutes old`);
    files.text = later((STALE_SECONDS + 2 * 60) / 12); // a new file, as many seconds younger as the server's clock went on
    await minute(page);
    assert.equal(status(), "");
    assert.equal(page.byId("date").textContent, utcDate(data(files.text).time));

    // a page that got nothing yet says so, and draws the table as soon as there is one
    const none = server();
    none.down = "Failed to fetch";
    const empty = await open("/", none.answer);
    assert.equal(empty.rows().length, 0);
    assert.equal(status(empty), "  no data: Failed to fetch");
    none.down = "";
    await minute(empty);
    assert.deepEqual(ids(empty), named(order(FIRST, DEFAULT_SORT)));
    assert.equal(status(empty), "");
});
