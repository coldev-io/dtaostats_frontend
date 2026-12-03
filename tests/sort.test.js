// Sort parity: every sort page dtaostats.io served for the sample's run must list the same subnets in the same
// order here, with the same rows highlighted. fixtures/page.json holds the order of each of those pages. The two
// m.price pages are the exception: the page orders them by more decimals than it shows, so only their set of
// subnets and the order of the shown values can be compared, on moving prices taken from the page.

import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SORT, SORTS } from "../site/js/columns.js";
import { join } from "../site/js/load.js";
import { highlighted, order, pageOf, sortOf, titleOf } from "../site/js/table.js";
import { FROM_JSON, M_PRICE_PAGES, PAGE, PAIR, read, withPageOnlyValues } from "./sample.js";

const DATA = withPageOnlyValues(PAIR);
const netuids = (rows) => [...rows].map((s) => s.netuid);

test("the fixture holds sort pages of both directions and of the three columns that sort the other way", () => {
    const names = Object.keys(PAGE.pages);
    assert.ok(names.every((name) => sortOf(`/${name}`) !== DEFAULT_SORT), "every captured name is a known page");
    for (const id of ["sn", "price", "tao_in", "ratio", "liq_ratio", "miner_burn"]) assert.ok(names.includes(`${id}d.html`), id);
    assert.ok(names.filter((name) => name.endsWith("u.html")).length > 10);
});

test("every captured sort page lists the subnets in the same order here", () => {
    const wrong = [];
    let compared = 0;
    for (const [name, page] of Object.entries(PAGE.pages)) {
        if (M_PRICE_PAGES.includes(name)) continue;
        compared++;
        const ours = netuids(order(DATA, sortOf(`/${name}`)));
        const at = ours.findIndex((netuid, i) => netuid !== page.order[i]);
        if (at !== -1 || ours.length !== page.order.length) wrong.push({ name, at, ours: ours.slice(at, at + 4), page: page.order.slice(at, at + 4) });
    }
    assert.deepEqual(wrong, []);
    assert.equal(compared, Object.keys(PAGE.pages).length - M_PRICE_PAGES.length);

    // Two rules of the order that the sample's pages cannot tell apart from their neighbours.
    // Rows without a value go last on both pages of a column, among themselves in the column's own order for
    // equal values: on the burn pages that is the subnet number.
    const burns = { subnets: [{ netuid: 3 }, { netuid: 1, burnpct: 0.1 }, { netuid: 2 }, { netuid: 4, burnpct: 0.2 }] };
    const [down, up] = ["d", "u"].map((page) => netuids(order(burns, sortOf(`/miner_burn${page}.html`))));
    assert.deepEqual([down.slice(2), up.slice(2)], [[2, 3], [2, 3]]);
    assert.deepEqual(down.slice(0, 2), up.slice(0, 2).reverse());
    // The yield pages order by the year's value, whatever the week's value is.
    const yields = (weeks) => ({ subnets: weeks.map((week, i) => ({ netuid: i, yield_per_week: week, yield_per_year: 10 * (i + 1) })) });
    const pages = ["d", "u"].map((page) => {
        const sort = sortOf(`/apy${page}.html`);
        const byYear = netuids(order(yields([1, 2, 3]), sort));
        assert.deepEqual(netuids(order(yields([3, 1, 2]), sort)), byYear, page);
        return byYear;
    });
    assert.deepEqual(pages[0], [...pages[1]].reverse());
});

test("the m.price pages list only the subnets without immunity left, ordered by their moving price", () => {
    const shown = new Map(PAGE.rows.map((row) => [row.netuid, row.m_price]));
    for (const name of M_PRICE_PAGES) {
        const ours = netuids(order(DATA, sortOf(`/${name}`)));
        const page = PAGE.pages[name].order;
        assert.ok(page.length < PAGE.rows.length, name);
        assert.deepEqual([...ours].sort((a, b) => a - b), [...page].sort((a, b) => a - b), name);
        // The page shows three decimals and orders by more of them, so rows with the same shown value may differ in place.
        assert.deepEqual(ours.map((netuid) => shown.get(netuid)), page.map((netuid) => shown.get(netuid)), name);
    }
});

