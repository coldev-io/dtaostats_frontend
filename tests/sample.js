// What the tests share: the bundled sample files, read as the page reads them, and dtaostats.io's own page of the
// same run (fixtures/page.json: its rows cut into their 28 cells, and the order of its sort pages).

import { readFileSync } from "node:fs";
import { join, readCsv, readJson } from "../site/js/load.js";

export const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
export const PAGE = JSON.parse(read("./fixtures/page.json"));
export const FROM_JSON = readJson(read("../sample/dtaostats.json"));
export const FROM_CSV = readCsv(read("../sample/dtaostats.csv"));
export const PAIR = join(FROM_JSON, FROM_CSV);
/** The two sort pages whose order needs moving prices, which today's files lack. */
export const M_PRICE_PAGES = ["mpriced.html", "mpriceu.html"];

/** The data with the two values no file of today has, taken from the page: what a backend JSON will carry. */
export function withPageOnlyValues(data) {
    const page = new Map(PAGE.rows.map((row) => [row.netuid, row]));
    return {
        ...data,
        dereg_next: PAGE.rows.find((row) => row.dereg === "now").netuid,
        subnets: data.subnets.map((s) => ({ ...s, moving_price: Number(page.get(s.netuid).m_price) / 1000 })),
    };
}
