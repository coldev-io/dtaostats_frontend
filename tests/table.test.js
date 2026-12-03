// The table as the browser gets it: the order of the default page, the line under it, and the DOM that
// table.js builds, checked against dtaostats.io's page of the sample's run (fixtures/page.json).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CELLS, COLUMNS, DEFAULT_SORT, FALLBACK_SORTS, MORE, MORE_CELLS, NBSP, SORTS } from "../site/js/columns.js";
import { ageDays, immunityLeft, unfavorable } from "../site/js/derive.js";
import { join, readJson } from "../site/js/load.js";
import { drawHead, drawRows, filtered, hasMore, highlighted, order, searchOf, shownSort, sortOf, summary } from "../site/js/table.js";
import {
    BLOCKS, FROM_CSV, FROM_JSON, PAGE, PAGE_LINE, PAIR, backendJson, perBlock, read, withPageOnlyValues,
    withSiteOrderOfMovingPrices,
} from "./sample.js";

/** A stand-in for a DOM element, enough for table.js. It has no way to take markup. */
class Element {
    constructor(tag) {
        this.tag = tag;
        this.children = [];
        this.attributes = {};
    }
    append(...nodes) {
        this.children.push(...nodes);
    }
    replaceChildren(...nodes) {
        this.children = nodes;
    }
    setAttribute(name, value) {
        this.attributes[name] = value;
    }
    get text() {
        return this.children.map((node) => (typeof node === "string" ? node : node.text)).join("");
    }
    all(tag) {
        const below = this.children.filter((node) => node instanceof Element);
        return [...below.filter((node) => node.tag === tag), ...below.flatMap((node) => node.all(tag))];
    }
}
globalThis.document = { createElement: (tag) => new Element(tag) };

/** The last argument of drawHead and drawRows: the table, in place of the lines of text. */
const TABLE = true;
/** The header and the rows of a page as the text view draws them: its lines. */
function linesOf(data, sort, more = false) {
    const [head, body] = [new Element("div"), new Element("div")];
    const rows = order(data, sort);
    drawHead(head, sort, more);
    drawRows(body, rows, data, highlighted(rows, sort, data), "", more);
    return { head, body, rows };
}
/** The site's line of a row of the fixture: its cells, joined. */
const siteLine = (row) => row.cells.join("");

/**
 * The cells where the site's page and ours differ because the CSV gives a value as a tie at the printed digit
 * (6.8500 printed with one decimal): the site rounds the true value, which the CSV cannot show, and the page rounds
 * what the CSV gives. Each by capture, page, subnet and CSV column. The check fails on any other difference, and on
 * a cell listed here that does not differ.
 */
const TIES = {
    "block-9635244": ["apyu.html", "est_yieldu.html", "miner_burnu.html", "net_yieldu.html", "price_dropu.html"]
        .map((name) => [name, 126, "price_drop_four_weeks%"]),
};

/** The rows of a CSV as the file gives them, each value its text, by subnet number. */
const csvRows = (text) => {
    const [head, ...lines] = text.trim().split("\n");
    const keys = head.split(",");
    return new Map(lines.map((line) => line.split(",")).map((cells) => [Number(cells[0]), Object.fromEntries(keys.map((key, i) => [key, cells[i]]))]));
};

/** Whether `text`, a number as the CSV gives it, is a tie at `decimals` digits, and `a` and `b` are its two roundings. */
function isTie(text, decimals, a, b) {
    const m = /^(-?)(\d+)\.(\d+)$/.exec(text);
    if (!m || m[3].length <= decimals || !/^50*$/.test(m[3].slice(decimals))) return false;
    const near = Number(`${m[1]}${m[2]}.${m[3].slice(0, decimals) || "0"}`);
    const far = near + (m[1] ? -1 : 1) * 10 ** -decimals;
    const same = (x, y) => Math.abs(x - y) < 10 ** -(decimals + 3);
    return (same(a, near) && same(b, far)) || (same(a, far) && same(b, near));
}

/**
 * The cells where our line differs from the site's row, each with the CSV column behind it, the CSV's text and the
 * site's. Each such cell must hold the same numbers but one, and that one must be the two roundings of a tie the
 * CSV gives; else the check fails here.
 */
function tieColumns(ours, row, csv, label) {
    const columns = [];
    let at = 0;
    for (const site of row.cells) {
        const mine = ours.slice(at, at + site.length);
        at += site.length;
        if (mine === site) continue;
        const numbers = (text) => text.match(/-?\d+(?:\.\d+)?/g) ?? [];
        const [a, b] = [numbers(mine), numbers(site)];
        const apart = a.map((x, i) => i).filter((i) => a[i] !== b[i]);
        assert.ok(a.length === b.length && apart.length === 1 && mine.replace(a[apart[0]], "") === site.replace(b[apart[0]], ""),
            `${label}: ours ${JSON.stringify(mine)}, the site ${JSON.stringify(site)}`);
        const decimals = (b[apart[0]].split(".")[1] ?? "").length;
        const found = Object.keys(csv ?? {}).filter((key) => isTie(csv[key], decimals, Number(a[apart[0]]), Number(b[apart[0]])));
        assert.equal(found.length, 1, `${label}: ours ${JSON.stringify(mine)}, the site ${JSON.stringify(site)}, no tie of the CSV behind it`);
        columns.push({ column: found[0], csv: csv[found[0]], site: site.trim() });
    }
    assert.equal(at, ours.length, label);
    return columns;
}

test("the default page lists the subnets in today's order", () => {
    assert.deepEqual(order(PAIR, DEFAULT_SORT).map((s) => s.netuid), PAGE.rows.map((row) => row.netuid));
});

