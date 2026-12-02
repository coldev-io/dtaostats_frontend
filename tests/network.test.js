// No test of this repo can reach another server. The unit tests run in a container without a network. The smoke
// test runs on a network with no way out, and its server is given the stand-in as its source, not the live one.
// The address of the live source is a default in one place, docker-compose.yml: the image and the page hold none.
// These tests hold docker-compose.yml, the image's files and the test files to that.

import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { read } from "./sample.js";

const LIVE = "https://dtaostats.io";
const COMPOSE = read("../docker-compose.yml").split("\n").filter((line) => !line.trimStart().startsWith("#"));

/** The lines under `name:` at this depth of docker-compose.yml, up to the next line that is no deeper. */
function under(name, depth) {
    const start = COMPOSE.indexOf(" ".repeat(depth) + name + ":");
    assert.notEqual(start, -1, name);
    const deeper = new RegExp(`^ {${depth + 1},}\\S`);
    const rest = COMPOSE.slice(start + 1);
    const end = rest.findIndex((line) => line.trim() !== "" && !deeper.test(line));
    return rest.slice(0, end === -1 ? undefined : end).map((line) => line + "\n").join("");
}
const service = (name) => under(name, 2);

/** The files below a folder of the repo, as paths from its root. */
const below = (folder) =>
    readdirSync(new URL(`../${folder}`, import.meta.url), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? below(`${folder}${entry.name}/`) : [folder + entry.name],
    );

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
    // every service of the smoke test, as docker-compose.yml lists them
    const names = [...under("services", 0).matchAll(/^  ([\w-]+):$/gm)].map((match) => match[1]);
    const smokes = names.filter((name) => /^    profiles: \["smoke"\]$/m.test(service(name)));
    for (const name of ["web-test", "web-alone", "smoke"]) assert.ok(smokes.includes(name), name);
    assert.ok(!smokes.includes("web") && !smokes.includes("test"));
    for (const name of smokes) {
        const lines = service(name);
        assert.match(lines, /^    networks:\n      - smoke\n(?!      - )/m, name);
        assert.doesNotMatch(lines, /^    (network_mode|ports):/m, name);
        assert.ok(!lines.includes(LIVE), name);
    }
    assert.match(service("web-test"), /^    environment:\n      DATA_URL: http:\/\/smoke:9000\n(?!      )/m);
    // the server "as it comes" is given no setting and no folder, here or in what the three servers share
    assert.doesNotMatch(service("web-alone"), /^    (environment|env_file|volumes):/m);
    assert.doesNotMatch(COMPOSE.join("\n"), /^  (environment|env_file|volumes):/m);

    // the smoke tests ask their own two servers only, and one of them is itself the source on the port web-test is given
    const tests = below("tests/smoke/").map((path) => read(`../${path}`));
    assert.ok(tests.length > 1);
    const hosts = tests.flatMap((text) => [...text.matchAll(/\bhost: "([^"]+)"/g)].map((match) => match[1]));
    assert.deepEqual([...new Set(hosts)].sort(), ["web-alone", "web-test"]);
    assert.match(read("./smoke/server.test.js"), /server\.listen\(9000, /);
    for (const text of tests) assert.doesNotMatch(text, /\bfetch\(|from "node:(https|http2|net|tls|dns|dgram)"/);
});

test("the live source is a default in one place, and what goes into the image names no server to read from", () => {
    // the one place is the web service of docker-compose.yml; .env.example shows that line, and the README names the place
    assert.equal(COMPOSE.join("\n").split(LIVE).length - 1, 1);
    assert.match(service("web"), /^      DATA_URL: "\$\{DATA_URL-https:\/\/dtaostats\.io\}"$/m);
    assert.deepEqual(read("../.env.example").match(/^DATA_URL=.*$/gm), [`DATA_URL=${LIVE}`]);
    assert.ok(read("../README.md").replace(/\s+/g, " ").includes("the default of `DATA_URL` in `docker-compose.yml`"));

    const image = ["Dockerfile", ...below("nginx/"), ...below("site/")];
    assert.ok(image.includes("nginx/data-source.envsh") && image.includes("site/js/load.js"));
    const addresses = image.flatMap((path) => read(`../${path}`).match(/https?:\/\/[A-Za-z0-9.-]+/g) ?? []);
    // the one address in there is a link for the reader, on the price cell as on dtaostats.io: nothing is read from it
    assert.deepEqual([...new Set(addresses)], ["https://taostats.io"]);
    assert.doesNotMatch(read("../Dockerfile"), /DATA_URL\s*=/);
    // the start script gives an empty address no value of its own, and the page asks its own server for two names
    assert.match(read("../nginx/data-source.envsh"), /^DATA_URL=\$\{DATA_URL:-\}$/m);
    assert.deepEqual(read("../site/js/load.js").match(/(?<![.\w])get\("[^"]+"/g), ['get("dtaostats.json"', 'get("dtaostats.csv"']);
});
