// The README, held to the repo: each number it states is counted here from the files it describes, its settings
// are the ones of docker-compose.yml, its quotes are the page's tooltips, and its tree names the files that are there.

import assert from "node:assert/strict";
import { existsSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import { CELLS, COLUMNS, DEFAULT_SORT, FALLBACK_SORTS, NBSP, SORTS } from "../site/js/columns.js";
import { ageDays } from "../site/js/derive.js";
import { GROUPED } from "../site/js/load.js";
import { STALE_SECONDS } from "../site/js/status.js";
import { FROM_JSON, M_PRICE_PAGES, PAGE, PAIR, read } from "./sample.js";

const ROOT = new URL("../", import.meta.url);
const README = read("../README.md");
const FLAT = README.replace(/\s+/g, " "); // a statement may run over the end of a line
const plain = (text) => String(text).replace(/[,_]/g, "");

/** Each place where the README states what `pattern` captures must give `expected`, and there is such a place. */
function states(pattern, expected) {
    const found = [...FLAT.matchAll(pattern)].map((match) => plain(match[1]));
    assert.ok(found.length > 0, `the README does not state ${pattern}`);
    for (const value of found) assert.equal(value, plain(expected), String(pattern));
}

/** What `pattern` captures in a file of the repo; the same value wherever it stands there. */
function inFile(path, pattern) {
    const found = new Set([...read(path).matchAll(pattern)].map((match) => plain(match[1])));
    assert.equal(found.size, 1, `${path} ${pattern}`);
    return [...found][0];
}

/** The files below a folder of the repo, as paths from its root. */
const files = (folder) =>
    readdirSync(new URL(folder, ROOT), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? files(`${folder}${entry.name}/`) : [folder + entry.name],
    );

test("the README's counts of columns, pages, rows and fixture values are the repo's", () => {
    states(/\b(\d+) columns\b/g, SORTS.size); // a column of the site is a header link with its two pages
    states(/\b(\d+) page names\b/g, 2 * SORTS.size);
    states(/\bAll (\d+) names\b/g, 2 * SORTS.size);
    states(/\b(\d+) sort pages\b/g, Object.keys(PAGE.pages).length);
    // every served page is compared line by line, the m.price pages among them (table.test.js)
    assert.ok(M_PRICE_PAGES.every((name) => name in PAGE.pages));
    states(/\ball (\d+) rows come out byte for byte\b/g, PAGE.rows.length);
    // the m.price pages leave out the subnets with immunity left: both show as many rows, fewer than all
    const mPriceRows = new Set(M_PRICE_PAGES.map((name) => PAGE.pages[name].order.length));
    assert.ok(mPriceRows.size === 1 && [...mPriceRows][0] < PAGE.rows.length);
    states(/\b(\d+) rows on the two `m\.price` pages\b/g, [...mPriceRows][0]);
    states(/\b(\d+) rows with their\b/g, PAGE.rows.length);
    states(/\brows with their (\d+) cells\b/g, CELLS.length);
    assert.ok(PAGE.rows.every((row) => row.cells.length === CELLS.length));
    states(/\b([\d,]+) numbers with the text\b/g, JSON.parse(read("./fixtures/python-formats.json")).length);
    states(/\b(\d+) small scripts\b/g, files("site/js/").length);
    states(/\bblock (?:is )?([\d,]{5,})/g, FROM_JSON.block);
    assert.equal(PAGE.block, FROM_JSON.block);
    states(/\bas served on (\d{4}-\d{2}-\d{2})\b/g, /\d{4}-\d{2}-\d{2}/.exec(PAGE.source)[0]);
    // where a backend's JSON carries the two values no file of today has: the names the page reads, in the schema
    const schema = JSON.parse(read("../schema/dtaostats.schema.json"));
    const [moving, dereg] = /\(`schema\/`: `([^`]+)`, `([^`]+)`\)/.exec(FLAT)?.slice(1) ?? [];
    assert.equal(moving, GROUPED.moving_price);
    assert.ok(moving.startsWith("observed.") && moving.slice("observed.".length) in schema.$defs.observed.properties, moving);
    assert.ok(dereg in schema.properties && dereg === "dereg_next", dereg);
    assert.ok(read("../site/js/columns.js").includes(`data.${dereg} === s.netuid`));
    // the values the tests take from the site's page are named, and the claim kept to what the page draws
    assert.ok(FLAT.includes("`m.price`, the `dereg` word and the order of rows of equal `m.price` are in no file "
        + "today: the tests take them from the site's page, all else from the files"));
    // what the tests do not compare is named, with its reasons in Known limits
    assert.ok(FLAT.includes("the date line and the line under the rows differ (see Known limits)"));
    assert.ok(FLAT.includes("The date line shows the JSON's `time`") && FLAT.includes("the line under the rows ends at the locked share"));
});

test("the README's counts of tests are the tests there are", () => {
    const count = (folder) =>
        readdirSync(new URL(folder, ROOT))
            .filter((name) => name.endsWith(".test.js"))
            .reduce((sum, name) => sum + read(`../${folder}${name}`).match(/^test\(/gm).length, 0);
    states(/\b(\d+) unit tests\b/g, count("tests/"));
    states(/\b(\d+) smoke tests\b/g, count("tests/smoke/"));
});

test("the README's versions, times and constants are the ones in the files", () => {
    states(/\bnginx (\d+\.\d+\.\d+) on port\b/g, inFile("../Dockerfile", /^FROM nginx:(\d+\.\d+\.\d+)-/gm));
    states(/\bnginx (\d+\.\d+) for the site\b/g, inFile("../Dockerfile", /^FROM nginx:(\d+\.\d+)\./gm));
    states(/\bnode (\d+) for the tests\b/g, inFile("../docker-compose.yml", /^ +image: node:(\d+)\./gm));
    states(/\bon port (\d+)\b/g, inFile("../Dockerfile", /^EXPOSE (\d+)$/gm));
    states(/\blocalhost:(\d+)\b/g, inFile("../docker-compose.yml", /\$\{PORT:-(\d+)\}/g));
    states(/\bCourier at ([\d.]+)pt\b/g, inFile("../site/style.css", /^ +font: ([\d.]+)pt Courier/gm));
    states(/\bolder than (\d+) minutes\b/g, STALE_SECONDS / 60);
    // "in reverse video": the warning has the two colours of the page, changed over, and no colour of its own
    const css = read("../site/style.css");
    const rule = (selector) => new RegExp(`^${selector} \\{\\n([^}]*)\\}`, "m").exec(css)[1];
    const ink = /^ +color: (\S+);$/m.exec(rule("body"))[1];
    const paper = /^ +background: (\S+);$/m.exec(rule("html"))[1];
    assert.equal(rule("\\.problem"), `    background: ${ink};\n    color: ${paper};\n`);
    assert.ok(FLAT.includes("in reverse video") && !/\bin red\b/.test(FLAT));
    states(/\bup to (\d+) seconds for a connection\b/g, inFile("../nginx/site.conf.template", /^ +(?:resolver|proxy_connect)_timeout (\d+)s;/gm));
    states(/\band (\d+) for the answer\b/g, inFile("../nginx/site.conf.template", /^ +proxy_(?:send|read)_timeout (\d+)s;/gm));
    // the answers of a failing source on which the server uses its last copy of the file
    const stale = inFile("../nginx/site.conf.template", /^ +proxy_cache_use_stale ([^;]+);/gm).split(" ");
    const kept = stale.filter((kind) => /^http\d+$/.test(kind)).map((kind) => kind.slice(4)); // "http_403" without its "_"
    assert.ok(kept.length > 1);
    states(/\bor answers ([\d, or]+)\. A redirect\b/g, `${kept.slice(0, -1).join(" ")} or ${kept.at(-1)}`);
    // the mode a backend is asked to give its files is the one the smoke test shows the server can read
    states(/\(mode (\d+)\)/g, inFile("./smoke/server.test.js", /\bchmodSync\([^)]+, 0o(\d+)\)/g).padStart(4, "0"));
    // "keeps each file a minute" is the life of the server's copy, "once a minute" the page's refresh
    assert.ok(FLAT.includes("keeps each file a minute") && FLAT.includes("once a minute"));
    // and the source's X-Accel-Expires can change that life: nginx reads it, as no proxy_ignore_headers names it
    assert.ok(FLAT.includes("unless its `X-Accel-Expires` says otherwise"));
    const ignored = inFile("../nginx/site.conf.template", /^ +proxy_ignore_headers ([^;]+);/gm).split(" ");
    assert.ok(ignored.includes("Cache-Control") && !ignored.includes("X-Accel-Expires"), ignored.join(" "));
    assert.equal(inFile("../nginx/site.conf.template", /^ +proxy_cache_valid 200 (\d+)s;/gm), "60");
    assert.equal(inFile("../site/js/main.js", /^const REFRESH_MS = (\S+);/gm), "60000");
    const constant = (name) => inFile("../site/js/derive.js", new RegExp(`^const ${name} = ([\\d.]+);`, "gm"));
    states(/\b(\d+) seconds a block\b/g, constant("BLOCK_SECONDS"));
    // the block of the page's timer, for its refresh of a data folder, is that block
    const blockMs = Number(inFile("../site/js/main.js", /^const BLOCK_MS = (\S+);/gm));
    assert.equal(blockMs, 1000 * Number(constant("BLOCK_SECONDS")));
    states(/\bonce a block \(every (\d+) s\)/g, blockMs / 1000);
    states(/\b(\d+) days of immunity\b/g, constant("IMMUNITY_DAYS"));
    states(/\b(\d+) days until a subnet\b/g, constant("TAKEOVER_DAYS"));
    states(/\bthe ([\d.]+) that links\b/g, constant("MINER_SHARE"));
    // The takeover limit is not in the files. The "+" marks of the site's page bound it: it lies above the age
    // of the oldest marked row and not above the age of the youngest row without a mark.
    const age = new Map(PAIR.subnets.map((s) => [s.netuid, ageDays(s, PAIR)]));
    // (the site writes the blanks of a mark as no-break spaces)
    const ages = (mark) => PAGE.rows.filter((row) => row.cells[1].replaceAll(NBSP, " ") === mark).map((row) => age.get(row.netuid));
    assert.ok(ages("+ ").length > 0 && ages("  ").length > 0);
    states(/\bany limit from (\d+) to\b/g, Math.floor(Math.max(...ages("+ "))) + 1);
    states(/\bany limit from \d+ to (\d+) days\b/g, Math.floor(Math.min(...ages("  "))));
    assert.ok(Number(constant("TAKEOVER_DAYS")) > Math.max(...ages("+ ")) && Number(constant("TAKEOVER_DAYS")) <= Math.min(...ages("  ")));
    const packages = JSON.parse(read("../package.json"));
    states(/\b(\d+) direct and\b/g, Object.keys({ ...packages.dependencies, ...packages.devDependencies }).length);
    states(/\band (\d+) transitive\b/g, Number(existsSync(new URL("package-lock.json", ROOT)) || existsSync(new URL("node_modules", ROOT))));
});

test("the README's settings and their defaults are the ones of docker-compose.yml and .env.example", () => {
    const pairs = (text, pattern) => Object.fromEntries([...text.matchAll(pattern)].map((match) => [match[1], match[2]]));
    const compose = pairs(read("../docker-compose.yml"), /\$\{([A-Z_]+):?-([^}]*)\}/g);
    assert.ok(Object.keys(compose).length > 0);
    assert.deepEqual(pairs(README, /^\| `([A-Z_]+)` \| `([^`]*)` \|/gm), compose);
    assert.deepEqual(pairs(read("../.env.example"), /^([A-Z_]+)=(.*)$/gm), compose);
});

test("the README's sell scenarios are quoted from the tooltips the page shows", () => {
    const rows = README.split("\n").filter((line) => /^ *\| .*\| `(none|root|root_miner)`: /.test(line));
    assert.deepEqual(rows.map((line) => /`(\w+)`: /.exec(line)[1]), ["none", "root", "root_miner"]);
    const titles = COLUMNS.flatMap((column) => column.head).map((part) => part.title ?? "");
    for (const line of rows) {
        const quote = /"([^"]+)"/.exec(line)[1];
        assert.ok(titles.some((title) => title.includes(quote)), quote);
    }
});

test("the README's tree and picture name files that are there, and the tree leaves out none of the site, the server and the first level", () => {
    const tree = /^## Layout\n+```\n([^`]+)\n```$/m.exec(README)[1];
    const listed = tree.split("\n").flatMap((line) => line.split(/ {2,}/)[0].split(", "));
    const linked = [...README.matchAll(/\]\(([^):]+)\)/g)].map((match) => match[1]);
    assert.ok(linked.length > 0);
    for (const path of [...listed, ...linked]) assert.ok(existsSync(new URL(path, ROOT)), `${path} is in the README and not in the repo`);
    // a hidden file of the first level is named only if it belongs to the repo: a local .env does not
    const firstLevel = readdirSync(ROOT, { withFileTypes: true })
        .filter((entry) => !entry.name.startsWith(".") && entry.name !== "README.md")
        .map((entry) => entry.name + (entry.isDirectory() ? "/" : ""));
    for (const path of [...files("site/"), ...files("nginx/"), ...firstLevel]) {
        const named = path.endsWith("/") ? listed.some((name) => name.startsWith(path)) : listed.includes(path);
        assert.ok(named, `${path} is in the repo and not in the README's tree`);
    }
    for (const path of linked.filter((name) => name.endsWith(".png"))) {
        assert.equal(read(`../${path}`).slice(1, 4), "PNG");
        assert.ok(statSync(new URL(path, ROOT)).size < 400_000, `${path} is a large picture`);
    }
});

