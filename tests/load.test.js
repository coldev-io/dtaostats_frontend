// The loader: reading each file, joining the pair, and what happens when a file is missing, broken or of another run.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GROUPED, join, load, readCsv, readJson } from "../site/js/load.js";
import { warnings } from "../site/js/status.js";

const sample = (name) => readFileSync(new URL(`../sample/${name}`, import.meta.url), "utf8");
const JSON_TEXT = sample("dtaostats.json");
const CSV_TEXT = sample("dtaostats.csv");

/** The sample CSV with one cell changed: what a reader gets when the files are of two runs. */
function otherRun(csv = CSV_TEXT) {
    const lines = csv.split("\n");
    const column = lines[0].split(",").indexOf("tao_in");
    const cells = lines[1].split(",");
    cells[column] = String(Number(cells[column]) + 0.5);
    lines[1] = cells.join(",");
    return lines.join("\n");
}

test("the JSON gives the block, the time and one entry per subnet in file order", () => {
    const data = readJson(JSON_TEXT);
    assert.equal(data.block, 9631888);
    assert.equal(Math.floor(data.time), 1796186923);
    assert.equal(data.subnets.length, 128);
    assert.deepEqual(data.subnets.map((s) => s.netuid), Object.keys(JSON.parse(JSON_TEXT)).slice(2).map((key) => Number(key.slice(2))));
    assert.equal(data.subnets.find((s) => s.netuid === 72).tao_in, 5309.692505519);
});

test("the CSV gives the same subnets under the JSON's field names", () => {
    const { subnets } = readCsv(CSV_TEXT);
    const sn72 = subnets.find((s) => s.netuid === 72);
    assert.equal(subnets.length, 128);
    assert.equal(sn72.alpha_ratio, 1.8440879719854992); // csv column alpha_in/alpha_held
    assert.equal(sn72.yield_4wpct, 3.1248); // csv column est_yield_per_4week%
    assert.equal(sn72.yield_per_day, 0.1374); // csv column yield_per_day%
    assert.equal(sn72.alpha_burned, 715638.0590924614); // not the column alpha_burned%, which keeps its own name
    assert.equal(sn72["alpha_burned%"], 28.0358);
    assert.equal(sn72.alpha_protocol, 0); // written as the int text 0
    assert.equal(sn72.underwater, "True"); // text stays text
    assert.equal(sn72.registered_at, 5064327);
});

test("the pair joins by subnet number, and the JSON's value wins where both files have one", () => {
    const data = join(readJson(JSON_TEXT), readCsv(CSV_TEXT));
    const sn72 = data.subnets.find((s) => s.netuid === 72);
    assert.equal(data.inputs, "json + csv");
    assert.equal(data.left, "");
    assert.equal(data.subnets.length, 128);
    assert.equal(sn72.yield_4wpct, 3.124771322217068); // the JSON's full value, not the CSV's 4 decimals
    assert.equal(sn72.yield_per_day, 0.1374); // from the CSV only
    assert.equal(sn72.trading_price, 0.0015674356228626148); // from the JSON only
});

test("either file alone is enough", () => {
    const fromJson = join(readJson(JSON_TEXT), undefined);
    const fromCsv = join(undefined, readCsv(CSV_TEXT));
    assert.equal(fromJson.inputs, "json");
    assert.equal(fromCsv.inputs, "csv");
    assert.equal(fromCsv.subnets.length, 128);
    assert.equal(fromCsv.block, undefined); // the CSV has no block and no time
    assert.throws(() => join(undefined, undefined), /no data file/);
});