test("while no row has a 4-week estimate, the page without a sort name shows a column that has values: the yield, else the price", () => {
    /** The pair with these fields set to `value` on every subnet. */
    const set = (fields, value, from = PAIR) => ({ ...from, subnets: from.subnets.map((s) => ({ ...s, ...Object.fromEntries(fields.map((name) => [name, value])) })) });
    const netuids = (data, sort) => order(data, sort).map((s) => s.netuid);
    const [byYield, byPrice] = FALLBACK_SORTS;
    assert.deepEqual(FALLBACK_SORTS.map((sort) => sort.id), ["apy", "price"]);

    // today's data has the estimate: the page is today's
    assert.ok(shownSort(DEFAULT_SORT, PAIR) === DEFAULT_SORT);
    // a backend before its first simulation writes null; a number sent as text and NaN are no numbers either
    for (const blank of [null, undefined, NaN, "12.5"]) {
        const data = set(["yield_4wpct"], blank);
        assert.ok(shownSort(DEFAULT_SORT, data) === byYield, String(blank));
        assert.deepEqual(netuids(data, shownSort(DEFAULT_SORT, data)), netuids(data, sortOf("/apyu.html")));
        // without the yields too, it is the price
        const bare = set(["yield_per_year"], blank, data);
        assert.ok(shownSort(DEFAULT_SORT, bare) === byPrice, String(blank));
        assert.deepEqual(netuids(bare, shownSort(DEFAULT_SORT, bare)), netuids(bare, sortOf("/priceu.html")));
    }
    // one row with an estimate is enough for today's order
    const one = set(["yield_4wpct"], null);
    const at = PAIR.subnets.findLastIndex((s) => Number.isFinite(s.yield_4wpct));
    assert.ok(at > 0);
    one.subnets[at] = PAIR.subnets[at];
    assert.ok(shownSort(DEFAULT_SORT, one) === DEFAULT_SORT);
    // data that has none of the three keeps the default: there is nothing better to show
    assert.ok(shownSort(DEFAULT_SORT, { subnets: [{ netuid: 1 }, { netuid: 2 }] }) === DEFAULT_SORT);
    assert.ok(shownSort(DEFAULT_SORT, { subnets: [] }) === DEFAULT_SORT);

    // a page that is named in the address is that page, with or without values
    const named = sortOf("/est_yieldu.html");
    assert.deepEqual(named, DEFAULT_SORT);
    assert.ok(named !== DEFAULT_SORT && shownSort(named, set(["yield_4wpct"], null)) === named);
    assert.ok(shownSort(sortOf("/"), PAIR) === DEFAULT_SORT && sortOf("/index.html") === DEFAULT_SORT);

    // the default and each fallback list the highest value first
    for (const sort of [DEFAULT_SORT, ...FALLBACK_SORTS]) {
        const keys = order(PAIR, sort).map((s) => SORTS.get(sort.id).key(s, PAIR)).filter(Number.isFinite);
        assert.ok(keys.length > 1 && keys[0] === Math.max(...keys) && keys[0] > keys.at(-1), sort.id);
    }
});

test("the line under the table is the first part of today's, which is all the files carry", () => {
    assert.ok(PAGE_LINE.startsWith(summary(PAIR) + ", emission "));
    assert.ok(summary(join(undefined, FROM_CSV)).startsWith("τ in pools: ")); // the CSV has no block number
    // one subnet without the amounts does not take the totals away
    assert.equal(summary({ ...PAIR, subnets: [...PAIR.subnets, { netuid: 0 }] }), summary(PAIR));
    // data without any pool amount gets no totals: a sum over nothing is not printed as 0, nor its share as NaN
    const bare = PAIR.subnets.map(({ tao_in, ...rest }) => rest);
    assert.equal(summary({ ...PAIR, subnets: bare }), `block #${PAIR.block}`);
    assert.equal(summary({ subnets: bare }), "");
});

test("a backend's JSON continues the line with the amounts per block it holds, in today's words and order", () => {
    const upTo = (words) => PAGE_LINE.slice(0, PAGE_LINE.indexOf(" τ/block", PAGE_LINE.indexOf(words)) + " τ/block".length);
    const emission = { block_emission: perBlock("emission") };
    const selling = { totals: { root_sell_tao_per_block: perBlock("root selling") } };
    assert.equal(summary({ ...PAIR, ...emission, ...selling }), upTo("root selling"));
    assert.equal(summary(join(readJson(backendJson()))), upTo("root selling"));
    // each amount stands for itself: one that the file lacks leaves the others where they are
    assert.equal(summary({ ...PAIR, ...emission }), upTo("emission"));
    assert.equal(summary({ ...PAIR, ...selling }), summary(PAIR) + upTo("root selling").slice(upTo("emission").length));
    // null is what a backend writes until its simulation gives the number; a text or an odd group is no number
    for (const odd of [null, undefined, NaN, "0.5", {}]) {
        assert.equal(summary({ ...PAIR, block_emission: odd, totals: { root_sell_tao_per_block: odd } }), summary(PAIR));
        assert.equal(summary({ ...PAIR, totals: odd }), summary(PAIR));
    }
    // the amounts need no pool totals and no block number
    assert.equal(summary({ subnets: [], ...emission }), upTo("emission").slice(summary(PAIR).length + ", ".length));
});

/**
 * Holds the lines of one captured block to the site's: the header line, and on each of the block's sort pages every
 * row, the order of the rows and the highlighted ones. `page` is the site's page in parts, `pair` the two files of
 * the same block, `csv` the text of its CSV. Gives the names of the sort pages it compared, and the cells where a
 * line differs from the site's because the CSV gives a tie (tieColumns), as [page, subnet, CSV column].
 */
