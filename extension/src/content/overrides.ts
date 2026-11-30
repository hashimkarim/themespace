import type { Appearance, Theme } from "../../../web/lib/theme";
import {
  overrideCss,
  ownedProps,
  parseRules,
  type OverrideRule,
} from "../core/overrides";
import { Faces } from "../ui/faces";
import { allElements } from "./collect";
import { matchesRule } from "./picker";

/** Puts a person's own rules on the page, and tells theming which properties are theirs. */
export class OverrideLayer {
  private sheet = new CSSStyleSheet();
  private roots = new Set<Document | ShadowRoot>();
  private rules: { rule: OverrideRule; props: Set<string> }[] = [];
  private attached = false;
  private css = "";
  private faces = new Faces();

  set(raw: unknown, theme: Theme) {
    this.rules = parseRules(raw)
      .filter((rule) => rule.theme === null || rule.theme === theme.id)
      .filter((rule) => {
        try {
          document.createDocumentFragment().querySelector(rule.selector);
          return true;
        } catch {
          return false;
        }
      })
      .map((rule) => ({ rule, props: new Set(ownedProps(rule)) }));
  }
  attach(theme: Theme, appearance: Appearance) {
    this.attached = true;
    const css = this.rules.length
      ? overrideCss(
          this.rules.map((r) => r.rule),
          theme,
          appearance,
        )
      : "";
    // Touching stylesheets restyles the whole page, so only for a real change.
    if (css !== this.css) {
      this.css = css;
      this.sheet.replaceSync(css);
    }
    if (!this.rules.length) return;
    for (const { rule } of this.rules)
      if (rule.values.font) void this.faces.load(rule.values.font, document.body?.textContent ?? "");
    this.adopt(document);
    for (const el of allElements(document.documentElement)) this.seen(el);
  }
  /** A shadow root can't be reached from outside, so it gets the sheet too. */
  seen(el: Element) {
    if (this.attached && this.rules.length && el.shadowRoot)
      this.adopt(el.shadowRoot);
  }
  detach() {
    this.attached = false;
    this.rules = [];
    this.css = "";
    this.faces.clear();
    if (this.roots.size) this.sheet.replaceSync("");
    for (const root of this.roots)
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter(
        (s) => s !== this.sheet,
      );
    this.roots.clear();
  }
  private adopt(root: Document | ShadowRoot) {
    // Last, so equal rules lose to the person's own.
    if (root.adoptedStyleSheets.at(-1) !== this.sheet)
      root.adoptedStyleSheets = [
        ...root.adoptedStyleSheets.filter((s) => s !== this.sheet),
        this.sheet,
      ];
    this.roots.add(root);
  }
  /**
   * Theming writes inline `!important`, which would beat any stylesheet. A
   * property with a resting override is left alone; one overridden only in a
   * state is themed through a variable the state rule can win against.
   */
  owns(el: Element, prop: string): "all" | "state" | null {
    let found: "state" | null = null;
    for (const { rule, props } of this.rules) {
      if (!props.has(prop) || !matchesRule(el, rule.selector)) continue;
      if (!rule.state) return "all";
      found = "state";
    }
    return found;
  }
  matches(el: Element) {
    return this.rules.some(({ rule }) => matchesRule(el, rule.selector));
  }
  get active() {
    return this.rules.length > 0;
  }
}