test("a CSV of another run is left out, and so is one with another set of subnets", () => {
    const json = readJson(JSON_TEXT);
    const moved = join(json, readCsv(otherRun()));
    assert.equal(moved.inputs, "json");
    assert.equal(moved.left, "the csv is of another run");
    assert.equal(moved.subnets[0].yield_per_day, undefined);

    const shorter = CSV_TEXT.split("\n").filter((line, i) => i !== 5).join("\n");
    assert.equal(join(json, readCsv(shorter)).inputs, "json");
    // one subnet more than the JSON has, every other row as it was
    const lines = CSV_TEXT.trimEnd().split("\n");
    const extra = lines.at(-1).split(",");
    extra[lines[0].split(",").indexOf("sn")] = "99999";
    const longer = readCsv([...lines, extra.join(",")].join("\n"));
    assert.equal(longer.subnets.length, json.subnets.length + 1);
    assert.equal(join(json, longer).inputs, "json");
});

test("one changed number in any field the two files write alike makes two runs", () => {
    const json = readJson(JSON_TEXT);
    const csv = readCsv(CSV_TEXT);
    const rows = new Map(csv.subnets.map((s) => [s.netuid, s]));
    // the fields both files carry at full precision are the ones that are equal on every subnet of the sample
    const alike = Object.keys(json.subnets[0])
        .filter((name) => name !== "netuid" && json.subnets.every((s) => s[name] === rows.get(s.netuid)[name]));
    for (const name of ["price", "tao_in", "root_prop"]) assert.ok(alike.includes(name), name);
    const last = csv.subnets.length - 1;
    for (const name of alike) {
        const changed = csv.subnets.map((s, i) => (i === last ? { ...s, [name]: s[name] * 1.000001 + 1e-9 } : s));
        assert.equal(join(json, { subnets: changed }).left, "the csv is of another run", name);
    }
    assert.equal(join(json, csv).left, ""); // and unchanged, the pair is of one run
});

test("empty and broken files are refused with a reason", () => {
    assert.throws(() => readJson(""), SyntaxError);
    assert.throws(() => readJson("<html>502 Bad Gateway</html>"), SyntaxError);
    assert.throws(() => readJson("{}"), /no sn<netuid> entries/);
    assert.throws(() => readJson("null"), /no sn<netuid> entries/);
    assert.throws(() => readJson('{"block": 1, "sn1": 5}'), /no sn<netuid> entries/);
    assert.throws(() => readCsv(""), /no subnet rows/);
    assert.throws(() => readCsv(CSV_TEXT.split("\n")[0]), /no subnet rows/);
    assert.throws(() => readCsv("<html>502 Bad Gateway</html>"), /no subnet rows/);
});

test("a partial file is read as far as it goes", () => {
    const data = readJson('{"block": 7, "sn3": {"price": 0.5}, "sn9": {}}');
    assert.deepEqual(data.subnets, [{ price: 0.5, netuid: 3 }, { netuid: 9 }]);
    const { subnets } = readCsv("sn,price,tao_in\n3,0.5,\nx,1,2\n9,,4\n");
    assert.deepEqual(subnets, [{ netuid: 3, price: 0.5, tao_in: undefined }, { netuid: 9, price: undefined, tao_in: 4 }]);
});

test("NaN and Infinity, which Python writes and JSON does not have, become empty values", () => {
    const data = readJson('{"block": 1, "sn1": {"price": NaN, "liq_price": -Infinity, "low_price": Infinity, "name": "NaN, Infinity"}}');
    assert.deepEqual(data.subnets[0], { price: null, liq_price: null, low_price: null, name: "NaN, Infinity", netuid: 1 });
});