function linesAreTheSites(page, pair, label, csv) {
    // What no file of today carries comes from the page, as a backend's JSON will carry it: the dereg word and the
    // moving prices. The page prints three decimals of a moving price; the digits after them are in no file and
    // no page, so on the two m.price pages rows that print the same price take their order from the page.
    const data = withSiteOrderOfMovingPrices(withPageOnlyValues(pair, page), page);
    const site = new Map(page.rows.map((row) => [row.netuid, siteLine(row)]));
    const header = page.header.map((part) => part.text).join("");
    assert.ok(header.includes(NBSP) && [...site.values()].some((line) => line.includes(NBSP)), label); // the site's own blanks
    const names = Object.keys(page.pages);
    const rows = new Map(page.rows.map((row) => [row.netuid, row]));
    const ties = [];
    const cells = [];
    // each line is the site's, in the site's order, or differs from it only in the cells of a tie the CSV gives
    const sameLines = (lines, order, where, record) => {
        assert.deepEqual(lines.map((line) => line.id), order.map((netuid) => `sn${netuid}`), where);
        lines.forEach((line, at) => {
            if (line.text === site.get(order[at])) return;
            for (const tie of tieColumns(line.text, rows.get(order[at]), csv.get(order[at]), `${where} sn${order[at]}`)) record?.(order[at], tie);
        });
    };
    for (const name of names) {
        const { head, body } = linesOf(data, sortOf(`/${name}`));
        assert.equal(head.text, header, `${label} ${name}`);
        sameLines(body.children, page.pages[name].order, `${label} ${name}`, (netuid, tie) => {
            ties.push([name, netuid, tie.column]);
            cells.push({ block: page.block, netuid, csv: tie.csv, site: tie.site });
        });
        const lit = body.children.filter((line) => line.className === "highlight").map((line) => Number(line.id.slice(2)));
        assert.deepEqual(lit, page.pages[name].highlight, `${label} ${name}`);
    }
    // the page the rows were cut from lists them in their order
    const first = linesOf(data, sortOf(`/${page.rows_from}`));
    assert.equal(first.head.text, header, label);
    sameLines(first.body.children, page.rows.map((row) => row.netuid), label);
    return { names, ties, cells };
}

test("the first view is the site's own page: the header line and every row, byte for byte, on every sort page of the sample's block", () => {
    const { names, ties } = linesAreTheSites(PAGE, PAIR, "the sample", csvRows(read("../sample/dtaostats.csv")));
    assert.deepEqual(ties, []);
    assert.ok(names.length > 30 && names.includes("mpriced.html") && names.includes("priceu.html"));
    assert.equal(PAGE.rows_from, "index.html"); // the default page is the site's index
});

test("at other blocks too, every line of every page the site served is the site's byte for byte, from the two files of the same block", () => {
    assert.ok(BLOCKS.length > 0);
    const seen = new Set();
    const tied = [];
    for (const { name, page, pair } of BLOCKS) {
        assert.equal(name, `block-${page.block}`);
        assert.equal(pair.block, page.block, name);
        assert.notEqual(page.block, PAGE.block, name);
        assert.equal(pair.subnets.length, page.rows.length, name);
        const { names, ties, cells } = linesAreTheSites(page, pair, name, csvRows(read(`./fixtures/${name}/dtaostats.csv`)));
        for (const sorted of names) seen.add(sorted);
        // the cells of a tie are the ones listed, no more and no fewer
        assert.deepEqual(ties, TIES[name] ?? [], `${name}: the cells of a tie the CSV gives`);
        tied.push(...cells);
    }
    assert.ok(Object.keys(TIES).every((name) => BLOCKS.some((block) => block.name === name)));
    // with the sample's, these are all the sort pages the site serves (both directions of every link of its header,
    // but those it answered with 404 in a capture), but for those the README names as not checked, with their count
    for (const name of Object.keys(PAGE.pages)) seen.add(name);
    const linked = PAGE.header.filter((part) => part.href).flatMap((part) => ["d", "u"].map((way) => part.href.replace(/[du]\.html$/, `${way}.html`)));
    assert.equal(linked.length, 2 * SORTS.size);
    const gone = Object.keys(JSON.parse(read("./fixtures/not-served.json"))["404"]);
    assert.ok(gone.every((name) => linked.includes(name) && !seen.has(name)));
    const names = (text) => (text ? [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]).sort() : []);
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8").replace(/\s+/g, " ");
    assert.deepEqual(names(/\bThe site answers (.+?) with 404\b/.exec(readme)?.[1]), [...gone].sort());
    const served = /\bon the (\d+) it served at (\d+) other blocks?\b/.exec(readme);
    const atOthers = BLOCKS.reduce((sum, { page }) => sum + Object.keys(page.pages).length, 0);
    assert.deepEqual(served && [Number(served[1]), Number(served[2])], [atOthers, BLOCKS.length]);
    const named = /Not checked byte for byte against the site: (\d+) of the (\d+) pages it serves \(([^)]*)\)/.exec(readme);
    const unchecked = names(named?.[3]);
    if (named) assert.deepEqual([Number(named[1]), Number(named[2])], [unchecked.length, linked.length - gone.length]);
    assert.deepEqual(linked.filter((name) => !seen.has(name) && !gone.includes(name)).sort(), unchecked);
    // only with every page checked does the README speak of every line, with the count of the pages the site serves
    const every = /\bevery line of the (\d+) pages the site serves\b/.exec(readme);
    assert.equal(every && Number(every[1]), unchecked.length ? null : linked.length - gone.length);
    // the README names each cell of a tie once: its subnet and block, the CSV's text and the site's
    const once = [...new Set(tied.map((cell) => JSON.stringify(cell)))].map((cell) => JSON.parse(cell));
    const said = [...readme.matchAll(/\bsubnet (\d+)'s [^(]+? at block number ([\d,]+) \(CSV `([^`]+)`, the site `([^`]+)`\)/g)]
        .map((m) => ({ block: Number(m[2].replace(/,/g, "")), netuid: Number(m[1]), csv: m[3], site: m[4] }));
    assert.deepEqual(said, once);
});

