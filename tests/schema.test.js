// The backend's JSON Schema and the page. schema/dtaostats.schema.json is the backend's file with its descriptions
// in plain words; nothing here checks data against it, which is the backend's work. These tests hold the names: every
// field the page reads from a JSON has to be in the schema, as a number, where the page looks for it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { CELLS, COLUMNS, MORE, MORE_CELLS, MORE_TEXT, SORTS } from "../site/js/columns.js";
import { GROUPED } from "../site/js/load.js";
import { PER_BLOCK } from "../site/js/table.js";
import { read } from "./sample.js";

const SCHEMA = JSON.parse(read("../schema/dtaostats.schema.json"));
/** The names only dtaostats.io's CSV has: the pool weight behind the current price, and the miners' burn in percent. */
const CSV_ONLY = ["miner_burn", "w2"];

/** A part of the schema, with its references followed. */
function resolved(node) {
    while (node?.$ref) node = SCHEMA.$defs[node.$ref.replace("#/$defs/", "")];
    return node;
}
/** The schema of the value at a dotted path below `node`; undefined where the schema has no such key. */
const at = (node, path) => path.split(".").reduce((part, key) => resolved(part?.properties?.[key]), resolved(node));
const isNumber = (node) => [node?.type].flat().some((type) => type === "number" || type === "integer");
/** The schema of a subnet's entry. */
const ROW = resolved(Object.values(SCHEMA.patternProperties)[0]);

/** A row that notes every name asked of it and answers each with `value`. */
const recorder = (names, value) => new Proxy({}, { get: (_, name) => (typeof name === "string" && names.add(name), value) });

/**
 * The names the page reads from a subnet's row and from the data around it: every cell and every sort runs on a
 * recorder, once with a number under every name and once with nothing, which is when a formula falls back on
 * other names.
 */
function namesRead() {
    const names = { row: new Set(), data: new Set() };
    for (const value of [1, undefined]) {
        const [row, data] = [recorder(names.row, value), recorder(names.data, value)];
        for (const cell of [...CELLS, ...MORE_CELLS]) [cell.text, cell.title, cell.href].forEach((part) => part?.(row, data));
        for (const link of SORTS.values()) {
            [link.key, link.rows, link.highlight].forEach((part) => part?.(row, data));
            link.tie?.(row, row);
        }
    }
    return names;
}

test("every name the page reads from a JSON is a number in the schema, where the reader looks for it", () => {
    const { row, data } = namesRead();
    const lost = [...row].filter((name) => name !== "netuid" && !CSV_ONLY.includes(name)
        && !isNumber(at(ROW, name)) && !isNumber(at(ROW, GROUPED[name] ?? "no such key")));
    assert.deepEqual(lost, []);
    assert.deepEqual([...data].filter((name) => !isNumber(at(SCHEMA, name))), []);
    // and it reads them: both lists hold more than the subnet's number
    assert.ok(row.has("netuid") && row.size > Object.keys(GROUPED).length && data.size > 1);
});

test("every grouped path of the reader is a number in the schema, under a name the page reads and no entry has", () => {
    const { row } = namesRead();
    for (const [name, path] of Object.entries(GROUPED)) {
        assert.ok(isNumber(at(ROW, path)), `${name}: ${path}`);
        assert.ok(row.has(name), `the page does not read ${name}`);
        assert.equal(at(ROW, name), undefined, `${name} is also a key of the entry itself`);
    }
});

test("the page reads every key the schema requires of a subnet's entry", () => {
    const { row } = namesRead();
    assert.ok(ROW.required.length > 0);
    assert.deepEqual(ROW.required.filter((key) => !row.has(key)), []);
});

test("the columns added on request are the schema's sell scenarios, each at the schema's horizons and under its label", () => {
    const label = at(SCHEMA, "meta.labels.sim").const;
    assert.equal(typeof label, "string");
    const scenarios = MORE.map((group) => {
        const names = new Set();
        group.cells.forEach((cell) => cell.text(recorder(names, 1), {}));
        const paths = [...names].map((name) => GROUPED[name].split("."));
        assert.deepEqual(paths.map((path) => path[2]), Object.keys(at(ROW, `sim.${paths[0][1]}`).properties)); // a day, a week, four weeks
        assert.deepEqual([...new Set(paths.map((path) => path[1]))], [paths[0][1]]);
        for (const cell of group.cells) assert.ok(cell.title().startsWith(`${label} `), cell.title());
        return paths[0][1];
    });
    assert.deepEqual(scenarios, Object.keys(at(ROW, "sim").properties)); // each scenario once, in the schema's order
    assert.ok(MORE_TEXT.startsWith(`${label} `)); // the link that shows them says what they are
});