test("a value that is no number in both files, as Python writes NaN, does not make two runs of one", () => {
    const lines = CSV_TEXT.split("\n");
    const header = lines[0].split(",");
    const cells = lines[1].split(",");
    const netuid = Number(cells[header.indexOf("sn")]);
    const inJson = new RegExp(`("sn${netuid}"\\s*:\\s*\\{[^}]*"liq_price"\\s*:\\s*)[^,}\\s]+`);
    for (const [jsonWord, csvWord] of [["NaN", "nan"], ["Infinity", "inf"], ["-Infinity", "-inf"]]) {
        cells[header.indexOf("liq_price")] = csvWord;
        const csv = readCsv([lines[0], cells.join(","), ...lines.slice(2)].join("\n"));
        const json = readJson(JSON_TEXT.replace(inJson, `$1${jsonWord}`));
        const [fromCsv, fromJson] = [csv, json].map((file) => file.subnets.find((s) => s.netuid === netuid).liq_price);
        assert.deepEqual([fromCsv, fromJson], [csvWord, null]); // both changes took, and neither value is a number
        const data = join(json, csv);
        assert.equal(data.inputs, "json + csv", jsonWord);
        assert.equal(data.left, "");
    }
    // a JSON number sent as text is no number either: the pair stays one run, and the value stays the text it is
    const csv = readCsv(CSV_TEXT);
    const sent = String(csv.subnets.find((s) => s.netuid === netuid).liq_price * 2);
    assert.ok(Number(sent) > 0, "as a number it would differ from the CSV's");
    const data = join(readJson(JSON_TEXT.replace(inJson, `$1"${sent}"`)), csv);
    assert.equal(data.subnets.find((s) => s.netuid === netuid).liq_price, sent);
    assert.equal(data.inputs, "json + csv");
    assert.equal(data.left, "");
});

test("a key of the file named like the page's own list of subnets does not replace the list", () => {
    const texts = [
        '{"block": 1, "subnets": [1, 2], "sn1": {"price": 1}}',
        '{"sn1": {"price": 1}, "subnets": 2, "block": 1}',
        '{"sn1": {"price": 1}, "subnets": {"sn5": {}}}',
    ];
    for (const text of texts) assert.deepEqual(readJson(text).subnets, [{ price: 1, netuid: 1 }], text);
});

/** The sample CSV cut inside its last row, `missing` fields before its end, as a reader meets a file being written. */
function cutShort(missing) {
    const lines = CSV_TEXT.trimEnd().split("\n");
    const all = lines[0].split(",").length;
    const fields = missing === undefined ? 3 : all - missing;
    const text = [...lines.slice(0, -1), lines.at(-1).split(",").slice(0, fields - 1).join(",") + ","].join("\n");
    return { text, reason: `row ${lines.length - 1} has ${fields} of ${all} fields`, rows: lines.length - 1 };
}

test("a CSV cut inside a row is refused with the row named; cut between two rows it is a shorter file", () => {
    const cut = cutShort();
    assert.throws(() => readCsv(cut.text), { message: cut.reason });
    const lastField = cutShort(1); // every field but the last one is there
    assert.throws(() => readCsv(lastField.text), { message: lastField.reason });
    const whole = cut.text.slice(0, cut.text.lastIndexOf("\n") + 1);
    assert.equal(readCsv(whole).subnets.length, cut.rows - 1);
    assert.equal(join(readJson(JSON_TEXT), readCsv(whole)).inputs, "json");
});

test("amounts sent as strings keep every digit, and unknown keys pass through", () => {
    const data = readJson('{"block": 1, "meta": {"version": "x"}, "sn1": {"tao_in_rao": "18893182474450800001", "new_field": 2}}');
    assert.equal(data.subnets[0].tao_in_rao, "18893182474450800001");
    assert.equal(data.subnets[0].new_field, 2);
    assert.deepEqual(data.meta, { version: "x" });
    assert.equal(readCsv("sn,new_column\n1,2.5\n").subnets[0].new_column, 2.5);
});