test("the price pages highlight the same rows, and no other page highlights any", () => {
    let marked = 0;
    for (const [name, page] of Object.entries(PAGE.pages)) {
        const sort = sortOf(`/${name}`);
        const rows = order(DATA, sort);
        assert.deepEqual(netuids(rows.filter((s) => highlighted(rows, sort, DATA).has(s))), page.highlight, name);
        marked += page.highlight.length;
    }
    assert.ok(marked > 0);
    // No two rows of the sample have the same value there. The rule for them: a row is marked when its value is
    // above every one before it, so the second of two equal values is not.
    const sort = sortOf("/priced.html");
    const rows = [2, 2, 3, 3, 1].map((ratio, netuid) => ({ netuid, alpha_ratio: ratio }));
    assert.deepEqual(netuids(rows.filter((s) => highlighted(rows, sort, DATA).has(s))), [0, 2]);
});

test("each of the page names, and only those, stands for its sort", () => {
    for (const id of SORTS.keys()) {
        for (const page of ["d", "u"]) assert.deepEqual(sortOf(`/${id}${page}.html`), { id, page });
    }
    for (const path of ["/", "/index.html", "/priced", "/pricex.html", "/unknownd.html", "/d.html", "/priced.html.bak"]) {
        assert.equal(sortOf(path), DEFAULT_SORT, path);
    }
    assert.ok(SORTS.has(DEFAULT_SORT.id));
});

test("every sort page has a title of its own: the column's words and what comes first", () => {
    const sorts = [...SORTS.keys()].flatMap((id) => ["d", "u"].map((page) => ({ id, page })));
    assert.equal(new Set(sorts.map(titleOf)).size, sorts.length);
    assert.equal(titleOf(DEFAULT_SORT), "dtaostats: 4w est, highest first");
    assert.equal(titleOf({ id: "price", page: "d" }), "dtaostats: tr.price, lowest first");
    assert.equal(titleOf({ id: "apy", page: "u" }), "dtaostats: DPY WPY FPY APY, highest first");
    // the two columns that share a header text
    assert.equal(titleOf({ id: "bratio", page: "u" }), "dtaostats: α burn%, highest first");
    assert.equal(titleOf({ id: "miner_burn", page: "u" }), "dtaostats: miner burn%, highest first");
    // what a title says comes first is what its page lists first
    for (const sort of sorts) {
        const keys = order(DATA, sort).map((s) => SORTS.get(sort.id).key(s, DATA)).filter(Number.isFinite);
        assert.ok(keys.length > 1 && keys[0] !== keys.at(-1), sort.id);
        assert.equal(titleOf(sort).endsWith(keys[0] < keys.at(-1) ? ", lowest first" : ", highest first"), true, sort.id + sort.page);
    }
});

test("the server routes exactly the page names the header links to", () => {
    const names = /"\^\/\(([a-z_|]+)\)\[du\]\\\.html\$"/.exec(read("../nginx/site.conf.template"))[1].split("|");
    assert.deepEqual([...names].sort(), [...SORTS.keys()].sort());
});

test("a header link turns its own sorted column around and opens the first page of any other", () => {
    const price = SORTS.get("price");
    assert.equal(pageOf(price, { id: "price", page: "d" }), "priceu.html");
    assert.equal(pageOf(price, { id: "price", page: "u" }), "priced.html");
    assert.equal(pageOf(price, { id: "sn", page: "d" }), "priced.html");
    assert.equal(pageOf(price, DEFAULT_SORT), "priced.html");
});

test("rows without a value for the sorted column go last in both directions", () => {
    const [a, b, c] = PAIR.subnets;
    const data = { ...PAIR, subnets: [{ ...a, tao_in: undefined }, { ...b, tao_in: 1 }, { ...c, tao_in: 2 }] };
    assert.deepEqual(netuids(order(data, { id: "tao_in", page: "d" })), [c.netuid, b.netuid, a.netuid]);
    assert.deepEqual(netuids(order(data, { id: "tao_in", page: "u" })), [b.netuid, c.netuid, a.netuid]);
    // from the JSON alone no row has a yield, so the yield page keeps the file's order
    const alone = join(FROM_JSON, undefined);
    assert.deepEqual(netuids(order(alone, { id: "apy", page: "d" })), netuids(alone.subnets));
});