test("the README's log lines have the form the server's files give them, and its list of a line's parts is in their order", () => {
    const block = /^## Logs\n[\s\S]+?\n```\n([^`]+)\n```$/m.exec(README)[1].split("\n");
    const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // A request line: the server's log format, each variable as the kind of text nginx writes for it, with the
    // README's word for it.
    const PARTS = {
        time_iso8601: ["\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\+00:00", "time"],
        status: ["\\d{3}", "status"],
        request_method: ["[A-Z]+", "method"],
        request_uri: ["/\\S*", "path"],
        body_bytes_sent: ["\\d+", "bytes sent"],
        request_time: ["\\d+\\.\\d{3}", "seconds"],
        source: ["(?:folder|live|sample)?", "its source"],
        upstream_cache_status: ["(?:MISS|EXPIRED|REVALIDATED|HIT|STALE)?", "what the server did about the live source"],
    };
    const format = /^log_format line '([^']+)';$/m.exec(read("../nginx/site.conf.template"))[1];
    const pieces = format.split(/\$\{?(\w+)\}?/); // text, name, text, name, ..., text
    const names = pieces.filter((piece, i) => i % 2 === 1);
    for (const name of names) assert.ok(name in PARTS, `${name}: a log variable this test does not know`);
    const request = new RegExp("^" + pieces.map((piece, i) => (i % 2 ? PARTS[piece][0] : literal(piece))).join("") + "$");

    // The start line: what the start script prints. Where it puts a plain value ($version, an address) stands
    // one word; where it puts a value with a default (${files:-nothing}) may stand several.
    const script = read("../nginx/start-line.sh");
    const echo = /^echo "([^"]+)"$/m.exec(script)[1];
    const others = [...script.matchAll(/^ +other="([^"]+)"$/gm)].map((match) => match[1]);
    assert.ok(echo.includes("$other") && others.length > 0);
    const value = (name) => (name.startsWith("${") ? ".+" : "\\S+");
    const wild = (template) => template.split(/(\$\{[^}]+\}|\$\w+)/).map((part, i) => (i % 2 ? value(part) : literal(part))).join("");
    const starts = others.map((other) => new RegExp("^" + wild(echo.replace("$other", () => other)) + "$"));

    // every line of the README's example is one of the two, or a line of nginx itself
    const own = /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d \[(?:error|warn)\] /;
    const kinds = block.map((line) => (starts.some((start) => start.test(line)) ? "start" : request.test(line) ? "request" : own.test(line) ? "nginx" : line));
    assert.equal(kinds[0], "start");
    assert.deepEqual([...new Set(kinds)].sort(), ["nginx", "request", "start"]);

    const sentence = /A request line is: (.+?)\. Health checks/.exec(FLAT)[1];
    const places = names.map((name) => sentence.indexOf(PARTS[name][1]));
    assert.deepEqual(places, [...places].sort((a, b) => a - b), sentence);
    assert.ok(!places.includes(-1) && new Set(places).size === names.length, sentence);
    for (const word of PARTS.source[0].match(/[a-z]+/g)) assert.ok(sentence.includes(`\`${word}\``), word);
    for (const word of PARTS.upstream_cache_status[0].match(/[A-Z]+/g)) assert.ok(sentence.includes(`\`${word}\``), word);
});

