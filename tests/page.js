// A stand-in for the browser, enough to run site/js/main.js in node: the elements of index.html that the script
// looks up, events that bubble, the address, the clock, the selection, the timer, the console and the server.
// It takes no markup and reaches no network: the page's requests go to a function of the test.

import { read } from "./sample.js";

export const ORIGIN = "http://page.test";
let opened = 0;

/** An element with what main.js and table.js use of one. Text is a child, as table.js appends it. */
export class Element {
    constructor(tag, properties = {}) {
        this.tagName = tag.toUpperCase();
        this.children = [];
        this.attributes = {};
        this.listeners = {};
        Object.assign(this, properties);
    }
    append(...nodes) {
        for (const node of nodes) if (node instanceof Element) node.parent = this;
        this.children.push(...nodes);
    }
    replaceChildren(...nodes) {
        this.children = [];
        this.append(...nodes);
    }
    setAttribute(name, value) {
        this.attributes[name] = value;
    }
    get textContent() {
        return this.children.map((node) => (typeof node === "string" ? node : node.textContent)).join("");
    }
    set textContent(text) {
        this.children = [String(text)];
    }
    /** The path a link leads to from the page's address, as a browser gives it. */
    get pathname() {
        return new URL(this.href, ORIGIN + globalThis.location.pathname).pathname;
    }
    focus() {
        globalThis.document.activeElement = this;
    }
    scrollIntoView() {
        this.scrolled = true;
    }
    addEventListener(type, listener) {
        (this.listeners[type] ??= []).push(listener);
    }
    /** Sends an event to this element and on to everything above it, as a browser does. Gives the event. */
    fire(type, more = {}) {
        const event = { type, target: this, defaultPrevented: false, ...more };
        event.preventDefault = () => {
            event.defaultPrevented = true;
        };
        for (let node = this; node; node = node.parent) for (const listener of node.listeners[type] ?? []) listener(event);
        return event;
    }
    /** One step of a selector: a tag, "#id", "[property]" or ":focus-visible" (set by a test that plays the keyboard). */
    is(step) {
        if (step === ":focus-visible") return this.focusVisible === true;
        if (step[0] === "#") return this.id === step.slice(1);
        if (step[0] === "[") return Boolean(this[step.slice(1, -1)]);
        return this.tagName === step.toUpperCase();
    }
    /** True for a selector of such steps with spaces between them: the last one is this element, the others are above it. */
    matches(selector) {
        const steps = selector.split(" ");
        if (!this.is(steps.pop())) return false;
        let above = this.parent;
        for (const step of steps.reverse()) {
            while (above && !above.is(step)) above = above.parent;
            if (!above) return false;
            above = above.parent;
        }
        return true;
    }
    closest(selector) {
        for (let node = this; node; node = node.parent) if (node.matches(selector)) return node;
        return null;
    }
    querySelectorAll(selector) {
        const below = this.children.filter((node) => node instanceof Element);
        return below.flatMap((node) => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]);
    }
}

/**
 * Opens the page at `address` ("/priced.html#sn72") and runs main.js on it until its first refresh is over.
 * `server` answers the page's requests the way the browser's own request function would. `selected` opens the
 * page with text on it selected. Gives what a test needs to act as the reader, the clock and the browser.
 */
export async function open(address, server, selected = false) {
    const html = read("../site/index.html");
    const window = new Element("window");
    const document = new Element("document", { hidden: false });
    const body = new Element("body");
    window.append(document);
    document.append(body);
    // The elements that carry an id in index.html, nested as the script needs them, with the table's header row
    // and body and the disclaimer's two links. table.test.js holds index.html to these parts.
    for (const [, tag, id, rest] of html.matchAll(/<(\w+) id="([a-z]+)"([^>]*)>/g)) {
        const title = / title="([^"]*)"/.exec(rest)?.[1];
        body.append(new Element(tag, { id, hidden: /\shidden\b/.test(rest), ...(title && { title }), ...(tag === "input" && { value: "" }) }));
    }
    const byId = (id) => body.querySelectorAll(`#${id}`)[0] ?? null;
    // the two views of the rows: the lines of text hold their header line and their body, the table its own
    const [linehead, linebody] = [byId("linehead"), byId("linebody")];
    body.children = body.children.filter((node) => node !== linehead && node !== linebody);
    byId("lines").append(linehead, linebody);
    const head = new Element("tr");
    const thead = new Element("thead");
    const tbody = new Element("tbody");
    thead.append(head);
    byId("subnets").append(thead, tbody);
    /** The view that is shown: the table when it is not hidden, else the lines of text. */
    const view = () => (byId("subnets").hidden ? { head: linehead, body: linebody } : { head, body: tbody });
    // (the line for a browser without scripts has links too; no script runs there, so the stand-in leaves it out)
    const disclaimer = /<p id="disclaimer">(.*)<\/p>/.exec(html)[1];
    for (const [, href, text] of disclaimer.matchAll(/<a href="([^"]+)">([^<]*)<\/a>/g)) {
        const link = new Element("a", { href: new URL(href, ORIGIN).href }); // a browser gives such an address in full
        link.append(text);
        byId("disclaimer").append(link);
    }
    Object.assign(document, {
        activeElement: body,
        createElement: (tag) => new Element(tag),
        getElementById: byId,
        querySelector: (selector) => body.querySelectorAll(selector)[0] ?? null,
    });

    const url = new URL(address, ORIGIN);
    const pushed = [];
    const clock = { ms: 1000 };
    const selection = { isCollapsed: !selected };
    const timers = [];
    const said = [];
    // what the page waits for: each answer of the server, and each reading of an answer's text
    const pending = [];
    const track = (promise) => {
        pending.push(promise.catch(() => {}));
        return promise;
    };
    const ask = async (name, options) => {
        const response = await server(name, options);
        const text = response.text.bind(response);
        response.text = () => track(text());
        return response;
    };
    const globals = {
        document,
        location: { get pathname() { return url.pathname; }, get search() { return url.search; }, get hash() { return url.hash; } },
        history: {
            pushState(state, unused, to) {
                pushed.push(to);
                url.href = new URL(to, url).href;
            },
        },
        performance: { now: () => clock.ms },
        getSelection: () => selection,
        setInterval: (run, ms) => timers.push({ run, ms }),
        addEventListener: (type, listener) => window.addEventListener(type, listener),
        fetch: (name, options) => track(ask(name, options)),
    };
    for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    console.info = (line) => said.push(line);

    const page = {
        document, body, byId, pushed, clock, selection, timers, said,
        /** The header row and the rows of the view that is shown. */
        get head() {
            return view().head;
        },
        rows: () => view().body.children,
        /** Resolves when every request of the page is answered and read, and the page has done what it does then. */
        async settled() {
            do {
                await Promise.all(pending.splice(0));
                await new Promise((resolve) => setImmediate(resolve)); // every step that waits for no request is over
            } while (pending.length);
        },
        /** Moves the address without a load, as Back ("popstate") or a click on a subnet number ("hashchange") does. */
        go(to, type) {
            url.href = new URL(to, url).href;
            window.fire(type);
        },
    };
    await import(`../site/js/main.js?page=${++opened}`); // a script of its own for every page that is opened
    return page;
}
