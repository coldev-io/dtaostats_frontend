// Each formula of derive.js that fills in for a number a file lacks, against the number dtaostats.io's other file
// (or another column of the same file) carries for it: on every subnet of the sample, and at the precision of the
// files, which the few decimals of a cell cannot show.

import assert from "node:assert/strict";
import { test } from "node:test";
import { alphaRatio, burnedRatio, eqPrice, liqRatio, lowRatio, minerBurn, tradingPrice } from "../site/js/derive.js";
import { FROM_CSV, FROM_JSON } from "./sample.js";

const csvRows = new Map(FROM_CSV.subnets.map((s) => [s.netuid, s]));
/** Every subnet of the sample as [its entry of the JSON, its row of the CSV]. */
const BOTH = FROM_JSON.subnets.map((s) => [s, csvRows.get(s.netuid)]);
/** A subnet with these fields only, so that a formula cannot take the value a file already carries. */
const only = (s, ...names) => Object.fromEntries(names.map((name) => [name, s[name]]));

test("a price or ratio worked out from one file is the other file's number, to the last digits", () => {
    assert.equal(BOTH.length, FROM_CSV.subnets.length);
    for (const [json, csv] of BOTH) {
        const sn = `sn${json.netuid}`;
        // the CSV has the pool price and the pool weight; two roundings of a division are all that may differ
        const price = tradingPrice(only(csv, "price", "w2"));
        assert.ok(Math.abs(price - json.trading_price) <= 1e-12 * json.trading_price, `${sn}: ${price} for ${json.trading_price}`);
        assert.equal(eqPrice(only(json, "tao_in", "alpha_in", "alpha_held")), csv.eq_price, sn);
        assert.equal(alphaRatio(only(json, "alpha_in", "alpha_held")), json.alpha_ratio, sn);
        assert.equal(alphaRatio(only(csv, "alpha_in", "alpha_held")), csv.alpha_ratio, sn);
    }
    // the pool weight is not one half on every subnet, so the price formula is more than the pool price
    assert.ok(BOTH.some(([json, csv]) => csv.price !== json.trading_price));
    assert.ok(BOTH.some(([json, csv]) => csv.price === json.trading_price));
});

test("a percentage worked out from its parts is the file's own column, which has four decimals", () => {
    const HALF = 0.00005 * 1.001; // half a step of the last decimal, and room for the float
    const fits = (value, carried, what) => assert.ok(Math.abs(value - carried) <= HALF, `${what}: ${value} for ${carried}`);
    for (const [json, csv] of BOTH) {
        const sn = `sn${json.netuid}`;
        fits(lowRatio(json), csv["low_price/price%"], `low% of ${sn}`);
        fits(liqRatio(json), csv["liq_price/price%"], `liq% of ${sn}`);
        fits(burnedRatio(json), csv["alpha_burned%"], `burned% of ${sn}`);
        fits(minerBurn(only(json, "burnpct")), csv.miner_burn, `burn% of ${sn}`);
    }
});