test("a cell may differ from the site's only where the CSV gives a tie at the printed digit, and only as its other rounding", () => {
    assert.ok(isTie("6.8500", 1, 6.8, 6.9) && isTie("6.8500", 1, 6.9, 6.8) && isTie("-0.2500", 1, -0.2, -0.3) && isTie("12.5", 0, 12, 13));
    assert.ok(!isTie("6.8501", 1, 6.8, 6.9) && !isTie("6.8400", 1, 6.8, 6.9) && !isTie("6.8500", 1, 6.8, 7.0));
    assert.ok(!isTie("6.8500", 2, 6.85, 6.86) && !isTie("685", 0, 685, 686) && !isTie("6.8500", 1, 6.8, 6.8));
    const row = { cells: ["126", "  6.9%", " 3.8%"] };
    const csv = { drop: "6.8500", burned: "3.8400" };
    assert.deepEqual(tieColumns("126  6.8% 3.8%", row, csv, "t"), [{ column: "drop", csv: "6.8500", site: "6.9%" }]);
    assert.throws(() => tieColumns("126  7.0% 3.8%", row, csv, "t")); // not a rounding of the tie
    assert.throws(() => tieColumns("126  6.9% 3.9%", row, csv, "t")); // a difference with no tie behind it
    assert.throws(() => tieColumns("126  6.8%  3.8%", row, csv, "t")); // a line of another width
    assert.throws(() => tieColumns("127  6.9% 3.8%", row, csv, "t")); // another number than a value of the CSV
});

test("from today's two files a line is the site's but for the two cells no file carries, which keep their place as blanks", () => {
    const [mPrice, dereg] = [3, 4];
    const { body } = linesOf(PAIR, DEFAULT_SORT);
    body.children.forEach((line, at) => {
        const cells = PAGE.rows[at].cells.map((text, i) => (i === mPrice || i === dereg ? " ".repeat(CELLS[i].width) : text));
        assert.equal(line.text, cells.join(""), line.id);
    });
    // the JSON alone has fewer numbers still: every cell keeps its place, so every line is as long as the header
    const alone = linesOf(join(FROM_JSON, undefined), DEFAULT_SORT);
    const width = CELLS.reduce((sum, cell) => sum + cell.width, 0);
    assert.equal(alone.head.text.length, width);
    assert.ok(alone.body.children.every((line) => line.text.length >= width));
    assert.ok(alone.body.children.some((line) => line.text.length === width));
});

test("each cell's width is the one the site gives it, and the columns a backend adds are as wide as their headers", () => {
    // a row of the usual widths: its line is as long as the header line
    const header = PAGE.header.map((part) => part.text).join("");
    const usual = PAGE.rows.filter((row) => siteLine(row).length === header.length);
    assert.ok(usual.length > PAGE.rows.length / 4);
    for (const row of usual.slice(0, 5)) assert.deepEqual(CELLS.map((cell) => cell.width), row.cells.map((text) => text.length));
    // no cell of the site is narrower than its width, and an empty one is exactly that wide
    for (const row of PAGE.rows) {
        row.cells.forEach((text, i) => {
            assert.ok(text.length >= CELLS[i].width, `sn${row.netuid} cell ${i}`);
            if (text.trim() === "") assert.equal(text.length, CELLS[i].width, `sn${row.netuid} cell ${i}`);
        });
    }
    for (const column of MORE) {
        assert.equal(column.head.join("").length, column.cells.reduce((sum, cell) => sum + cell.width, 0));
    }
});

test("a line and its parts carry the roles of a table row and its cells, and the header says which column is sorted", () => {
    for (const more of [false, true]) {
        const { head, body } = linesOf(withPageOnlyValues(PAIR), sortOf("/priced.html"), more);
        const cells = CELLS.length + (more ? MORE_CELLS.length : 0);
        assert.ok(head.children.every((group) => group.tag === "span" && group.attributes.role === "columnheader"));
        assert.equal(head.children.reduce((sum, group) => sum + Number(group.attributes["aria-colspan"]), 0), cells);
        assert.deepEqual(head.children.filter((group) => group.attributes["aria-sort"]).map((group) => [group.text.trim(), group.attributes["aria-sort"]]), [["tr.price", "ascending"]]);
        assert.equal(body.children.length, PAGE.rows.length);
        for (const line of body.children) {
            assert.ok(line.tag === "div" && line.attributes.role === "row", line.id);
            assert.equal(line.children.length, cells, line.id);
            assert.ok(line.children.every((cell) => cell.tag === "span" && cell.attributes.role === "cell"), line.id);
        }
    }
});

test("the links of a header lead to pages of the same view with the same columns", () => {
    assert.deepEqual([searchOf(false, false), searchOf(true, false), searchOf(false, true), searchOf(true, true)], ["", "?sim", "?table", "?sim&table"]);
    const pages = PAGE.header.filter((part) => part.href).map((part) => part.href);
    for (const more of [false, true]) {
        for (const table of [false, true]) {
            const row = new Element(table ? "tr" : "div");
            drawHead(row, DEFAULT_SORT, more, table);
            assert.deepEqual(row.all("a").map((a) => a.href), pages.map((page) => page + searchOf(more, table)));
        }
    }
});

test("the header row of the table spans all cells and reads as today's header line", () => {
    const row = new Element("tr");
    drawHead(row, DEFAULT_SORT, false, TABLE);
    assert.equal(row.children.length, COLUMNS.length);
    assert.ok(row.children.every((th) => th.tag === "th"));
    assert.equal(row.children.reduce((sum, th) => sum + th.colSpan, 0), CELLS.length);
    assert.equal(row.text, PAGE.header.map((part) => part.text).join(""));
    assert.deepEqual(row.all("a").map((a) => [a.href, a.title, a.text]), PAGE.header.filter((part) => part.href).map((part) => [`${part.href}?table`, part.title, part.text]));
    assert.deepEqual(row.children.map((th) => th.attributes["aria-sort"]).filter(Boolean), ["descending"]);
});