test("every amount per block of the line under the table is a number in the schema, and the README names it", () => {
    const readme = read("../README.md");
    assert.ok(PER_BLOCK.length > 0);
    for (const [path] of PER_BLOCK) {
        assert.ok(isNumber(at(SCHEMA, path)), path);
        assert.ok(readme.includes("`" + path + "`"), `the README does not name ${path}`);
    }
});

test("the README's sell scenario of each forecast column is the one the schema gives the fields under it", () => {
    // A simulated field stands under its scenario; any other field names its scenario in its description.
    const scenario = (name) => {
        const path = GROUPED[name] ?? name;
        return path.startsWith("sim.") ? path.split(".")[1] : /sell_scenario: (\w+)/.exec(at(ROW, path).description)?.[1];
    };
    const rows = read("../README.md").split("\n").filter((line) => /^ *\| .*\| `(none|root|root_miner)`: /.test(line));
    assert.ok(rows.length > 0);
    for (const line of rows) {
        const [, columns, said] = /^ *\| (.*) \| `(\w+)`: /.exec(line);
        const texts = [...columns.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
        assert.ok(texts.length > 0, line);
        for (const text of texts) {
            const link = [...SORTS.values()].find((candidate) => candidate.text.replace(/\s+/g, " ") === text);
            const names = new Set();
            COLUMNS.find((group) => group.head.includes(link)).cells.forEach((cell) => cell.text(recorder(names, 1), {}));
            assert.deepEqual([...new Set([...names].map(scenario))], [said], text);
        }
    }
});

test("the schema's descriptions are in plain words, without the codes of the work behind it", () => {
    const codes = /\b(?:Addend(?:um|a)|[Rr]uling \d|P[123]|SA\d\d|C\d{4}|G\d{1,2}|r[123]c?|section \d)\b/;
    const descriptions = [];
    const collect = (node) => {
        if (Array.isArray(node)) node.forEach(collect);
        else if (node && typeof node === "object") {
            for (const [key, value] of Object.entries(node)) {
                if (key === "description" && typeof value === "string") descriptions.push(value);
                else collect(value);
            }
        }
    };
    collect(SCHEMA);
    assert.equal(descriptions.length, read("../schema/dtaostats.schema.json").match(/"description":/g).length);
    // "P2 addition: " at the start is the origin marker the parts' shared check_schema.py reads; it stays
    for (const text of descriptions) assert.doesNotMatch(text.replace(/^P2 addition: /, ""), codes);
});

test("every key of a file the backend writes is in the schema, where the file has it", () => {
    // The backend's file of block 9631911, a day after its forecast began, with 2 of its subnets and all else it wrote.
    // check_schema.py --p2 checks the backend's whole files against this schema; here each key needs a place in it.
    const file = JSON.parse(read("./fixtures/backend-9631911/dtaostats.json"));
    const placed = new Set();
    const missing = [];
    const walk = (value, node, path) => {
        node = resolved(node);
        if (Array.isArray(value)) return value.forEach((item) => walk(item, node?.items, path));
        if (value === null || typeof value !== "object") return;
        if (node?.const !== undefined) return assert.deepEqual(value, node.const, path); // a fixed object: its keys too
        for (const [key, inner] of Object.entries(value)) {
            const where = path ? `${path}.${key}` : key;
            const pattern = Object.entries(node?.patternProperties ?? {}).find(([text]) => new RegExp(text).test(key));
            const part = node?.properties?.[key] ?? pattern?.[1]
                ?? (typeof node?.additionalProperties === "object" ? node.additionalProperties : undefined);
            if (part === undefined) missing.push(where);
            else {
                placed.add(where.replace(/^sn\d+\./, "sn<netuid>."));
                walk(inner, part, where);
            }
        }
    };
    walk(file, SCHEMA, "");
    assert.deepEqual(missing, []);
    // the keys the backend added last, each in the closed object it writes it to
    for (const path of ["meta.horizons", "meta.sim_block", "meta.sim_age_blocks", "meta.sim_labels", "meta.settings",
        "meta.choices", "sn<netuid>.drain_note", "sn<netuid>.observed.alpha_out_unburned",
        "sn<netuid>.observed.alpha_burned_counter", "sn<netuid>.observed.root_prop_stored",
        "sn<netuid>.observed.burn_share"]) assert.ok(placed.has(path), path);
});
