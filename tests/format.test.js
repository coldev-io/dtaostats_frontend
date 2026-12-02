// The number and date formats must give the text dtaostats.io gives: Python's "%.Nf" and the output of `date --utc`.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fixed, utcDate, whole } from "../site/js/format.js";

// [value, decimals, the text of Python's "%.*f" % (decimals, value)], written by Python.
const CASES = JSON.parse(readFileSync(new URL("./fixtures/python-formats.json", import.meta.url), "utf8"));

test("fixed() prints every case as Python does", () => {
    const wrong = CASES.filter(([value, decimals, text]) => fixed(value, decimals) !== text)
        .map(([value, decimals, text]) => ({ value, decimals, python: text, ours: fixed(value, decimals) }));
    assert.deepEqual(wrong.slice(0, 5), []);
});

test("the cases hold what toFixed() alone gets wrong: exact halves and negative zero", () => {
    const differs = CASES.filter(([value, decimals, text]) => value.toFixed(decimals) !== text);
    assert.ok(differs.some(([value]) => Object.is(value, -0)));
    assert.ok(differs.some(([value, decimals]) => value === 0.125 && decimals === 2)); // Python: 0.12, toFixed: 0.13
    assert.ok(differs.length > 100);
});

test("a width pads on the left and never cuts", () => {
    assert.equal(fixed(1.5, 1, 6), "   1.5");
    assert.equal(fixed(-0.04, 1, 5), " -0.0");
    assert.equal(fixed(123456.7, 1, 4), "123456.7");
    assert.equal(whole(7, 3), "  7");
    assert.equal(whole(130, 3), "130");
});

test("utcDate() prints a time as `date --utc` does", () => {
    // the right-hand sides are the output of GNU date for these seconds
    assert.equal(utcDate(0), "Thu Jan  1 12:00:00 AM UTC 1970");
    assert.equal(utcDate(1796186923.8806996), "Wed Dec  2 04:48:43 AM UTC 2026");
    assert.equal(utcDate(1796212800), "Wed Dec  2 12:00:00 PM UTC 2026");
    assert.equal(utcDate(1796216709), "Wed Dec  2 01:05:09 PM UTC 2026");
    assert.equal(utcDate(1798675199), "Wed Dec 30 11:59:59 PM UTC 2026");
    assert.equal(utcDate(1798675200), "Thu Dec 31 12:00:00 AM UTC 2026");
    assert.equal(utcDate(1785715200), "Mon Aug  3 12:00:00 AM UTC 2026");
    assert.equal(utcDate(1771977600), "Wed Feb 25 12:00:00 AM UTC 2026");
});
