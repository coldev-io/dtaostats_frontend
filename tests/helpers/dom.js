// A minimal stand-in for the few DOM APIs render.js uses, so rendering can be
// exercised under `node --test` without a browser or extra dependencies.
class ClassList {
  constructor() { this.set = new Set(); }
  add(c) { this.set.add(c); }
  remove(c) { this.set.delete(c); }
  contains(c) { return this.set.has(c); }
  toggle(c, force) {
    const on = force === undefined ? !this.set.has(c) : force;
    if (on) this.set.add(c); else this.set.delete(c);
    return on;
  }
}

export class Node {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.classList = new ClassList();
    this.ownText = '';
  }
  setAttribute(k, v) {
    if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
    else this.attributes[k] = String(v);
  }
  getAttribute(k) { return this.attributes[k]; }
  set title(v) { this.attributes.title = v; }
  get title() { return this.attributes.title; }
  append(...nodes) {
    for (const n of nodes) {
      if (n.tagName === '#FRAGMENT') this.children.push(...n.children);
      else this.children.push(n);
    }
  }
  replaceChildren(...nodes) { this.children = []; this.ownText = ''; this.append(...nodes); }
  set textContent(v) { this.children = []; this.ownText = String(v); }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(''); }
}

export function installDom() {
  globalThis.document = {
    createElement: (tag) => new Node(tag),
    createDocumentFragment: () => new Node('#fragment'),
  };
}