// What the subnet's owners wrote about the look, in their channel on 2026-12-02, as it was passed on to the builders.
const OWNERS_WORDS = "Does not have to be exactly the same. Fixed width font and color scheme should stay. Should still look and feel like you bumped into a terminal session someone left open on a vt100 terminal. Anti-polished. People come for the numbers not the design.";

test("the README quotes the owners' words on the look whole and in their order, with their day and place, and answers each sentence", () => {
    const table = /^## The brief\n((?:\|[^\n]*\n)+)/m.exec(README)[1].trim().split("\n");
    assert.equal(table[0].split(" | ")[0], "| the owners' message in the SN72 channel, 2026-12-02");
    const rows = table.slice(2).map((line) => /^\| "([^"]+)" \| (\S.+) \|$/.exec(line));
    assert.ok(rows.length > 0 && rows.every(Boolean));
    assert.equal(rows.map((row) => row[1]).join(" "), OWNERS_WORDS);
});

test("the README names the order of the first page while a backend's file has no estimate yet as the page takes it", () => {
    const words = /Until a backend's file has its first `([^`]+)`, the first page is sorted by `([^`]+)`, or by `([^`]+)` without that\./.exec(FLAT);
    assert.ok(words, "the README does not say the first page's order without an estimate");
    // a link of the header may hold several column names: the four yields share one, which sorts by the last, APY
    const named = (sort, word) => SORTS.get(sort.id).text.split(/ {2,}/).at(-1) === word;
    const [first, ...then] = words.slice(1);
    assert.ok(named(DEFAULT_SORT, first), first);
    assert.equal(then.length, FALLBACK_SORTS.length);
    FALLBACK_SORTS.forEach((sort, at) => assert.ok(named(sort, then[at]), then[at]));
});