test("a backend's groups are read under the page's names, and a group that is missing or odd sets no name", () => {
    const entry = {
        price: 0.5,
        observed: {
            moving_price: 0.25, registered_at: 1000, alpha_protocol: 3, eq_price: 0.125,
            yield_per_day: 0.1, yield_per_week: 0.7, yield_per_4week: 2.8, yield_per_year: 36.5,
        },
        sim: {
            none: {
                7200: { alpha_yield_pct: 11, price_drop_pct: 12 },
                50400: { alpha_yield_pct: 13, price_drop_pct: 14 },
                201600: { alpha_yield_pct: 15, price_drop_pct: 16 },
            },
            root: {
                7200: { alpha_yield_pct: 21, price_drop_pct: 22 },
                50400: { alpha_yield_pct: 23, price_drop_pct: 24 },
                201600: { alpha_yield_pct: 25, price_drop_pct: 26, net_yield_pct: 27 },
            },
            root_miner: {
                7200: { alpha_yield_pct: 31, price_drop_pct: 32 },
                50400: { alpha_yield_pct: 33, price_drop_pct: 34 },
                201600: { alpha_yield_pct: 35, price_drop_pct: 36, est_yield_pct: 37 },
            },
        },
    };
    const data = readJson(JSON.stringify({ block: 1, dereg_next: 7, sn7: entry }));
    const [s] = data.subnets;
    assert.deepEqual(Object.fromEntries(Object.keys(GROUPED).map((name) => [name, s[name]])), {
        moving_price: 0.25, registered_at: 1000, alpha_protocol: 3, eq_price: 0.125,
        yield_per_day: 0.1, yield_per_week: 0.7, yield_per_4week: 2.8, yield_per_year: 36.5,
        price_drop_one_day: 22, price_drop_one_week: 24, price_drop_four_weeks: 26, net_yield_per_4week: 27,
        alpha_yield_none_day: 11, alpha_yield_none_week: 13, alpha_yield_none_four_weeks: 15,
        alpha_yield_root_day: 21, alpha_yield_root_week: 23, alpha_yield_root_four_weeks: 25,
        alpha_yield_root_miner_day: 31, alpha_yield_root_miner_week: 33, alpha_yield_root_miner_four_weeks: 35,
    });
    assert.deepEqual([s.price, s.observed, s.sim], [entry.price, entry.observed, entry.sim]); // the entry's own keys stay
    assert.equal(data.dereg_next, 7); // the subnet next in line for deregistration stands at the top of the file

    // No group, a group that is no object, a horizon that is no object, a key the group lacks: no name is set.
    for (const odd of [{}, { observed: null, sim: "x" }, { observed: 5, sim: { root: { 7200: 5 } } }, { observed: {}, sim: { root: {} } }]) {
        const [bare] = readJson(JSON.stringify({ sn7: { price: 0.5, ...odd } })).subnets;
        assert.deepEqual(Object.keys(GROUPED).filter((name) => name in bare), []);
    }
    // So next to a CSV, a group fills what it holds and leaves the CSV's value where it holds nothing.
    const csv = { subnets: [{ netuid: 7, price: 0.5, yield_per_day: 9, moving_price: 8 }] };
    const half = readJson(JSON.stringify({ sn7: { price: 0.5, observed: { yield_per_day: 0.1 } } }));
    const [joined] = join(half, csv).subnets;
    assert.deepEqual([joined.yield_per_day, joined.moving_price], [0.1, 8]);
});

test("the CSV reader takes quoted fields and CRLF line ends", () => {
    const { subnets } = readCsv('sn,name,price\r\n1,"Alpha, ""the first""",0.5\r\n2,"two\nlines",1\r\n');
    assert.deepEqual(subnets, [
        { netuid: 1, name: 'Alpha, "the first"', price: 0.5 },
        { netuid: 2, name: "two\nlines", price: 1 },
    ]);
});

// ---- load(): the two requests, as the page makes them

const NOW = Date.parse("2026-12-02T04:50:00Z");

/**
 * A stand-in for the page's server: `files` maps a name to { body, etag, source } or { status }. Each request
 * is noted in `seen` with the tag it carried and the status it got.
 */
