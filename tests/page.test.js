// Look parity: the header, every cell and every tooltip drawn from the sample files must be the text of
// dtaostats.io's own page of the same run. fixtures/page.json holds that page: its rows cut into their 28 cells.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CELLS, COLUMNS } from "../site/js/columns.js";
import { join, readCsv, readJson } from "../site/js/load.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const PAGE = JSON.parse(read("./fixtures/page.json"));
const FROM_JSON = readJson(read("../sample/dtaostats.json"));
const FROM_CSV = readCsv(read("../sample/dtaostats.csv"));

// The cells of a row by position.
const MARKER = 1;
const PRICE = 2;
const M_PRICE = 3;
const DEREG = 4;
const PROT = 11;
const BURNED = 12;
const LIQ = 16;
const YIELDS = [18, 19, 20, 21];
const CSV_ONLY = [PROT, ...YIELDS, 22, 23, 24, 25]; // the protocol part, the yields, the price drops, 4w yld

/** A cell without an input is empty; the page pads it with blanks. */
const same = (ours, page) => ours === page || (ours === "" && page.trim() === "");

/** Draws every row and lists the cells that differ from the page, skipping the positions `skip(row, i)` names. */
function differences(data, skip = () => false) {
    const subnets = new Map(data.subnets.map((s) => [s.netuid, s]));
    const wrong = [];
    let compared = 0;
    for (const row of PAGE.rows) {
        const s = subnets.get(row.netuid);
        CELLS.forEach((cell, i) => {
            if (skip(row, i)) return;
            compared++;
            const ours = cell.text(s, data);
            if (!same(ours, row.cells[i])) wrong.push({ netuid: row.netuid, cell: i, ours, page: row.cells[i] });
        });
    }
    return { compared, wrong: wrong.slice(0, 5) };
}

/** The data with the two values no file of today has, taken from the page: what a backend JSON will carry. */
function withPageOnlyValues(data) {
    const page = new Map(PAGE.rows.map((row) => [row.netuid, row]));
    return {
        ...data,
        dereg_next: PAGE.rows.find((row) => row.dereg === "now").netuid,
        subnets: data.subnets.map((s) => ({ ...s, moving_price: Number(page.get(s.netuid).m_price) / 1000 })),
    };
}

test("the fixture is the page of the sample's run, cut into the same cells", () => {
    assert.equal(PAGE.block, FROM_JSON.block);
    assert.equal(PAGE.rows.length, FROM_JSON.subnets.length);
    assert.ok(PAGE.rows.every((row) => row.cells.length === CELLS.length));
});

test("the header is today's header: the same texts, tooltips and page names in the same places", () => {
    const ours = [];
    for (const part of COLUMNS.flatMap((column) => column.head)) {
        const plain = typeof part === "string";
        if (plain && ours.length && !ours[ours.length - 1].href) ours[ours.length - 1].text += part;
        else ours.push(plain ? { text: part } : { href: `${part.id}d.html`, title: part.title, text: part.text });
    }
    assert.deepEqual(ours, PAGE.header);
    assert.equal(ours.filter((part) => part.href).length, 22);
});

test("each header group is as wide as the cells under it are on today's page", () => {
    const widths = PAGE.rows.find((row) => row.cells.join("").length === PAGE.header.map((part) => part.text).join("").length).cells.map((text) => text.length);
    let at = 0;
    for (const column of COLUMNS) {
        const head = column.head.map((part) => part.text ?? part).join("").length;
        const cells = widths.slice(at, at + column.cells.length).reduce((sum, width) => sum + width, 0);
        assert.equal(head, cells, `header group at cell ${at}`);
        at += column.cells.length;
    }
});

test("from the pair every cell is today's, and the two that no file carries stay empty", () => {
    const data = join(FROM_JSON, FROM_CSV);
    const result = differences(data, (row, i) => i === M_PRICE || i === DEREG);
    assert.deepEqual(result, { compared: PAGE.rows.length * (CELLS.length - 2), wrong: [] });
    assert.ok(data.subnets.every((s) => CELLS[M_PRICE].text(s, data) === "" && CELLS[DEREG].text(s, data) === ""));
});

test("with the moving price and the dereg mark in the data, every cell of every row is today's", () => {
    const result = differences(withPageOnlyValues(join(FROM_JSON, FROM_CSV)));
    assert.deepEqual(result, { compared: PAGE.rows.length * CELLS.length, wrong: [] });
});

test("from the JSON alone the cells it can fill are today's and the rest are empty", () => {
    const data = join(FROM_JSON, undefined);
    // Without registered_at the age is unknown, so the "+" of young subnets cannot be drawn.
    const skip = (row, i) => i === M_PRICE || i === DEREG || CSV_ONLY.includes(i) || (i === MARKER && row.cells[MARKER] === "+ ");
    assert.deepEqual(differences(data, skip).wrong, []);
    for (const s of data.subnets) {
        for (const i of CSV_ONLY) assert.equal(CELLS[i].text(s, data), "");
    }
});

test("from the CSV alone every cell but the moving price and the dereg mark is today's", () => {
    const data = join(undefined, FROM_CSV);
    // The CSV has no block number, so the age is unknown here too.
    const skip = (row, i) => i === M_PRICE || i === DEREG || (i === MARKER && row.cells[MARKER] === "+ ");
    assert.deepEqual(differences(data, skip).wrong, []);
});

test("the tooltips are today's, on every row", () => {
    const data = join(FROM_JSON, FROM_CSV);
    const subnets = new Map(data.subnets.map((s) => [s.netuid, s]));
    const title = (i, s) => CELLS[i].title?.(s, data) ?? "";
    for (const row of PAGE.rows) {
        const s = subnets.get(row.netuid);
        assert.equal(title(MARKER, s), row.titles.marker, `marker of sn${row.netuid}`);
        assert.equal(title(PRICE, s), row.titles.price);
        assert.equal(title(BURNED, s), row.titles.burned);
        assert.equal(title(LIQ, s), row.titles.liq);
        assert.deepEqual(YIELDS.map((i) => title(i, s)), PAGE.yield_titles);
    }
    const marked = PAGE.rows.filter((row) => row.titles.marker !== "");
    assert.ok(marked.some((row) => row.titles.marker.includes("immunity left")));
    assert.ok(marked.some((row) => row.titles.marker.includes("not immune")));
    assert.ok(marked.some((row) => row.titles.marker.includes("not ready for takeover")));
});

test("the price cell links to the subnet's taostats chart and the number to its own row", () => {
    const data = join(FROM_JSON, FROM_CSV);
    const sn72 = data.subnets.find((s) => s.netuid === 72);
    assert.equal(CELLS[PRICE].href(sn72, data), "https://taostats.io/subnets/72/chart");
    assert.equal(CELLS[0].href(sn72, data), "#sn72");
});