test("the rows of the lines of text hold today's texts, tooltips and links", () => rowsHoldTodaysPage(false));
test("the rows of the table hold today's texts, tooltips and links", () => rowsHoldTodaysPage(TABLE));

function rowsHoldTodaysPage(table) {
    const body = new Element(table ? "tbody" : "div");
    const rows = order(PAIR, DEFAULT_SORT);
    const marked = (s, at) => at === 1 || s.netuid === 72;
    drawRows(body, rows, PAIR, new Set(rows.filter(marked)), "sn72", false, table);
    assert.equal(body.children.length, PAGE.rows.length);
    body.children.forEach((tr, at) => {
        const row = PAGE.rows[at];
        assert.equal(tr.tag, table ? "tr" : "div");
        assert.equal(tr.id, `sn${row.netuid}`);
        assert.equal(tr.className, [marked(row, at) && "highlight", row.netuid === 72 && "picked"].filter(Boolean).join(" "));
        tr.children.forEach((td, i) => {
            // m.price and the dereg mark are in neither file. An empty cell is empty in the table; a line keeps its place.
            const empty = table ? "" : " ".repeat(CELLS[i].width);
            if (i === 3 || i === 4) assert.equal(td.text, empty);
            else assert.ok(td.text === row.cells[i] || (td.text === empty && row.cells[i].trim() === ""), `sn${row.netuid} cell ${i}`);
        });
        const titles = [...tr.children.map((td) => td.title), ...tr.all("a").map((a) => a.title)].filter(Boolean);
        assert.deepEqual(titles.sort(), [...Object.values(row.titles), ...PAGE.yield_titles].filter(Boolean).sort());
        assert.deepEqual(tr.all("a").map((a) => a.href), [`#sn${row.netuid}`, `https://taostats.io/subnets/${row.netuid}/chart`]);
    });

    // Two cases no row of the sample is in. A subnet without a price: its empty price cell holds no link.
    const { price, trading_price: current, w2, ...priceless } = rows[0];
    const bare = new Element("tbody");
    drawRows(bare, [priceless], PAIR, new Set(), "", false, table);
    assert.deepEqual(bare.all("a").map((a) => a.href), [`#sn${priceless.netuid}`]);
    // The day a subnet's immunity ends: with 0 days left it is not immune, as on the m.price pages, which list
    // it from that day on.
    const perBlock = ageDays({ registered_at: 0 }, { block: 1 });
    const lastDay = { block: Math.round(immunityLeft({ registered_at: 0 }, { block: 0 }) / perBlock) };
    const skull = { netuid: 1, registered_at: 0, liq_price: 1, tao_in: 2, alpha_held: 1 };
    assert.equal(immunityLeft(skull, lastDay), 0);
    const mark = CELLS.find((cell) => cell.text(skull, lastDay) === "💀");
    assert.match(mark.title(skull, lastDay), /\(not immune\)$/);
    assert.match(mark.title(skull, { block: lastDay.block - 1 }), / days of immunity left\)$/);
    // A liquidation price within rounding of what the pool owes its holders is no skull; one clearly below it is.
    const owed = skull.tao_in / skull.alpha_held;
    const skulls = [1, 1 - 1e-7, 1 - 1e-5].map((part) => unfavorable({ ...skull, liq_price: owed * part }));
    assert.deepEqual(skulls, [false, false, true]);
}

test("one JSON in a backend's layout draws every cell of today's page, m.price and the dereg word too", () => {
    const data = join(readJson(backendJson()));
    const body = new Element("tbody");
    drawRows(body, order(data, DEFAULT_SORT), data, new Set(), "", false, TABLE);
    assert.equal(body.children.length, PAGE.rows.length);
    body.children.forEach((tr, at) => {
        const row = PAGE.rows[at];
        assert.equal(tr.id, `sn${row.netuid}`);
        tr.children.forEach((td, i) => {
            assert.ok(td.text === row.cells[i] || (td.text === "" && row.cells[i].trim() === ""), `sn${row.netuid} cell ${i}`);
        });
    });
    // and as lines of text, the same one JSON is the site's page, byte for byte
    assert.deepEqual(linesOf(data, DEFAULT_SORT).body.children.map((line) => line.text), PAGE.rows.map(siteLine));
    // the two cells that today's files leave empty hold text now: a price on every row, the word on one
    assert.equal(body.children.filter((tr) => tr.children[3].text.trim() !== "").length, PAGE.rows.length);
    assert.deepEqual(body.children.filter((tr) => tr.children[4].text.trim() !== "").map((tr) => tr.id), [`sn${data.dereg_next}`]);
});

