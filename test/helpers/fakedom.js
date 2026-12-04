// Just enough of a browser to run www/js/app.js in node: a location, a
// history, a document whose body is an HTML string, timers that only run when
// asked, and a fetch that serves files from a fixture directory.

import fs from 'node:fs';
import path from 'node:path';

export function install({ url, files, headers = {}, now }) {
  if (now !== undefined) Date.now = () => now;
  const listeners = {};
  const on = (type, fn) => (listeners[type] ??= []).push(fn);
  const fire = (type, ev) => (listeners[type] ?? []).forEach((fn) => fn(ev));
  const timers = [];
  const elements = {};
  const u = new URL(url);

  const location = {
    get pathname() { return u.pathname; },
    get search() { return u.search; },
    get hash() { return u.hash; },
    origin: u.origin,
    replace(h) { u.hash = h; },
  };
  const historyLog = [];
  const document = {
    hidden: false,
    body: {
      _html: '',
      set innerHTML(h) {
        this._html = h;
        elements.b = /<b[ >]/.test(h) ? { title: '', className: '' } : null;
        elements.tty = h.includes('id="tty"') ? { textContent: '', scrollIntoView() {} } : null;
      },
      get innerHTML() { return this._html; },
    },
    addEventListener: on,
    querySelector: (sel) => (sel === 'body > b' ? elements.b : null),
    getElementById: (id) => elements[id],
  };
  Object.assign(globalThis, {
    location,
    document,
    history: { pushState: (_s, _t, p) => { historyLog.push(p); const n = new URL(p, u); u.pathname = n.pathname; u.search = n.search; } },
    window: { scrollY: 0, scrollTo() {}, addEventListener: on, prompt: () => null },
    matchMedia: () => ({ matches: false }),
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout: () => { timers.length = 0; },
    fetch: async (name) => {
      const file = files && path.join(files, name);
      if (!file || !fs.existsSync(file)) return { ok: false, status: 404, headers: new Map(), text: async () => '' };
      const h = new Map(Object.entries({ 'X-Data-Source': 'local', ...(headers[name] ?? {}) }));
      return { ok: true, status: 200, headers: { get: (k) => h.get(k) ?? null }, text: async () => fs.readFileSync(file, 'utf8') };
    },
  });
  return {
    fire,
    timers,
    historyLog,
    elements,
    html: () => document.body.innerHTML,
    key: (key, more = {}) => fire('keydown', { key, target: { closest: () => null }, getModifierState: () => false, preventDefault() {}, ...more }),
    type(text) { for (const ch of text) this.key(ch); },
  };
}
