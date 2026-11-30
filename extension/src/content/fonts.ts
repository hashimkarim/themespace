import {
  fontRoles,
  type FontFamilies,
  type FontRole,
} from "../../../web/lib/fonts";
import { Faces, faceStack } from "../ui/faces";
import { allElements, isSkipped } from "./collect";

const ATTR = "data-ts-font";
const monospace =
  /mono|courier|consolas|menlo|monaco|source code|fira code|inconsolata|hack/i;
/** Fonts whose characters are pictures or notation, where another font shows the wrong thing. */
const symbols =
  /icon|awesome|material symbols|symbol|glyph|dashicons|octicon|codicon|katex|mathjax|stix|\bmath\b|emoji|fontello|icomoon/i;
const symbolTags = "i[class*='icon'], math, .katex, mjx-container";
const codeTags = "code, pre, kbd, samp";
const uiTags =
  "button, input, select, textarea, label, option, [role=button], [role=tab], [role=menuitem]";
const headingTags = "h1, h2, h3, h4, h5, h6, [role=heading]";
/**
 * Shows chosen fonts without touching colors. Elements are labeled once with
 * the kind of text they hold, judged by the site's own fonts; a stylesheet
 * maps each kind to a family. Kinds without one keep the site's font.
 */
export class FontLayer {
  private sheet = new CSSStyleSheet();
  private roots = new Set<Document | ShadowRoot>();
  private observer: MutationObserver | null = null;
  private faces = new Faces();
  private css = "";

  apply(families: FontFamilies) {
    if (!fontRoles.some((role) => families[role])) return this.clear();
    if (!this.observer) {
      // Classify before any family of ours is showing.
      this.label(document);
      this.observer = new MutationObserver((records) => {
        const added = records.flatMap((r) =>
          [...r.addedNodes].filter((n): n is Element => n instanceof Element),
        );
        if (!added.length) return;
        this.without(() => {
          for (const el of added) if (el.isConnected) this.labelTree(el);
        });
        // New text can be in a script the page hadn't used.
        this.load(added.map((el) => el.textContent ?? "").join(""));
      });
      for (const root of this.roots) this.observe(root);
    }
    this.css = fontRoles
      .filter((role) => families[role])
      .map(
        (role) =>
          `[${ATTR}="${role}"]{font-family:${this.stack(families[role]!, role)}!important}`,
      )
      .join("");
    this.sheet.replaceSync(this.css);
    for (const root of this.roots) this.adopt(root);
    this.families = [...new Set(Object.values(families))];
    this.load(
      [...this.roots]
        .map((root) => ("body" in root ? root.body : root)?.textContent ?? "")
        .join(""),
    );
  }
  private families: string[] = [];
  private load(text: string) {
    for (const family of this.families) void this.faces.load(family, text);
  }
  /** Added or removed files of the person's own fonts. */
  changed(family: string) {
    this.faces.forget(family);
    if (this.families.includes(family)) void this.faces.load(family);
  }

  clear() {
    this.observer?.disconnect();
    this.observer = null;
    this.css = "";
    this.families = [];
    this.sheet.replaceSync("");
    for (const root of this.roots) {
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter(
        (s) => s !== this.sheet,
      );
      for (const el of root.querySelectorAll(`[${ATTR}]`))
        el.removeAttribute(ATTR);
    }
    this.roots.clear();
    this.faces.clear();
  }

  get showing() {
    return this.css !== "";
  }

  /** Read the page as it is without our fonts. */
  without<T>(read: () => T): T {
    if (!this.css) return read();
    this.sheet.replaceSync("");
    try {
      return read();
    } finally {
      this.sheet.replaceSync(this.css);
    }
  }

  private stack(family: string, role: FontRole) {
    return faceStack(
      family,
      role === "mono" ? "ui-monospace,monospace" : "system-ui,sans-serif",
    );
  }

  private adopt(root: Document | ShadowRoot) {
    if (!root.adoptedStyleSheets.includes(this.sheet))
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, this.sheet];
  }

  private observe(root: Document | ShadowRoot) {
    this.observer?.observe(root, { childList: true, subtree: true });
  }

  private label(root: Document) {
    this.roots.add(root);
    this.labelTree(root.documentElement);
  }

  private labelTree(start: Element) {
    for (const el of allElements(start)) {
      const root = el.getRootNode();
      if (root instanceof ShadowRoot && !this.roots.has(root)) {
        this.roots.add(root);
        this.adopt(root);
        this.observe(root);
      }
      if (isSkipped(el)) continue;
      // Only the first family says what the text is: ordinary stacks end in
      // "Apple Color Emoji" or "Segoe UI Symbol" as fallbacks.
      const family = getComputedStyle(el).fontFamily.split(",")[0];
      const kind =
        symbols.test(family) || el.closest(symbolTags)
          ? "symbol"
          : monospace.test(family) || el.closest(codeTags)
            ? "mono"
            : "text";
      // A font the person chose for this element outranks the font setting.
      const owned =
        window.__themespaceCompanion?.overrides.owns(el, "font-family") ===
        "all";
      if (kind === "symbol" || owned) {
        el.removeAttribute(ATTR);
        continue;
      }
      const role: FontRole =
        kind === "mono"
          ? "mono"
          : el.closest(uiTags)
            ? "ui"
            : el.closest(headingTags)
              ? "heading"
              : "body";
      if (el.getAttribute(ATTR) !== role) el.setAttribute(ATTR, role);
    }
  }
}