test("on request the table adds a backend's simulated α yields after today's columns, each scenario at its three horizons", () => {
    const horizons = (day, week, fourWeeks) => ({ 7200: { alpha_yield_pct: day }, 50400: { alpha_yield_pct: week }, 201600: { alpha_yield_pct: fourWeeks } });
    const sim = { none: horizons(0.14, 0.96, 3.81), root: horizons(0.23, 1.57, 6.42), root_miner: horizons(0.31, 2.18, 8.74) };
    const data = join(readJson(JSON.stringify({ block: 1, sn1: { tao_in: 5, sim }, sn2: { tao_in: 7 } })));
    assert.ok(hasMore(data));
    assert.ok(!hasMore(PAIR) && !hasMore({ subnets: [] })); // today's files hold none of it

    const head = new Element("tr");
    drawHead(head, DEFAULT_SORT, true, TABLE);
    assert.equal(head.children.slice(0, COLUMNS.length).map((th) => th.text).join(""), PAGE.header.map((part) => part.text).join(""));
    const added = head.children.slice(COLUMNS.length);
    assert.deepEqual(added.map((th) => th.text.replaceAll(NBSP, " ").trim()), ["sim αyld d/w/4w", "+root selling", "+miner selling"]);
    assert.deepEqual(added.map((th) => th.colSpan), MORE.map((column) => column.cells.length));
    assert.deepEqual(added.flatMap((th) => th.all("a")), []); // these columns have no sort pages
    // the sort links lead to pages that show the added columns too
    assert.deepEqual(head.all("a").map((a) => a.href), PAGE.header.filter((part) => part.href).map((part) => `${part.href}?sim&table`));

    // as lines of text the added columns stand under their headers: a line with them is as long as its header line
    const text = linesOf(data, DEFAULT_SORT, true);
    assert.equal(text.head.text.length, [...CELLS, ...MORE_CELLS].reduce((sum, cell) => sum + cell.width, 0));
    assert.deepEqual(text.body.children.map((line) => line.text.length), data.subnets.map(() => text.head.text.length));
    assert.deepEqual(text.body.children.map((line) => line.text.slice(-18)), ["  0.3%  2.2%  8.7%", " ".repeat(18)]);

    const body = new Element("tbody");
    drawRows(body, data.subnets, data, new Set(), "", true, TABLE);
    const [first, second] = body.children.map((tr) => tr.children.slice(CELLS.length));
    assert.deepEqual(first.map((td) => td.text), ["  0.1%", "  1.0%", "  3.8%", "  0.2%", "  1.6%", "  6.4%", "  0.3%", "  2.2%", "  8.7%"]);
    assert.deepEqual(second.map((td) => td.text), Array(MORE_CELLS.length).fill("")); // a subnet without the group
    assert.deepEqual(first.map((td) => td.title), [
        "SIMULATED daily percentage yield of α, without selling",
        "SIMULATED weekly percentage yield of α, without selling",
        "SIMULATED 4-weekly percentage yield of α, without selling",
        "SIMULATED daily percentage yield of α, with root selling",
        "SIMULATED weekly percentage yield of α, with root selling",
        "SIMULATED 4-weekly percentage yield of α, with root selling",
        "SIMULATED daily percentage yield of α, with root selling and miners selling all their earnings",
        "SIMULATED weekly percentage yield of α, with root selling and miners selling all their earnings",
        "SIMULATED 4-weekly percentage yield of α, with root selling and miners selling all their earnings",
    ]);

    // without the request the same data draws today's cells and no more
    for (const table of [false, TABLE]) {
        const plain = new Element("tbody");
        drawRows(plain, data.subnets, data, new Set(), "", false, table);
        assert.deepEqual(plain.children.map((tr) => tr.children.length), data.subnets.map(() => CELLS.length));
        const plainHead = new Element("tr");
        drawHead(plainHead, DEFAULT_SORT, false, table);
        assert.equal(plainHead.children.length, COLUMNS.length);
    }
});

test("in the table the cells that start with a joining sign, and only those, are set against the cell before them", () => {
    const body = new Element("tbody");
    drawRows(body, PAIR.subnets, PAIR, new Set(), "", false, TABLE);
    const joined = CELLS.flatMap((cell, i) => (cell.joined ? [i] : []));
    const signed = new Set();
    for (const tr of body.children) {
        tr.children.forEach((td, i) => {
            assert.equal(td.className === "joined", joined.includes(i), `cell ${i}`);
            if (["=", "/"].includes(td.text[0])) signed.add(i);
        });
    }
    assert.deepEqual([...signed].sort((a, b) => a - b), joined);
    // the header of the protocol part stands against "kαheld", as on today's page
    const row = new Element("tr");
    drawHead(row, DEFAULT_SORT, false, TABLE);
    assert.deepEqual(row.children.filter((th) => th.className === "joined").map((th) => th.text), ["/prot"]);
});

test("the filter keeps the rows that fit any word: a number its subnet, any other word the names holding it", () => {
    const rows = order(PAIR, DEFAULT_SORT);
    const kept = (text, from = rows) => filtered(from, text).map((s) => s.netuid);
    assert.equal(filtered(rows, ""), rows);
    assert.equal(filtered(rows, " ,  "), rows);
    assert.deepEqual(kept("72"), [72]);
    assert.deepEqual(kept("7"), [7]); // the whole number, not the rows whose number holds a 7
    assert.deepEqual(kept("SN72"), [72]);
    assert.deepEqual(kept("1, 19 64"), rows.map((s) => s.netuid).filter((netuid) => [1, 19, 64].includes(netuid)));
    assert.deepEqual(kept("99999"), []);
    // today's files carry no names: there a word that is not a number can fit nothing, and is left out
    assert.ok(rows.every((s) => s.name === undefined));
    for (const text of ["s", "sn", "apex", "72.", "#72", "72-74"]) assert.equal(filtered(rows, text), rows, text);
    assert.deepEqual(kept("apex 72"), [72]);
    assert.deepEqual(kept("apex 99999"), []);
    // with names, such a word counts: it keeps the rows whose name holds it, or none
    const named = [{ netuid: 1, name: "Apex" }, { netuid: 2, name: "Omron (v2)" }, { netuid: 3 }];
    assert.deepEqual(kept("APE", named), [1]);
    assert.deepEqual(kept("(v2", named), [2]); // a word is plain text, never a pattern
    assert.deepEqual(kept("ron 3", named), [2, 3]);
    assert.deepEqual(kept("1x", named), []);
});

