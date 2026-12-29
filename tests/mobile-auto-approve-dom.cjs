// Minimal fixture DOM, not a browser/WebView. Supports the selectors used
// by the watcher and the synthetic fixtures in mobile-auto-approve.test.cjs.
const vm = require('node:vm');
const blocks = /^(HTML|BODY|MAIN|SECTION|DIV|P|H[1-6]|FOOTER|HEADER|PRE)$/;
const voidTags = /^(INPUT|BR|HR|IMG|META|LINK)$/;
class Element {
  constructor(tag, attrs = {}, parent = null) {
    this.tagName = tag.toUpperCase(); this.attrs = attrs; this.parentElement = parent;
    this.children = []; this.handlers = []; this.onclick = null;
  }
  get id() { return this.getAttribute('id') || ''; }
  get className() { return this.getAttribute('class') || ''; }
  get classList() { return this.className.split(/\s+/).filter(Boolean); }
  get disabled() { return Object.hasOwn(this.attrs, 'disabled'); }
  get isConnected() { let n = this; while (n.parentElement) n = n.parentElement; return n.tagName === 'HTML'; }
  getAttribute(k) { return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(child) { child.parentElement = this; this.children.push(child); }
  remove() {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this);
    this.parentElement = null;
  }
  get textContent() { return this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); }
  get innerText() {
    if (this.hidden()) return '';
    return this.children.map(c => typeof c === 'string' ? c : blocks.test(c.tagName) ? '\n' + c.innerText + '\n' : c.innerText + ' ').join('').replace(/\n\s*\n/g, '\n').trim();
  }
  set innerHTML(s) { this.children = []; parse(s, this); }
  hidden() { return /display\s*:\s*none|visibility\s*:\s*hidden/.test(this.getAttribute('style') || '') || !!this.parentElement?.hidden(); }
  getBoundingClientRect() { return this.hidden() ? { width: 0, height: 0 } : { width: 300, height: 80 }; }
  matches(selector) {
    return selector.split(',').some(raw => {
      const sel = raw.trim(); const m = /^([a-z0-9-]+)?(?:\[([a-z0-9-]+)(?:(\*=|=)"([^"]*)"( i)?)?\])?$/i.exec(sel);
      if (!m) throw Error('unsupported mock selector: ' + sel);
      const [, tag, attr, op, needle, ci] = m;
      if (tag && tag.toUpperCase() !== this.tagName) return false;
      if (!attr) return true;
      let val = this.getAttribute(attr); if (val == null) return false;
      if (!op) return true;
      if (ci) val = val.toLowerCase();
      const n = ci ? needle.toLowerCase() : needle;
      return op === '=' ? val === n : val.includes(n);
    });
  }
  querySelectorAll(sel) {
    const results = [];
    for (const c of this.children) if (typeof c !== 'string') {
      if (c.matches(sel)) results.push(c); results.push(...c.querySelectorAll(sel));
    }
    return results;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { let n = this; while (n) { if (n.matches(sel)) return n; n = n.parentElement; } return null; }
  click() {
    const lineage = []; for (let n = this; n; n = n.parentElement) lineage.push(n);
    if (this.onclick) this.onclick();
    for (const n of lineage) for (const fn of n.handlers) fn({ target: this });
  }
}
function parse(html, root) {
  let parent = root;
  for (const tok of html.match(/<[^>]+>|[^<]+/g) || []) {
    if (tok.startsWith('</')) { parent = parent.parentElement || root; continue; }
    if (!tok.startsWith('<')) { parent.children.push(tok); continue; }
    const match = /^<([a-z0-9-]+)([\s\S]*?)\/?>$/i.exec(tok);
    if (!match) throw Error('invalid fixture tag ' + tok);
    const attrs = {};
    for (const m of match[2].matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g)) attrs[m[1]] = m[2] ?? m[3] ?? m[4] ?? '';
    const el = new Element(match[1], attrs); parent.append(el);
    if (!voidTags.test(el.tagName)) parent = el;
  }
}
function makeMockPage(markup) {
  const html = new Element('html'); const body = new Element('body'); html.append(body);
  const main = new Element('main'); body.append(main); parse(markup, main);
  const document = {
    body, documentElement: html,
    querySelectorAll: sel => html.querySelectorAll(sel), querySelector: sel => html.querySelector(sel),
    getElementById: id => html.querySelectorAll('[id]').find(x => x.id === id) || null,
    createElement: tag => new Element(tag), addEventListener: (type, fn) => html.handlers.push(fn),
    createTreeWalker: box => {
      const nodes = [];
      const walk = el => { for (const child of el.children) {
        if (typeof child === 'string') nodes.push({ nodeValue: child }); else walk(child);
      } };
      walk(box);
      return { nextNode: () => nodes.shift() || null };
    }
  };
  const storage = new Map();
  const ctx = vm.createContext({ document, location: { protocol: 'https:', hostname: 'muse.ai', pathname: '/', href: 'https://muse.ai/', reload() {}, assign() {} },
    innerWidth: 1080, innerHeight: 1920, setTimeout() {}, setInterval() {}, URL,
    getComputedStyle: el => ({ display: el.hidden() ? 'none' : 'block', visibility: 'visible', opacity: '1' }),
    sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) } });
  vm.runInContext('window = globalThis; top = window;', ctx);
  return { async evaluate(fn, arg) {
    const value = vm.runInContext('(' + fn.toString() + ')(' + JSON.stringify(arg) + ')', ctx);
    return value === undefined ? value : JSON.parse(JSON.stringify(value));
  }, async addScriptTag({ content }) { vm.runInContext(content, ctx); }, async close() {} };
}
module.exports = { makeMockPage };
