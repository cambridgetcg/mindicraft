// A small stand-in for a browser page, so that the scripts on the finished
// pages can be run once in plain Node. It reads the real HTML, answers the few
// questions the scripts ask of a page, and stops at anything it does not know:
// a misspelled name fails here as it would in front of a reader.
//
// It draws nothing and follows no layout. test/browse-offline.mjs is the one
// that opens a real browser.
import vm from 'node:vm';

const VOID = new Set(['area', 'base', 'br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' };
const plain = (text) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/giu, (all, decimal, hex, name) =>
    name ? (NAMED[name] ?? all) : String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16))
  );
const dashed = (name) => name.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);

// ---------- selectors: tag, #id, .class, [attribute], :not([attribute]), and a space ----------

const PART = /^(?:([a-z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([$^*]?)="([^"]*)")?\]|:not\(\[([\w-]+)\]\)|:(disabled|checked))/iu;
function fits(element, compound) {
  let rest = compound;
  while (rest) {
    const found = rest.match(PART);
    if (!found) throw new Error(`the stand-in page does not know the selector ${compound}`);
    const [whole, tag, id, name, attribute, how, value, without, state] = found;
    if (tag && element.tag !== tag) return false;
    if (id && element.id !== id) return false;
    if (name && !element.classList.contains(name)) return false;
    if (attribute) {
      const own = element.getAttribute(attribute);
      if (own === null) return false;
      if (value !== undefined && !{ '': own === value, $: own.endsWith(value), '^': own.startsWith(value), '*': own.includes(value) }[how]) return false;
    }
    if (without && element.hasAttribute(without)) return false;
    if (state && !element[state]) return false;
    rest = rest.slice(whole.length);
  }
  return true;
}
const matches = (element, selector) =>
  selector.split(',').some((one) => {
    const steps = one.trim().split(/\s+/u);
    if (!fits(element, steps.pop())) return false;
    for (let up = element.parent; steps.length; up = up.parent) {
      if (!up) return false;
      if (fits(up, steps.at(-1))) steps.pop();
    }
    return true;
  });

// ---------- elements ----------

class Element {
  constructor(document, tag, attributes = {}) {
    this.ownerDocument = document;
    this.tag = tag;
    this.attributes = new Map(Object.entries(attributes));
    this.children = []; // elements and strings
    this.parent = null;
    this.heard = {};
    this.value = attributes.value ?? '';
    this.checked = 'checked' in attributes;
    this.disabled = 'disabled' in attributes;
    this.dataset = new Proxy({}, {
      get: (_, name) => this.getAttribute(`data-${dashed(String(name))}`) ?? undefined,
      set: (_, name, value) => (this.setAttribute(`data-${dashed(name)}`, value), true),
    });
    const names = () => (this.getAttribute('class') ?? '').split(/\s+/u).filter(Boolean);
    const keep = (list) => this.setAttribute('class', [...new Set(list)].join(' '));
    this.classList = {
      contains: (name) => names().includes(name),
      add: (...more) => keep([...names(), ...more]),
      remove: (...less) => keep(names().filter((name) => !less.includes(name))),
      toggle: (name, on = !names().includes(name)) => (keep(on ? [...names(), name] : names().filter((one) => one !== name)), on),
    };
  }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(on) { if (on) this.attributes.set('hidden', ''); else this.attributes.delete('hidden'); }
  get className() { return this.getAttribute('class') ?? ''; }
  set className(value) { this.setAttribute('class', value); }

  get textContent() { return this.children.map((child) => (typeof child === 'string' ? child : child.textContent)).join(''); }
  set textContent(text) { this.replaceChildren(...(text === '' ? [] : [String(text)])); }
  get innerHTML() {
    const written = (text) => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
    const names = ({ attributes }) => [...attributes].map(([name, value]) => ` ${name}="${written(value)}"`).join('');
    return this.children
      .map((child) => (typeof child === 'string' ? written(child) : `<${child.tag}${names(child)}>${VOID.has(child.tag) ? '' : `${child.innerHTML}</${child.tag}>`}`))
      .join('');
  }
  remove() {
    if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  put(at, given) {
    // A fragment is not put on the page itself; what it holds is.
    const nodes = given.flatMap((node) => (node?.tag === '#fragment' ? [...node.children] : [node]));
    for (const node of nodes) if (node instanceof Element) node.remove();
    this.children.splice(at(), 0, ...nodes);
    for (const node of nodes) if (node instanceof Element) node.parent = this;
  }
  append(...nodes) { this.put(() => this.children.length, nodes); }
  replaceChildren(...nodes) {
    for (const child of this.children) if (child instanceof Element) child.parent = null;
    this.children = [];
    this.append(...nodes);
  }
  before(...nodes) { this.parent.put(() => this.parent.children.indexOf(this), nodes); }
  after(...nodes) { this.parent.put(() => this.parent.children.indexOf(this) + 1, nodes); }
  insertBefore(node, next) { if (next) next.before(node); else this.append(node); }
  insertAdjacentElement(where, node) {
    if (where !== 'afterend') throw new Error(`the stand-in page does not know ${where}`);
    this.after(node);
  }

  *[Symbol.iterator]() {
    for (const child of this.children)
      if (typeof child !== 'string') {
        yield child;
        yield* child;
      }
  }
  querySelectorAll(selector) { return [...this].filter((element) => matches(element, selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  matches(selector) { return matches(this, selector); }
  closest(selector) {
    for (let up = this; up; up = up.parent) if (matches(up, selector)) return up;
    return null;
  }
  get firstChild() { return this.children[0] ?? null; }
  get form() { return this.closest('form'); }

  addEventListener(event, hear) { (this.heard[event] ??= []).push(hear); }
  /** What a reader does: every listener for it hears it. */
  fire(event, details = {}) { for (const hear of [...(this.heard[event] ?? [])]) hear({ type: event, preventDefault() {}, ...details }); }
  click() { if (!this.disabled) this.fire('click'); }
  focus() { this.ownerDocument.activeElement = this; }
  blur() { this.ownerDocument.activeElement = this.ownerDocument.body; }
  scrollIntoView() {}
}
// Attributes the scripts also use as properties.
for (const name of ['id', 'href', 'type', 'name', 'title'])
  Object.defineProperty(Element.prototype, name, {
    get() { return this.getAttribute(name) ?? ''; },
    set(value) { this.setAttribute(name, value); },
  });

function read(document, html) {
  const root = new Element(document, '#document');
  let at = root;
  const token = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-z][\w-]*)((?:[^>"]|"[^"]*")*)>|[^<]+/giu;
  for (let found; (found = token.exec(html)); ) {
    const [whole, closing, name, rest] = found;
    if (!name) {
      if (!whole.startsWith('<')) at.children.push(plain(whole));
      continue;
    }
    const tag = name.toLowerCase();
    if (closing) {
      if (at.tag !== tag) throw new Error(`</${tag}> closes <${at.tag}>: ${html.slice(Math.max(0, found.index - 120), found.index + 20)}`);
      at = at.parent;
      continue;
    }
    const attributes = Object.fromEntries([...rest.matchAll(/([^\s="/]+)(?:="([^"]*)")?/gu)].map(([, key, value = '']) => [key, plain(value)]));
    const element = new Element(document, tag, attributes);
    at.append(element);
    if (VOID.has(tag) || rest.endsWith('/')) continue;
    if (RAW.has(tag)) {
      const end = html.indexOf(`</${name}>`, token.lastIndex);
      const text = html.slice(token.lastIndex, end);
      if (text) element.children.push(tag === 'script' || tag === 'style' ? text : plain(text));
      if (tag === 'textarea') element.value = element.textContent;
      token.lastIndex = end + name.length + 3;
    } else at = element;
  }
  if (at !== root) throw new Error(`<${at.tag}> is never closed`);
  return root;
}

// ---------- the window ----------

/**
 * A page made from `html`. `run()` runs every script on it in order, as a
 * browser would; `run(code)` runs one more. storage: a Map, or null when the
 * browser keeps nothing. day: what the clock of the device says.
 */
export function standInPage(html, { storage = new Map(), day = null, dark = false, fetch = () => Promise.reject(new TypeError('Failed to fetch')), ...more } = {}) {
  const document = { activeElement: null, hidden: false };
  const root = read(document, html);
  Object.assign(document, {
    addEventListener: (event, hear) => root.addEventListener(event, hear),
    fire: (event) => root.fire(event),
    documentElement: root.querySelector('html'),
    body: root.querySelector('body'),
    getElementById: (id) => [...root].find((element) => element.id === id) ?? null,
    querySelector: (selector) => root.querySelector(selector),
    querySelectorAll: (selector) => root.querySelectorAll(selector),
    createElement: (tag) => new Element(document, tag),
    createDocumentFragment: () => new Element(document, '#fragment'),
  });
  document.activeElement = document.body;
  const heard = {};
  const blocked = () => {
    throw new Error('The operation is insecure.');
  };
  const window = {
    document,
    navigator: {},
    location: { hash: '', origin: 'https://mindicraft.com' },
    addEventListener: (event, hear) => (heard[event] ??= new Set()).add(hear),
    removeEventListener: (event, hear) => heard[event]?.delete(hear),
    matchMedia: () => ({ matches: dark, addEventListener() {} }),
    print() {},
    fetch,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    URL,
    AbortController,
    DOMParser: class {
      parseFromString(text) { return standInPage(text).document; }
    },
    localStorage: {
      getItem: storage ? (key) => storage.get(key) ?? null : blocked,
      setItem: storage ? (key, value) => storage.set(key, String(value)) : blocked,
      removeItem: storage ? (key) => storage.delete(key) : blocked,
    },
    ...more,
  };
  window.window = window;
  vm.createContext(window);
  if (day)
    vm.runInContext(
      `{ const Real = Date; Date = class extends Real { constructor(...a) { super(...(a.length ? a : [${Date.parse(day)}])); } static now() { return ${Date.parse(day)}; } }; }`,
      window
    );
  const scripts = () => root.querySelectorAll('script').filter((script) => !script.type && !script.hasAttribute('src')).map((script) => script.textContent);
  return {
    window,
    document,
    run: (...code) => {
      for (const script of code.length ? code : scripts()) vm.runInContext(script, window);
    },
    fire: (event, details = {}) => {
      for (const hear of [...(heard[event] ?? [])]) hear({ type: event, ...details });
    },
  };
}