test("a value that is not a number draws an empty cell, whatever it holds", () => {
    const hostile = '<img src=x onerror="alert(1)">';
    const data = { ...PAIR, subnets: [{ ...PAIR.subnets[0], tao_in: hostile, liq_price: hostile, yield_per_day: hostile, alpha_protocol: hostile }] };
    for (const table of [false, TABLE]) {
        const body = new Element("tbody");
        drawRows(body, data.subnets, data, new Set(), "", false, table);
        assert.ok(!body.text.includes("<"));
        assert.equal(body.all(table ? "td" : "span").length, CELLS.length);
        assert.ok(body.all(table ? "td" : "span").every((td) => !String(td.title ?? "").includes("<")));
    }

    // a number that leaves one side of a cell without a value empties that cell, and no other
    const texts = (subnet) => {
        const row = new Element("tbody");
        drawRows(row, [subnet], PAIR, new Set(), "", false, TABLE);
        return row.children[0].children.map((td) => td.text);
    };
    const head = new Element("tr");
    drawHead(head, DEFAULT_SORT, false, TABLE);
    const over = head.children.flatMap((th) => Array(th.colSpan).fill(th.text.replaceAll(NBSP, " ").trim()));
    const usual = PAIR.subnets.find((s) => s.alpha_protocol > 0 && s.alpha_ratio > 0);
    const odd = texts({ ...usual, alpha_ratio: 0, alpha_protocol: Infinity }); // 1.00:Infinity and /Infinity
    const emptied = texts(usual).flatMap((text, i) => (text === odd[i] ? [] : [[over[i], odd[i]]]));
    assert.deepEqual(emptied, [["/prot", ""], ["αin:αheld", ""]]);

    // A JSON number sent as text is no number: its cell is empty, and so is every cell that is computed from it.
    // The mark of the row, under the header without a name, is the one cell that may show another text: the
    // skull cannot be told without the amount, and the row keeps the mark of its age.
    const texted = texts({ ...usual, tao_in: String(usual.tao_in) });
    const blanked = texts(usual).flatMap((text, i) => (text === texted[i] ? [] : [[over[i], texted[i]]]));
    assert.ok(blanked.some(([name, text]) => name === "τ in" && text === ""), JSON.stringify(blanked));
    assert.ok(blanked.every(([name, text]) => text === "" || (name === "" && text !== "💀")), JSON.stringify(blanked));
});

test("every script of the site parses", () => {
    const folder = new URL("../site/js/", import.meta.url);
    const names = readdirSync(folder);
    assert.ok(names.includes("main.js"));
    // node --check reads a file as a module and exits with an error on a syntax fault; it runs nothing
    for (const name of names) execFileSync(process.execPath, ["--check", fileURLToPath(new URL(name, folder))], { stdio: "pipe" });
});

