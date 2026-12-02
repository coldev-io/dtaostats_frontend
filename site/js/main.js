// The page: loads the data and draws it.

import { utcDate } from "./format.js";
import { load } from "./load.js";
import { drawHead, drawRows, order, sortOf, summary } from "./table.js";

const page = {
    date: document.getElementById("date"),
    head: document.querySelector("#subnets thead tr"),
    body: document.querySelector("#subnets tbody"),
    summary: document.getElementById("summary"),
};
const sort = sortOf(location.pathname);

function draw({ data }) {
    drawHead(page.head, sort);
    drawRows(page.body, order(data, sort), data, location.hash.slice(1));
    page.date.textContent = utcDate(data.time);
    page.summary.textContent = summary(data);
}

// The disclaimer names the two data files by their full address on this server.
for (const link of document.querySelectorAll("#disclaimer a")) link.textContent = link.href;

draw(await load());
document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "center" });
