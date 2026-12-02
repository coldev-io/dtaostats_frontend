// The page: loads the data, draws it, and sorts it in place when a header link is clicked.

import { utcDate } from "./format.js";
import { load } from "./load.js";
import { drawHead, drawRows, highlighted, order, sortOf, summary } from "./table.js";

const page = {
    date: document.getElementById("date"),
    head: document.querySelector("#subnets thead tr"),
    body: document.querySelector("#subnets tbody"),
    summary: document.getElementById("summary"),
};
let state; // what load() gave last

/** Draws the page the address names: its file name is the sort, its fragment (#sn72) the picked row. */
function draw() {
    const { data } = state;
    const sort = sortOf(location.pathname);
    const rows = order(data, sort);
    drawHead(page.head, sort);
    drawRows(page.body, rows, data, highlighted(rows, sort, data), location.hash.slice(1));
    page.date.textContent = utcDate(data.time);
    page.summary.textContent = summary(data);
}

// A plain click on a header link sorts in place and puts that page's name in the address, so Back, Forward, a
// reload and a copied link all give the same view. Any other click (new tab, new window) is left to the browser:
// the link is a real one, and the server answers every page name.
page.head.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const at = [...page.head.querySelectorAll("a")].indexOf(link);
    history.pushState(null, "", link.pathname + location.hash);
    draw();
    page.head.querySelectorAll("a")[at].focus(); // the header was redrawn; keep the keyboard where it was
});
addEventListener("popstate", draw);
addEventListener("hashchange", draw);

// The disclaimer names the two data files by their full address on this server.
for (const link of document.querySelectorAll("#disclaimer a")) link.textContent = link.href;

state = await load();
draw();
document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "center" });
