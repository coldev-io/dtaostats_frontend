// What the tests share: the bundled sample files, read as the page reads them, and dtaostats.io's own page of the
// same run (fixtures/page.json: its rows cut into their 28 cells, and the order of its sort pages).

import { readFileSync, readdirSync } from "node:fs";
import { join, readCsv, readJson } from "../site/js/load.js";

export const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
export const PAGE = JSON.parse(read("./fixtures/page.json"));
export const FROM_JSON = readJson(read("../sample/dtaostats.json"));
export const FROM_CSV = readCsv(read("../sample/dtaostats.csv"));
export const PAIR = join(FROM_JSON, FROM_CSV);
/** The two sort pages whose order needs moving prices, which today's files lack. */
export const M_PRICE_PAGES = ["mpriced.html", "mpriceu.html"];

/** The page's line under the table, and the amount per block that stands in it after `words`. */
export const PAGE_LINE = PAGE.lines.find((text) => text.startsWith("block #"));
export const perBlock = (words) => Number(new RegExp(`${words} ([0-9.]+) τ/block`).exec(PAGE_LINE)[1]);

/**
 * The sample pair as ONE file in a backend's layout: what the CSV alone has stands in the groups of each entry,
 * and what no file of today has comes from the page: the moving prices, the subnet next in line, and the two
 * amounts per block that a backend's file has a place for.
 */
export function backendJson() {
    const doc = JSON.parse(read("../sample/dtaostats.json"));
    const page = new Map(PAGE.rows.map((row) => [row.netuid, row]));
    const horizon = (price_drop_pct, more) => ({ alpha_yield_pct: 0, price_drop_pct, ...more });
    doc.dereg_next = PAGE.rows.find((row) => row.dereg === "now").netuid;
    doc.block_emission = perBlock("emission");
    doc.totals = { root_sell_tao_per_block: perBlock("root selling") };
    for (const s of FROM_CSV.subnets) {
        doc[`sn${s.netuid}`].observed = {
            moving_price: Number(page.get(s.netuid).m_price) / 1000,
            registered_at: s.registered_at,
            alpha_protocol: s.alpha_protocol,
            eq_price: s.eq_price,
            yield_per_day: s.yield_per_day,
            yield_per_week: s.yield_per_week,
            yield_per_4week: s.yield_per_4week,
            yield_per_year: s.yield_per_year,
        };
        doc[`sn${s.netuid}`].sim = {
            root: {
                7200: horizon(s.price_drop_one_day),
                50400: horizon(s.price_drop_one_week),
                201600: horizon(s.price_drop_four_weeks, { net_yield_pct: s.net_yield_per_4week }),
            },
        };
    }
    return JSON.stringify(doc);
}

/**
 * Moving prices that order as the site's do. The page prints a moving price with three decimals and sorts by all
 * of them, so two rows can show the same price in an order the shown digits cannot give. Here each row gets its
 * place on the site's first m.price page as a part of its price that is too small to print.
 */
export function withSiteOrderOfMovingPrices(data, page = PAGE) {
    // the second of the two pages is the first one read from its end; a capture may hold either
    const [first, second] = M_PRICE_PAGES.map((name) => page.pages[name]?.order);
    const place = new Map((first ?? [...(second ?? [])].reverse()).map((netuid, at) => [netuid, at]));
    return { ...data, subnets: data.subnets.map((s) => ({ ...s, moving_price: s.moving_price + (place.get(s.netuid) ?? 0) * 1e-12 })) };
}

/** The data with the two values no file of today has, taken from the page: what a backend JSON will carry. */
export function withPageOnlyValues(data, page = PAGE) {
    const rows = new Map(page.rows.map((row) => [row.netuid, row]));
    return {
        ...data,
        dereg_next: page.rows.find((row) => row.dereg === "now")?.netuid,
        subnets: data.subnets.map((s) => ({ ...s, moving_price: Number(rows.get(s.netuid).m_price) / 1000 })),
    };
}

/**
 * Captures of the site at other blocks than the sample's, one folder each: the page in parts, as fixtures/page.json
 * has the sample's, and the two files the site served for the same block.
 */
export const BLOCKS = readdirSync(new URL("./fixtures/", import.meta.url))
    .filter((name) => name.startsWith("block-"))
    .sort()
    .map((name) => ({
        name,
        page: JSON.parse(read(`./fixtures/${name}/page.json`)),
        pair: join(readJson(read(`./fixtures/${name}/dtaostats.json`)), readCsv(read(`./fixtures/${name}/dtaostats.csv`))),
    }));
