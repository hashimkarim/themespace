/** Names that machines generate change with every build, so a rule can't rest on them. */
const generated =
  /^(css|sc|jsx|emotion|_)[-_]?[a-z0-9]{4,}|[a-z]+_[a-zA-Z0-9]{5,}_|__[a-zA-Z0-9-]{4,8}$|\d{4,}|^[a-z]{1,2}\d|[A-Z0-9][a-z]+[A-Z0-9]{2,}|^:r/;
const stable = (name: string) =>
  name.length > 1 &&
  name.length < 40 &&
  !generated.test(name) &&
  !/[:[\]/!@&.]/.test(name);
const attrs = [
  "data-testid",
  "data-test",
  "name",
  "aria-label",
  "role",
  "type",
];
const count = (root: ParentNode, selector: string) => {
  try {
    return root.querySelectorAll(selector).length;
  } catch {
    return 0;
  }
};
const scopeOf = (el: Element) => el.getRootNode() as Document | ShadowRoot;
const ours = /^ts-|^data-ts/;

/** A short description of one element, without saying which of its kind it is. */
function kind(el: Element): string {
  const tag = CSS.escape(el.localName);
  const classes = [...el.classList]
    .filter((c) => stable(c) && !ours.test(c))
    .slice(0, 3);
  if (classes.length)
    return tag + classes.map((c) => `.${CSS.escape(c)}`).join("");
  for (const attr of ["data-testid", "data-test", "role", "type"]) {
    const value = el.getAttribute(attr);
    if (value && value.length < 60 && !/[{}<;@]/.test(value))
      return `${tag}[${attr}="${CSS.escape(value)}"]`;
  }
  return tag;
}
/**
 * Inside a shadow root, rules name the component they're in. Without that, a
 * rule for its `p` would reach every `p` on the page.
 */
function within(el: Element, selector: string) {
  const root = scopeOf(el);
  if (!(root instanceof ShadowRoot)) return selector;
  const { host } = root;
  const name =
    host.id && stable(host.id) ? `#${CSS.escape(host.id)}` : kind(host);
  return `:host(${name.replace(/\[[^\]]*\s[^\]]*\]/g, "")}) ${selector}`;
}
export const matchesRule = (el: Element, selector: string) => {
  const inside = /^:host\((\S+)\) (.+)$/.exec(selector);
  if (!inside) return !(scopeOf(el) instanceof ShadowRoot) && el.matches(selector);
  const root = scopeOf(el);
  return (
    root instanceof ShadowRoot &&
    root.host.matches(inside[1]) &&
    el.matches(inside[2])
  );
};
export const matchCount = (el: Element, selector: string) =>
  count(scopeOf(el), selector.replace(/^:host\(\S+\) /, ""));

function similar(el: Element): string {
  const own = kind(el);
  // A bare tag would match half the page: say where it sits.
  if (own !== el.localName) return own;
  const parent = el.parentElement;
  return parent &&
    parent !== document.body &&
    parent !== document.documentElement
    ? `${kind(parent)} > ${own}`
    : own;
}
export const similarSelector = (el: Element) => within(el, similar(el));

function exact(el: Element): string {
  const root = scopeOf(el);
  if (el === document.documentElement || el === document.body)
    return el.localName;
  const parts: string[] = [];
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (
      node.id &&
      stable(node.id) &&
      count(root, `#${CSS.escape(node.id)}`) === 1
    ) {
      parts.unshift(`#${CSS.escape(node.id)}`);
      break;
    }
    if (node === el)
      for (const attr of attrs) {
        const value = el.getAttribute(attr);
        if (!value || value.length > 60 || /[{}<;@]/.test(value)) continue;
        const selector = `${CSS.escape(el.localName)}[${attr}="${CSS.escape(value)}"]`;
        if (count(root, selector) === 1) return selector;
      }
    if (node === document.body || node === document.documentElement) {
      parts.unshift(node.localName);
      break;
    }
    const name = kind(node);
    const same = [...(node.parentNode?.children ?? [])].filter((s) =>
      s.matches(name),
    );
    const tags = [...(node.parentNode?.children ?? [])].filter(
      (s) => s.localName === node!.localName,
    );
    parts.unshift(
      name +
        (same.length > 1 ? `:nth-of-type(${tags.indexOf(node) + 1})` : ""),
    );
    const selector = parts.join(" > ");
    // Unique today isn't enough for a bare tag: say where it sits too.
    if (
      count(root, selector) === 1 &&
      (parts.length > 1 || name !== node.localName)
    )
      return selector;
  }
  return parts.join(" > ");
}
export const exactSelector = (el: Element) => within(el, exact(el));
export const describe = (el: Element) =>
  el.localName +
  (el.id && stable(el.id) ? `#${el.id}` : "") +
  [...el.classList]
    .filter(stable)
    .slice(0, 2)
    .map((c) => `.${c}`)
    .join("");

/** Point at anything on the page. The page never sees the click. */
export class Picker {
  readonly box = document.createElement("div");
  private tag = document.createElement("span");
  private target: Element | null = null;
  private stop: (() => void) | null = null;
  constructor(private host: Element) {
    this.box.className = "pick-box";
    this.box.hidden = true;
    this.box.append(this.tag);
  }
  get on() {
    return this.stop !== null;
  }
  start(done: (el: Element | null) => void) {
    this.cancel();
    const inPanel = (event: Event) => event.composedPath().includes(this.host);
    const at = (event: Event) => {
      const el =
        event.composedPath().find((n): n is Element => n instanceof Element) ??
        null;
      // An icon, not the strokes it's drawn with.
      return el?.closest("svg") ?? el;
    };
    const block = (event: Event) => {
      if (inPanel(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const move = (event: Event) => {
      if (inPanel(event)) return this.show(null);
      const el = at(event);
      if (el !== this.target) this.show(el);
    };
    const click = (event: Event) => {
      if (inPanel(event) || !event.isTrusted) return;
      block(event);
      const el = at(event);
      this.cancel();
      done(el);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !event.isTrusted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.cancel();
      done(null);
    };
    const scroll = () => this.show(this.target);
    const blocked = [
      "pointerdown",
      "pointerup",
      "mousedown",
      "mouseup",
      "touchstart",
      "touchend",
      "dblclick",
      "auxclick",
      "contextmenu",
      "submit",
      "dragstart",
    ];
    for (const type of blocked)
      window.addEventListener(type, block, { capture: true, passive: false });
    window.addEventListener("pointermove", move, true);
    window.addEventListener("click", click, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("scroll", scroll, true);
    this.stop = () => {
      for (const type of blocked) window.removeEventListener(type, block, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("click", click, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", scroll, true);
    };
  }
  cancel() {
    this.stop?.();
    this.stop = null;
    this.show(null);
  }
  show(el: Element | null) {
    this.target = el;
    const rect = el?.isConnected ? el.getBoundingClientRect() : null;
    this.box.hidden = !rect || !rect.width || !rect.height;
    if (!rect || !el) return;
    Object.assign(this.box.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    this.tag.textContent = `${describe(el)}  ${Math.round(rect.width)}×${Math.round(rect.height)}`;
    this.tag.className = rect.top < 26 ? "below" : "";
  }
}
