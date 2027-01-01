// Translates the page by swapping the text of existing text nodes and a few
// attributes. It never adds, moves or removes nodes, so React keeps working, and
// it covers toasts and modals too. Anything without a translation stays English.
//
// Seed phrases and keys must never be altered: their elements carry
// translate="no", and the dictionaries never contain a BIP39 word on its own.
// Single lowercase words are only ever matched exactly, never by a pattern.
export type Dictionary = Record<string, string>;

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const SKIP = '[translate="no"], script, style, code, pre:not([translate="yes"]), textarea, [contenteditable="true"]';

interface Pattern { re: RegExp; out: string }
interface Seen { src: string; out: string }

let exact = new Map<string, string>();
let patterns: Pattern[] = [];
const texts = new WeakMap<Text, Seen>();
const attrs = new WeakMap<Element, Map<string, Seen>>();
let observer: MutationObserver | null = null;
let nested = false; // translate the values inside a pattern too

// "Signed in as {0}" becomes a pattern; its values are carried over untouched.
function compile(dict: Dictionary) {
  exact = new Map();
  patterns = [];
  for (const [en, out] of Object.entries(dict)) {
    if (!/\{\d\}/.test(en)) { exact.set(en, out); continue; }
    const order: string[] = [];
    const body = en.split(/(\{\d\})/).map((part) => {
      if (/^\{\d\}$/.test(part)) { order.push(part[1]); return '(.+?)'; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    patterns.push({ re: new RegExp(`^${body}$`), out: out.replace(/\{(\d)\}/g, (_, n) => `{${order.indexOf(n)}}`) });
  }
  // The pattern with the most fixed text is the most specific
  patterns.sort((a, b) => b.re.source.length - a.re.source.length);
}

export function translate(src: string): string {
  const core = src.trim();
  if (!core || !/[A-Za-z]{2}/.test(core) ) return src;
  const key = core.replace(/\s+/g, ' ');
  let out = exact.get(key);
  if (out === undefined && !/^[a-z]+$/.test(core)) {
    for (const p of patterns) {
      const m = p.re.exec(key);
      if (m) { out = p.out.replace(/\{(\d)\}/g, (_, n) => { const v = m[Number(n) + 1]; return nested ? translate(v) : v; }); break; }
    }
  }
  if (out === undefined) return src;
  const at = src.indexOf(core);
  return src.slice(0, at) + out + src.slice(at + core.length);
}

function doText(node: Text) {
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP)) return;
  const seen = texts.get(node);
  const src = seen && node.data === seen.out ? seen.src : node.data;
  const out = translate(src);
  // An <option> without a value uses its text as the value, so pin the original
  if (out !== src && parent instanceof HTMLOptionElement && !parent.hasAttribute('value')) parent.setAttribute('value', src.trim());
  if (seen || out !== src) texts.set(node, { src, out });
  if (node.data !== out) node.data = out;
}

function doAttr(el: Element, name: string) {
  const now = el.getAttribute(name);
  if (now === null || el.closest('[translate="no"]')) return;
  const seen = attrs.get(el)?.get(name);
  const src = seen && now === seen.out ? seen.src : now;
  const out = translate(src);
  if (seen || out !== src) {
    if (!attrs.has(el)) attrs.set(el, new Map());
    attrs.get(el)!.set(name, { src, out });
  }
  if (now !== out) el.setAttribute(name, out);
}

function walk(root: Node) {
  if (root instanceof Text) { doText(root); return; }
  if (!(root instanceof Element)) return;
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n: Node | null = root; n; n = it.nextNode()) {
    if (n instanceof Text) doText(n);
    else for (const a of ATTRS) doAttr(n as Element, a);
  }
}

/** Shows the page in this dictionary's language; an empty one restores English. */
export function applyDictionary(dict: Dictionary, translateValues = false) {
  nested = translateValues;
  compile(dict);
  walk(document.body);
  if (observer) return;
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach(walk);
      else if (r.type === 'characterData') doText(r.target as Text);
      else if (r.attributeName) doAttr(r.target as Element, r.attributeName);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