function server(files, seen = []) {
    const answer = (file, tag) => {
        const headers = { Date: new Date(NOW).toUTCString() };
        if (!file) return new Response(null, { status: 404, headers });
        if (file.status) return new Response("", { status: file.status, headers });
        if (tag === file.etag) return new Response(null, { status: 304, headers });
        return new Response(file.body, {
            headers: { ...headers, "ETag": file.etag, "X-Data-Source": file.source ?? "folder", "Last-Modified": "Wed, 02 Dec 2026 04:48:52 GMT" },
        });
    };
    return async (name, options) => {
        const tag = options.headers["If-None-Match"];
        const response = answer(files[name], tag);
        seen.push({ name, tag, status: response.status });
        return response;
    };
}

const PAIR = {
    "dtaostats.json": { body: JSON_TEXT, etag: '"j1"' },
    "dtaostats.csv": { body: CSV_TEXT, etag: '"c1"' },
};

test("load gives the joined pair, its source and the server's clock", async () => {
    const state = await load({}, server(PAIR));
    assert.equal(state.data.inputs, "json + csv");
    assert.equal(state.data.source, "folder");
    assert.equal(state.now, NOW);
    assert.equal(state.file, state.json);
    assert.deepEqual(state.problems, []);
});

test("an unchanged pair costs two 304s and keeps the data object", async () => {
    const seen = [];
    const first = await load({}, server(PAIR, seen));
    assert.deepEqual(seen.map((request) => [request.tag, request.status]), [[undefined, 200], [undefined, 200]]);
    const second = await load(first, server(PAIR, seen));
    assert.equal(second.data, first.data);
    assert.equal(second.json.text, JSON_TEXT);
    // the second round asked for each file with the tag of the first answer, and got no body back
    const again = Object.fromEntries(seen.slice(2).map((request) => [request.name, [request.tag, request.status]]));
    assert.deepEqual(again, { "dtaostats.json": ['"j1"', 304], "dtaostats.csv": ['"c1"', 304] });
    assert.equal(seen.length, 4);
});

test("a pair caught between two runs keeps the table once, then shows the JSON alone", async () => {
    const first = await load({}, server(PAIR));
    const mixed = server({ ...PAIR, "dtaostats.csv": { body: otherRun(), etag: '"c2"' } });
    const held = await load(first, mixed);
    assert.equal(held.data, first.data);
    assert.equal(held.held, true);
    const shown = await load(held, mixed);
    assert.equal(shown.data.inputs, "json");
    assert.deepEqual(shown.problems, ["the csv is of another run"]);
    const healed = await load(shown, server(PAIR));
    assert.equal(healed.data.inputs, "json + csv");
    assert.deepEqual(healed.problems, []);
});

test("on a first load a pair of two runs shows the JSON alone and says why", async () => {
    const state = await load({}, server({ ...PAIR, "dtaostats.csv": { body: otherRun(), etag: '"c2"' } }));
    assert.equal(state.data.inputs, "json");
    assert.deepEqual(state.problems, ["the csv is of another run"]);
});

test("a missing file is no problem, the other one is shown", async () => {
    const jsonOnly = await load({}, server({ "dtaostats.json": PAIR["dtaostats.json"] }));
    assert.equal(jsonOnly.data.inputs, "json");
    assert.deepEqual(jsonOnly.problems, []);

    const csvOnly = await load({}, server({ "dtaostats.csv": PAIR["dtaostats.csv"] }));
    assert.equal(csvOnly.data.inputs, "csv");
    assert.equal(csvOnly.file, csvOnly.csv);
    assert.equal(csvOnly.data.time, Date.parse("2026-12-02T04:48:52Z") / 1000); // the file's time stands in
    assert.equal((await load(csvOnly, server({ "dtaostats.csv": PAIR["dtaostats.csv"] }))).file.text, CSV_TEXT);
});

test("a broken JSON falls back to the CSV and is named", async () => {
    const state = await load({}, server({ ...PAIR, "dtaostats.json": { body: "<html>", etag: '"j2"' } }));
    assert.equal(state.data.inputs, "csv");
    assert.equal(state.problems.length, 1);
    assert.match(state.problems[0], /^dtaostats\.json unreadable: /);
});

