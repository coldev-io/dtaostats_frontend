// No test of this repo can reach another server. The unit tests run in a container without a network. The smoke
// test runs on a network with no way out, and its server is given the stand-in as its source, not the live one.
// These tests hold compose.yaml and the test files to that.

import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { read } from "./sample.js";

const LIVE = "https://dtaostats.io";
const COMPOSE = read("../compose.yaml").split("\n").filter((line) => !line.trimStart().startsWith("#"));

/** The lines under `name:` at this depth of compose.yaml, up to the next line that is no deeper. */
function under(name, depth) {
    const start = COMPOSE.indexOf(" ".repeat(depth) + name + ":");
    assert.notEqual(start, -1, name);
    const deeper = new RegExp(`^ {${depth + 1},}\\S`);
    const rest = COMPOSE.slice(start + 1);
    const end = rest.findIndex((line) => line.trim() !== "" && !deeper.test(line));
    return rest.slice(0, end === -1 ? undefined : end).map((line) => line + "\n").join("");
}
const service = (name) => under(name, 2);

test("the unit tests run in a container without a network, and no test file asks for one", () => {
    const unit = service("test");
    assert.match(unit, /^    network_mode: none$/m);
    assert.doesNotMatch(unit, /^    (networks|ports|environment):/m);
    assert.match(unit, /^    command: \["node", "--test", "tests\/\*\.test\.js"\]$/m);

    const files = readdirSync(new URL("./", import.meta.url)).filter((name) => name.endsWith(".js"));
    assert.ok(files.includes("load.test.js") && files.includes("sample.js"));
    for (const name of files) {
        const text = read(`./${name}`);
        // no module that opens a connection, no call of the real fetch, and the loader never without a stand-in
        assert.doesNotMatch(text, /from "node:(http|https|http2|net|tls|dns|dgram)"/, name);
        assert.doesNotMatch(text, /\bfetch\(/, name);
        assert.doesNotMatch(text, /\bload\((\{\}|\w+)\)/, name);
    }
});

test("the smoke test's network has no way out, and its server reads the stand-in, not the live source", () => {
    assert.match(under("networks", 0), /^  smoke:\n    internal: true$/m);
    for (const name of ["web-test", "smoke"]) {
        const lines = service(name);
        assert.match(lines, /^    networks:\n      - smoke\n(?!      - )/m, name);
        assert.doesNotMatch(lines, /^    (network_mode|ports):/m, name);
        assert.ok(!lines.includes(LIVE), name);
    }
    assert.match(service("web-test"), /^    environment:\n      DATA_URL: http:\/\/smoke:9000\n(?!      )/m);
    // the live source is the default of the one service a person starts, and of nothing else
    assert.equal(COMPOSE.join("\n").split(LIVE).length - 1, 1);
    assert.match(service("web"), /^      DATA_URL: "\$\{DATA_URL-https:\/\/dtaostats\.io\}"$/m);

    // the smoke test asks its own server only, and is itself the source on the port that server is given
    const smoke = read("./smoke/server.test.js");
    const hosts = [...smoke.matchAll(/\bhost: "([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(hosts)], ["web-test"]);
    assert.match(smoke, /server\.listen\(9000, /);
    assert.doesNotMatch(smoke, /\bfetch\(|from "node:(https|http2|net|tls|dns|dgram)"/);
});
