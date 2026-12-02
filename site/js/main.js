// The page: loads the data, draws it, sorts it in place when a header link is clicked, and filters it by what is
// typed at the last prompt.

import { utcDate } from "./format.js";
import { load } from "./load.js";
import { drawHead, drawRows, filtered, highlighted, order, sortOf, summary } from "./table.js";

const page = {
    date: document.getElementById("date"),
    head: document.querySelector("#subnets thead tr"),
    body: document.querySelector("#subnets tbody"),
    summary: document.getElementById("summary"),
    filter: document.getElementById("filter"),
};
let state; // what load() gave last

/** Draws the page the address names: its file name is the sort, its fragment (#sn72) the picked row. */
function draw() {
    if (!state) return;
    const { data } = state;
    const sort = sortOf(location.pathname);
    const rows = order(data, sort);
    drawHead(page.head, sort);
    // the marks are those of the whole page, so a row looks the same with and without a filter
    drawRows(page.body, filtered(rows, page.filter.value), data, highlighted(rows, sort, data), location.hash.slice(1));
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

// The filter: typing anywhere on the page goes to the last prompt, as in a terminal. Esc shows all rows again.
page.filter.addEventListener("input", draw);
addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape" && page.filter.value) {
        page.filter.value = "";
        draw();
    } else if (event.key.length === 1 && event.key !== " " && event.target !== page.filter) {
        page.filter.focus({ preventScroll: true }); // the key itself then lands in the prompt
    }
});

// The disclaimer names the two data files by their full address on this server.
for (const link of document.querySelectorAll("#disclaimer a")) link.textContent = link.href;

state = await load();
draw();
document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "center" });