test("a half-written CSV is left out and named, and the JSON is shown alone", async () => {
    const cut = cutShort();
    const state = await load({}, server({ ...PAIR, "dtaostats.csv": { body: cut.text, etag: '"c3"' } }));
    assert.equal(state.data.inputs, "json");
    assert.deepEqual(state.problems, [`dtaostats.csv unreadable: ${cut.reason}`]);
});

test("a CSV from another source than the JSON is not joined, and the reader is told", async () => {
    const state = await load({}, server({ ...PAIR, "dtaostats.csv": { ...PAIR["dtaostats.csv"], source: "sample" } }));
    assert.equal(state.data.inputs, "json");
    assert.deepEqual(state.problems, ["the csv is from another source than the json"]);
});

test("a file the server fails on does not hide the other one", async () => {
    for (const status of [403, 500, 522]) {
        const noCsv = await load({}, server({ ...PAIR, "dtaostats.csv": { status } }));
        assert.equal(noCsv.data.inputs, "json");
        assert.deepEqual(noCsv.problems, [`dtaostats.csv: HTTP ${status}`]);
        const noJson = await load({}, server({ ...PAIR, "dtaostats.json": { status } }));
        assert.equal(noJson.data.inputs, "csv");
        assert.equal(noJson.file, noJson.csv);
        assert.deepEqual(noJson.problems, [`dtaostats.json: HTTP ${status}`]);
    }
});

test("trouble that starts under a good table keeps the table once, then shows what there is and why", async () => {
    const first = await load({}, server(PAIR));
    const failing = server({ ...PAIR, "dtaostats.csv": { status: 500 } });
    const held = await load(first, failing);
    assert.equal(held.data, first.data);
    assert.equal(held.held, true);
    assert.deepEqual(held.problems, []);
    const shown = await load(held, failing);
    assert.equal(shown.data.inputs, "json");
    assert.deepEqual(shown.problems, ["dtaostats.csv: HTTP 500"]);
    assert.equal((await load(shown, failing)).data, shown.data); // nothing new: the same table
    // the trouble goes on in another form, and the JSON moves on: both are shown at once, with no further wait
    const refused = await load(shown, server({ ...PAIR, "dtaostats.csv": { status: 403 } }));
    assert.deepEqual(refused.problems, ["dtaostats.csv: HTTP 403"]);
    const moved = await load(shown, server({ "dtaostats.json": { body: JSON_TEXT, etag: '"j9"' }, "dtaostats.csv": { status: 500 } }));
    assert.notEqual(moved.data, shown.data);
    assert.equal(moved.held, false);
    const healed = await load(moved, server(PAIR));
    assert.equal(healed.data.inputs, "json + csv");
    assert.deepEqual(healed.problems, []);
});

test("load throws when the server cannot be reached or has no usable file, so the page keeps what it shows", async () => {
    const down = server({ "dtaostats.json": { status: 500 }, "dtaostats.csv": { status: 403 } });
    await assert.rejects(load({}, down), { message: "dtaostats.json: HTTP 500; dtaostats.csv: HTTP 403" });
    await assert.rejects(load({}, server({})), { message: "no data file" });
    await assert.rejects(load({}, async () => { throw new TypeError("fetch failed"); }), /fetch failed/);
    // two files that are there and broken: both reasons are said
    const broken = server({ "dtaostats.json": { body: "<html>", etag: '"j2"' }, "dtaostats.csv": { body: "<html>", etag: '"c2"' } });
    await assert.rejects(load({}, broken), /^Error: dtaostats\.json unreadable: .+; dtaostats\.csv unreadable: .+$/);
});