test("no script of the site writes markup or runs text as code", () => {
    const folder = new URL("../site/js/", import.meta.url);
    const banned = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|setAttribute\("on/;
    for (const name of readdirSync(folder)) {
        assert.ok(!banned.test(readFileSync(new URL(name, folder), "utf8")), name);
    }
    assert.ok(!/<script(?![^>]*\bsrc=)|\bon[a-z]+=|style=/.test(read("../site/index.html")));
});

test("the page has every element its script looks up, once each, with the parts the script asks for", () => {
    const html = read("../site/index.html");
    // main.js finds an element by its id, or by a selector that starts with one: "#subnets tbody"
    const lookups = read("../site/js/main.js").matchAll(/getElementById\("([a-z]+)"\)|"#([a-z]+)[ "]/g);
    const ids = new Set([...lookups].map((match) => match[1] ?? match[2]));
    for (const id of ["date", "filter", "subnets", "disclaimer"]) assert.ok(ids.has(id), id); // both ways are seen
    for (const id of ids) assert.equal(html.split(` id="${id}"`).length - 1, 1, id);
    // the other half of the selectors: a header row and a body in the table, the two file links in the disclaimer
    const inside = (id) => new RegExp(`<(\\w+) id="${id}"[^>]*>(.*?)</\\1>`, "s").exec(html)[2];
    assert.match(inside("subnets"), /^\s*<thead><tr><\/tr><\/thead>\s*<tbody><\/tbody>\s*$/);
    // the lines of text: a header line and a body, with the roles of a table's parts; the table is hidden at first
    assert.match(html, /<div id="lines" role="table">\n<div id="linehead" role="row"><\/div>\n<div id="linebody" role="rowgroup"><\/div>\n<\/div>\n<table id="subnets" hidden>/);
    // a line keeps every blank of its text
    assert.match(read("../site/style.css"), /\n#linehead,\n#linebody > div \{\n    white-space: pre;\n\}\n/);
    const links = [...inside("disclaimer").matchAll(/<a href="([^"]+)">/g)].map((match) => match[1]);
    assert.deepEqual(links, ["dtaostats.csv", "dtaostats.json"]);
});

test("without scripts the page says so in the table's place and links both data files", () => {
    const line = /<noscript>(.*)<\/noscript>/.exec(read("../site/index.html"))[1];
    assert.deepEqual([...line.matchAll(/<a href="([^"]+)">/g)].map((match) => match[1]), ["dtaostats.csv", "dtaostats.json"]);
    assert.ok(line.includes("Without scripts"));
});

test("the last prompt is today's empty prompt until someone types: its field has no box, and no caret while it holds nothing", () => {
    const css = read("../site/style.css");
    const rule = (selector) => css.split(`\n${selector} {\n`)[1].split("}")[0];
    for (const line of ["border: 0;", "outline: 0;", "background: none;"]) assert.ok(rule("#filter").includes(`    ${line}\n`), line);
    assert.equal(rule("#filter:placeholder-shown"), "    caret-color: transparent;\n");
    // the rule is about an empty field: one whose placeholder shows. The placeholder is a blank, so nothing is seen.
    assert.match(read("../site/index.html"), /<input id="filter" type="text" placeholder=" " /);
});

test("the first link of the page leads to the last prompt's field, and is off the page until the keyboard reaches it", () => {
    const html = read("../site/index.html");
    assert.match(html, /<body>\n<a id="skip" href="#filter">[^<]+<\/a>\n/);
    assert.equal(/<a [^>]*>/.exec(html)[0], '<a id="skip" href="#filter">');
    assert.match(html, /<input id="filter" /);
    const css = read("../site/style.css");
    const rule = (selector) => css.split(`\n${selector} {\n`)[1].split("}")[0];
    assert.equal(rule("#skip"), "    position: absolute;\n    left: -999em;\n");
    assert.ok(rule("#skip:focus").includes("    left: 1em;\n"));
});

test("the stylesheet adds no polish: the site's own colours, and no rounded corner, shadow, gradient, see-through layer, animation or transition", () => {
    const css = read("../site/style.css").replace(/\/\*[\s\S]*?\*\//g, "");
    // The stylesheet is rules and nothing else: no at-rule (such as @media, @keyframes, @import, @font-face or
    // @view-transition), no rule inside another. Every declaration of every rule is read, however it is written:
    // on its selector's line, after a tab, with no space after its colon or with no semicolon at its end.
    assert.ok(!css.includes("@"));
    assert.equal(css.replace(/[^{}]*\{[^{}]*\}/g, "").trim(), "");
    const lines = [...css.matchAll(/\{([^{}]*)\}/g)].flatMap(([, body]) => body.split(";")).map((text) => text.trim())
        .filter((text) => text !== "").map((text) => {
            const [, property, value] = /^([a-z-]+)\s*:\s*([\s\S]+)$/.exec(text) ?? [];
            assert.ok(property, text);
            return { property, value: value.replace(/\s+/g, " ") };
        });
    assert.ok(lines.length > 60);
    // Each property is one of these, which set the text, its place and size, and the colours below. None of them
    // rounds a corner, casts a shadow, fades, clips, moves, scrolls smoothly or draws a picture.
    const LOOK = ["-webkit-text-size-adjust", "background", "border", "border-collapse", "bottom", "caret-color", "color",
        "color-scheme", "content", "cursor", "display", "font", "font-weight", "left", "line-height", "margin", "outline",
        "padding", "position", "right", "scroll-margin-top", "text-align", "text-decoration", "text-size-adjust", "top",
        "white-space", "width", "z-index"];
    for (const { property, value } of lines) assert.ok(LOOK.includes(property), `${property}: ${value}`);
    // Each value is numbers, quoted text and these plain words, and on the three lines that take a colour, a colour
    // of the site's own: no other colour, by name or by number, and no function (a gradient, a picture, rgb()).
    const WORDS = ["Courier", "monospace", "absolute", "fixed", "sticky", "block", "bold", "normal", "collapse", "crosshair",
        "dark", "dotted", "inherit", "left", "right", "max-content", "none", "pre", "transparent", "underline"];
    const COLOURED = ["color", "background", "caret-color"];
    for (const { property, value } of lines) {
        for (const word of value.match(/"[^"]*"|[^ ,]+/g)) {
            const plain = word.startsWith('"') || /^-?[\d.]+(px|pt|em|ch|%)?$/.test(word) || WORDS.includes(word);
            assert.ok(plain || (COLOURED.includes(property) && PAGE.colours.includes(word)), `${property}: ${value}`);
        }
    }
    const FANCY = /radius|shadow|gradient|animation|transition|transform|opacity|filter|blur|image|rgb|hsl|url\(/;
    for (const { property, value } of lines) assert.ok(!FANCY.test(property) && !FANCY.test(value), `${property}: ${value}`);

    // A colour written as a number or as one of the basic names is a colour of the site's own stylesheet.
    const BASIC = ["black", "silver", "gray", "grey", "white", "maroon", "red", "purple", "fuchsia", "green", "lime", "olive", "yellow", "orange", "navy", "blue", "teal", "aqua"];
    const used = new Set(lines.flatMap(({ value }) => value.split(/[ ,]+/)).filter((word) => word.startsWith("#") || BASIC.includes(word)));
    assert.ok(used.size > 3 && PAGE.colours.length > used.size);
    for (const colour of used) assert.ok(PAGE.colours.includes(colour), colour);
    // The lines that take a colour take one of those, or none of their own; no other line is about colour.
    const NO_COLOUR = ["inherit", "none", "transparent"];
    for (const { property, value } of lines) {
        if (["color", "background", "caret-color"].includes(property)) assert.ok(PAGE.colours.includes(value) || NO_COLOUR.includes(value), `${property}: ${value}`);
        else assert.ok(property === "color-scheme" || !/colou?r|background/.test(property), `${property}: ${value}`);
    }
    // nothing outside the stylesheet styles the page, and the page is text: no picture, no drawing, no button, and
    // its one field is a text field
    const html = read("../site/index.html");
    assert.ok(!/style=|<style/.test(html));
    assert.ok(!/<(img|picture|svg|canvas|video|iframe|object|embed|button)\b/.test(html));
    assert.deepEqual([...html.matchAll(/<input\b[^>]*>/g)].map(([tag]) => /\btype="([^"]*)"/.exec(tag)?.[1]), ["text"]);
    // and no script styles it, moves it or adds a picture, a button or a field
    const PICTURE = "img|picture|svg|canvas|video|iframe|object|embed|button|style|link|input";
    const STYLED = new RegExp(String.raw`\.style\b|setAttribute\(\s*["'\x60]style|cssText|insertRule|adoptedStyleSheets|CSSStyleSheet`
        + String.raw`|\.animate\(|smooth|createElementNS|<(${PICTURE})\b|createElement\(\s*["'\x60](${PICTURE})["'\x60]`);
    for (const name of readdirSync(new URL("../site/js/", import.meta.url))) assert.ok(!STYLED.test(read(`../site/js/${name}`)), name);
});

test("the page starts its one script as a module and names its one stylesheet, and both files are there", () => {
    const html = read("../site/index.html");
    assert.deepEqual(html.match(/<script[^>]*>/g), ['<script type="module" src="js/main.js">']);
    assert.deepEqual(html.match(/<link[^>]*>/g), ['<link rel="stylesheet" href="style.css">']);
    assert.ok(read("../site/js/main.js").length > 0);
    assert.ok(read("../site/style.css").length > 0);
});