test("a live source that answers with no file the page can read gives the bundled sample on a first load, and says why", async () => {
    const bundled = {
        "sample/dtaostats.json": { body: JSON_TEXT, etag: '"s1"', source: "sample" },
        "sample/dtaostats.csv": { body: CSV_TEXT, etag: '"s2"', source: "sample" },
    };
    // an answer of 200 that is a page of HTML, and one that is empty
    const unusable = { "dtaostats.json": { body: "<html>", etag: '"j2"', source: "live" }, "dtaostats.csv": { body: "", etag: '"c2"', source: "live" } };
    const seen = [];
    const state = await load({}, server({ ...unusable, ...bundled }, seen));
    assert.deepEqual(seen.map((request) => [request.name, request.status]),
        [["dtaostats.json", 200], ["dtaostats.csv", 200], ["sample/dtaostats.json", 200], ["sample/dtaostats.csv", 200]]);
    assert.equal(state.data.source, "sample");
    assert.equal(state.data.inputs, "json + csv");
    assert.equal(state.data.subnets.length, (await load({}, server(PAIR))).data.subnets.length);
    assert.equal(state.problems[0], "the live source sent no file the page can read");
    assert.match(state.problems.slice(1).join("; "), /^dtaostats\.json unreadable: .+; dtaostats\.csv unreadable: .+$/);
    assert.deepEqual(warnings(state, "", NOW).slice(0, 2), ["bundled sample, not live data", state.problems[0]]);
    // so does a lone live file that cannot be read, the other one missing
    const lone = await load({}, server({ "dtaostats.json": unusable["dtaostats.json"], ...bundled }));
    assert.equal(lone.data.source, "sample");
    // one usable live file is enough, as before: no sample
    const half = await load({}, server({ ...unusable, "dtaostats.csv": { body: CSV_TEXT, etag: '"c1"', source: "live" }, ...bundled }));
    assert.equal(half.data.source, "live");
    // under a table on the page the page keeps it, and asks for no sample
    const live = Object.fromEntries(Object.entries(PAIR).map(([name, file]) => [name, { ...file, source: "live" }]));
    const shown = await load({}, server(live));
    const later = [];
    await assert.rejects(load(shown, server({ ...unusable, ...bundled }, later)), /unreadable/);
    assert.deepEqual(later.map((request) => request.name), ["dtaostats.json", "dtaostats.csv"]);
    // the files of a data folder stand alone
    await assert.rejects(load({}, server({ "dtaostats.json": { body: "<html>", etag: '"j3"' }, ...bundled })), /unreadable/);
    // a sample that is not there either: every reason is said
    await assert.rejects(load({}, server(unusable)), /^Error: dtaostats\.json unreadable: .+; dtaostats\.csv unreadable: .+$/);
    // a sample that does not come in time: said in words, as for the two files
    const slow = (name, options) => (name.startsWith("sample/")
        ? new Promise((resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)))
        : server(unusable)(name, options));
    await assert.rejects(load({}, slow, 20), { message: "no answer in 0.02 s" });
});

// The test's own limit catches a request that waits longer than the limit load() was given.
test("a server that does not answer is given up on at the time limit, and the reason is said", { timeout: 5000 }, async () => {
    // a request that ends only when its time limit does; one without a limit ends at once, with another reason
    const silent = (name, options) => new Promise((resolve, reject) => {
        if (!options.signal) reject(new Error(`${name} is asked for with no time limit`));
        else options.signal.addEventListener("abort", () => reject(options.signal.reason));
    });
    const LIMIT_MS = 20;
    const reason = { message: `no answer in ${LIMIT_MS / 1000} s` };
    await assert.rejects(load({}, silent, LIMIT_MS), reason);
    // one file that comes does not help: the round is over when the limit is, for either file
    for (const quiet of Object.keys(PAIR)) {
        const half = (name, options) => (name === quiet ? silent(name, options) : server(PAIR)(name, options));
        await assert.rejects(load({}, half, LIMIT_MS), reason);
    }
    // a failure of another kind keeps its own words
    await assert.rejects(load({}, async () => { throw new TypeError("fetch failed"); }, LIMIT_MS), { message: "fetch failed" });
});
