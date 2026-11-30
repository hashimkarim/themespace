import {
  bareHsl,
  channels,
  contrastRatio,
  distance,
  formatColor,
  mixHex,
  toHex,
  type Rgba,
} from "../core/color";
import {
  themeFromScan,
  type Channel,
  type ScanResult,
  type ScanSample,
} from "../core/scan";
import { resolve } from "../../../web/lib/theme";
import { planRemap, type Remap } from "../core/remap";
import { buildDualModeCss, type SiteThemeMechanism } from "../core/dual-mode";
import { parseFontChoice, resolveFonts } from "../../../web/lib/fonts";
import { FontLayer } from "./fonts";
import { OverrideLayer } from "./overrides";
import { themeColors } from "../core/overrides";
import type { Appearance, Theme } from "../../../web/lib/theme";
import type {
  AppearanceChoice,
  EngineMessage,
  EngineStatus,
} from "../shared/messages";
import {
  allElements,
  collect,
  isButton,
  isInput,
  isSkipped,
  toRgba,
} from "./collect";
import {
  captureSiteTheme,
  detectSiteTheme,
  readSiteAppearance,
  restoreSiteTheme,
  siteThemeElement,
  writeSiteAppearance,
  type SavedSiteTheme,
} from "./site-theme";

type Saved = { value: string; priority: string };
const colorProps: [string, Channel][] = [
  ["background-color", "bg"],
  ["color", "text"],
  ["border-top-color", "border"],
  ["border-right-color", "border"],
  ["border-bottom-color", "border"],
  ["border-left-color", "border"],
  ["outline-color", "border"],
  ["text-decoration-color", "text"],
  ["-webkit-text-fill-color", "text"],
];
const svgProps: [string, Channel][] = [
  ["fill", "text"],
  ["stroke", "text"],
];
/** Marks properties themed through a variable, so a state override can win. */
const STATE_ATTR = "data-ts-state";
/** Color values inside a computed gradient. */
const colorFunction =
  /(?:rgba?|hsla?|lab|lch|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}\b/gi;
/** Inherited properties: a value equal to the parent's is inheritance, not a choice. */
const inherited = new Set([
  "color",
  "fill",
  "stroke",
  "-webkit-text-fill-color",
]);

/**
 * Recolors the page in place.
 *
 * The untouched page is read once: its scan and each element's original
 * colors are kept, so switching themes, scanning while themed, or CSS
 * transitions never feed themed colors back in as the site's own.
 *
 * Tier 1 rewrites the site's own design tokens (exact, keeps hover states).
 * Tier 2 recolors every other color with recorded inline overrides, which
 * revert restores exactly.
 */
/** Which theme value decides a color, found by changing each and seeing what moves. */
export type Provenance = {
  prop: string;
  label: string;
  color: string;
  /** The theme value to change, or null when none has any effect on it. */
  role: string | null;
  /** The element it actually comes from, when it isn't this one. */
  from?: Element;
};
class Engine {
  readonly overrides = new OverrideLayer();
  private theme: Theme | null = null;
  private pair: ({ theme: Theme; mode: Appearance } & Record<string, unknown>) | null =
    null;
  private sample: ScanSample | null = null;
  private scan: ScanResult | null = null;
  /** Original computed value per element and property, for everything we changed. */
  // Weakly held, so elements the site removes are collected even on pages open for hours.
  private originals = new WeakMap<Element, Map<string, string>>();
  /** The element's own inline value before we touched it. */
  private saved = new WeakMap<Element, Map<string, Saved>>();
  /** Every element we changed, for revert. */
  private touched = new Set<WeakRef<Element>>();
  private refs = new WeakMap<Element, WeakRef<Element>>();
  /** The values we set, to tell our own style writes from the site's. */
  private applied = new WeakMap<Element, Map<string, string>>();
  private rootSaved = new Map<string, Saved>();
  private savedAttrs = new Map<Element, Map<string, string | null>>();
  private origTransfers = new WeakMap<Element, { hex: string; k: number }>();
  private observer: MutationObserver | null = null;
  private remap: Remap | null = null;
  /** Colors that already come from rewritten tokens; recoloring them again would double-shift. */
  private tokenColors = new Set<string>();
  private tokenRadii = new Set<number>();
  private status: EngineStatus = { applied: false };
  private queue = new Set<Element>();
  private scheduled = false;
  private calm: CSSStyleSheet | null = null;
  private stillSheet: CSSStyleSheet | null = null;
  private themeSheet: CSSStyleSheet | null = null;
  private canvas: string | null = null;
  private siteTheme: SiteThemeMechanism | null = null;
  private siteThemeSaved: SavedSiteTheme | null = null;
  private dualRemaps: Record<Appearance, Remap> | null = null;
  private syncDepth = 0;
  private svgReflushTimer: number | null = null;

  private updateTokenSets(remap: Remap) {
    this.tokenColors.clear();
    this.tokenRadii.clear();
    for (const value of Object.values(remap.tokens))
      this.tokenColors.add(value);
    for (const { hex } of Object.values(remap.customTokens))
      this.tokenColors.add(hex);
    for (const value of Object.values(remap.style.radiusTokens)) {
      const px = parseFloat(value);
      if (Number.isFinite(px)) this.tokenRadii.add(px);
    }
  }

  private withSiteSyncGuard(fn: () => void) {
    this.syncDepth++;
    try {
      fn();
    } finally {
      queueMicrotask(() => {
        this.syncDepth = Math.max(0, this.syncDepth - 1);
      });
    }
  }

  private syncSiteAppearance(mech: SiteThemeMechanism, appearance: Appearance) {
    if (!this.siteThemeSaved) this.siteThemeSaved = captureSiteTheme(mech);
    this.withSiteSyncGuard(() => writeSiteAppearance(mech, appearance));
  }

  private recolorSvgFilters() {
    for (const el of document.querySelectorAll(
      "svg stop, svg feFlood, svg feDropShadow, svg feComponentTransfer",
    )) {
      if (el instanceof SVGElement)
        this.recolorSvgFilterOrStop(el, getComputedStyle(el));
    }
  }

  private handleSiteAppearanceChange() {
    if (!this.siteTheme || !this.dualRemaps || !this.status.applied) return;
    const next = readSiteAppearance(this.siteTheme);
    if (next === this.status.appearance) return;
    const nextRemap = this.dualRemaps[next];
    if (!nextRemap) return;

    // The user toggled the site's own theme control, so keep their mode on revert.
    this.siteThemeSaved = null;
    this.remap = nextRemap;
    this.updateTokenSets(nextRemap);
    this.status = { ...this.status, appearance: next };
    if (this.theme) this.overrides.attach(this.theme, next);

    this.recolorSvgFilters();
    for (const ref of this.touched) {
      const el = ref.deref();
      if (el) this.queue.add(el);
    }
    for (const el of allElements(document.body ?? document.documentElement))
      this.queue.add(el);
    this.flush(40);

    // Follow-up SVG pass in case the site's framework updates filter nodes asynchronously.
    if (this.svgReflushTimer !== null) cancelAnimationFrame(this.svgReflushTimer);
    this.svgReflushTimer = requestAnimationFrame(() => {
      this.svgReflushTimer = null;
      if (this.status.applied) this.recolorSvgFilters();
    });

    chrome.runtime
      .sendMessage({ type: "site-appearance-changed", appearance: next })
      .catch(() => {});
  }

  private isTokenRadius(px: number) {
    for (const r of this.tokenRadii) if (Math.abs(px - r) <= 1) return true;
    return false;
  }

  private isTokenColor(hex: string) {
    if (this.tokenColors.has(hex)) return true;
    for (const tokenHex of this.tokenColors)
      if (distance(hex, tokenHex) <= 6) return true;
    return false;
  }

  private canvasColor() {
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      const c = toRgba(getComputedStyle(el).backgroundColor);
      if (c && c.alpha >= 0.9) return c.hex;
    }
    return this.sample?.page ?? "#ffffff";
  }

  /** The font the site itself uses, when it's one ThemeSpace knows. */
  siteFont() {
    return this.scan?.theme.fonts.body;
  }

  /** The site's own colors, read before any theme touches them. */
  siteSample() {
    window.__themespaceEarly?.();
    return this.sample ?? collect();
  }

  apply(theme: Theme, appearance: AppearanceChoice, label: string) {
    this.pauseTransitions();
    window.__themespaceEarly?.();
    if (!this.sample || !this.status.applied) {
      this.release();
      this.sample = collect();
      this.scan = themeFromScan(this.sample);
      this.siteTheme = detectSiteTheme(this.scan.appearance);
    }
    this.theme = theme;
    const scan = this.scan!;
    // Capture the original canvas color before rewriting any :root custom properties.
    this.canvas ??= this.canvasColor();
    // Never touch color-scheme: it re-resolves the site's own light-dark() colors
    // underneath us. Scrollbars are themed directly instead.
    const formats = this.sample.tokenFormats ?? {};
    const text = scan.anchors.find((x) => x.role === "foreground")?.color;
    const dual = Boolean(
      this.siteTheme && theme.modes.dark && theme.modes.light,
    );

    let remap: Remap;
    if (dual) {
      const mech = this.siteTheme!;
      if (appearance === "auto" && this.siteThemeSaved) {
        const saved = this.siteThemeSaved;
        this.siteThemeSaved = null;
        this.withSiteSyncGuard(() => restoreSiteTheme(saved));
      }
      const activeAppearance: Appearance =
        appearance === "auto" ? readSiteAppearance(mech) : appearance;
      const darkRemap = planRemap(scan, theme, "dark");
      const lightRemap = planRemap(scan, theme, "light");
      this.dualRemaps = { dark: darkRemap, light: lightRemap };
      remap = this.remap = this.dualRemaps[activeAppearance];

      // Clear any inline :root properties from an earlier single-mode apply so
      // the dual-mode stylesheet can switch cleanly when the site toggles theme.
      for (const prop of [...this.rootSaved.keys()]) this.restoreRoot(prop);

      this.dualCss = (dark, light) =>
        buildDualModeCss(mech, dark, light, {
          tokenFormats: formats,
          canvas: this.canvas!,
          textAnchor: text,
        });
      const css = this.dualCss(darkRemap, lightRemap);
      if (!this.themeSheet) this.themeSheet = new CSSStyleSheet();
      this.themeSheet.replaceSync(css);
      if (!document.adoptedStyleSheets.includes(this.themeSheet)) {
        document.adoptedStyleSheets = [
          ...document.adoptedStyleSheets,
          this.themeSheet,
        ];
      }
      if (appearance !== "auto") {
        this.syncSiteAppearance(mech, activeAppearance);
      }
      // Notify sites observing html[style] (e.g. canvas/WebGL renderers reading CSS vars).
      this.setRoot("--ts-applied", `${label}:${activeAppearance}`);
      this.updateTokenSets(remap);
    } else {
      this.dualRemaps = null;
      if (this.themeSheet) {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
          (s) => s !== this.themeSheet,
        );
      }
      if (this.siteThemeSaved) {
        const saved = this.siteThemeSaved;
        this.siteThemeSaved = null;
        this.withSiteSyncGuard(() => restoreSiteTheme(saved));
      }
      remap = this.remap = planRemap(scan, theme, appearance);
      // Restore any custom properties overridden by a previous theme that aren't in the new one.
      const nextTokenNames = new Set([
        ...Object.keys(remap.tokens),
        ...Object.keys(remap.customTokens),
        ...Object.keys(remap.style.radiusTokens),
        ...Object.keys(remap.style.shadowTokens),
      ]);
      for (const prop of [...this.rootSaved.keys()]) {
        if (prop.startsWith("--") && !nextTokenNames.has(prop))
          this.restoreRoot(prop);
      }
      for (const [name, value] of Object.entries(remap.tokens)) {
        this.setRoot(
          name,
          formats[name] === "bare-hsl" ? bareHsl(value) : value,
        );
      }
      for (const [name, { value }] of Object.entries(remap.customTokens)) {
        this.setRoot(name, value);
      }
      for (const [name, value] of Object.entries(remap.style.radiusTokens)) {
        this.setRoot(name, value);
      }
      for (const [name, value] of Object.entries(remap.style.shadowTokens)) {
        this.setRoot(name, value);
      }
      this.updateTokenSets(remap);
      // Recolor the canvas itself: html's background, else body's, else the browser's white.
      const track = remap.color(this.canvas, "bg");
      this.setRoot("background-color", track);
      if (text)
        this.setRoot(
          "scrollbar-color",
          `${mixHex(remap.color(text, "text"), track, 0.55)} ${track}`,
        );
    }

    // Toggle reduced-motion stylesheet when the theme disables motion.
    if (remap.style.motion === 0) {
      if (!this.stillSheet) {
        this.stillSheet = new CSSStyleSheet();
        this.stillSheet.replaceSync(
          "*,*::before,*::after{transition-duration:0.001ms!important;animation-duration:0.001ms!important}",
        );
      }
      if (!document.adoptedStyleSheets.includes(this.stillSheet))
        document.adoptedStyleSheets = [
          ...document.adoptedStyleSheets,
          this.stillSheet,
        ];
    } else if (this.stillSheet) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== this.stillSheet,
      );
    }
    const tier =
      scan.tokens.some((t) => t.role === "background") ||
      Object.keys(remap.customTokens).length >= 4
        ? "tokens"
        : "computed";
    // Recolor SVG filters & gradient stops first so backdrop-filter buttons update on frame 1.
    this.recolorSvgFilters();
    // <html> too: sites often set their text color there. Its background is the canvas, above.
    this.queue.add(document.documentElement);
    for (const el of allElements(document.body ?? document.documentElement))
      this.queue.add(el);
    this.flush(40);
    // In dual-mode, a framework (e.g. React) may update SVG filters on the next frame
    // after we sync the site's theme attribute.
    if (dual && appearance !== "auto") {
      if (this.svgReflushTimer !== null)
        cancelAnimationFrame(this.svgReflushTimer);
      this.svgReflushTimer = requestAnimationFrame(() => {
        this.svgReflushTimer = null;
        if (this.status.applied) this.recolorSvgFilters();
      });
    }
    if (!this.observer) {
      this.observer = new MutationObserver((records) => {
        const siteEl = this.siteTheme
          ? siteThemeElement(this.siteTheme.target)
          : null;
        const themeAttr =
          this.siteTheme?.kind === "attr" ? this.siteTheme.attr : "class";
        let siteToggled = false;
        for (const record of records) {
          if (record.type === "attributes") {
            const el = record.target as Element;
            if (
              this.siteTheme &&
              this.dualRemaps &&
              el === siteEl &&
              record.attributeName === themeAttr
            ) {
              if (this.syncDepth === 0) siteToggled = true;
              continue;
            }
            if (record.attributeName === "class") {
              // The site restyled this element: its originals are stale.
              this.restore(el);
              this.queue.add(el);
            } else if (record.attributeName === "style" && !this.intact(el)) {
              // The site rewrote the style attribute and dropped our values. Start over
              // from what it set; there's nothing of ours left to put back.
              this.forget(el);
              this.queue.add(el);
            }
          }
          for (const node of record.addedNodes)
            if (node instanceof Element)
              for (const el of allElements(node)) this.queue.add(el);
        }
        if (siteToggled) this.handleSiteAppearanceChange();
        this.schedule();
      });
      const attributeFilter = ["class", "style"];
      if (
        this.siteTheme?.kind === "attr" &&
        !attributeFilter.includes(this.siteTheme.attr)
      ) {
        attributeFilter.push(this.siteTheme.attr);
      }
      this.observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter,
      });
    }
    this.status = { applied: true, label, appearance: remap.appearance, tier };
  }

  /** Suspend CSS transitions while colors change, so reads never see an in-between color. */
  private pauseTransitions() {
    if (!this.calm) {
      this.calm = new CSSStyleSheet();
      this.calm.replaceSync("*,*::before,*::after{transition:none!important}");
    }
    const sheets = document.adoptedStyleSheets;
    if (!sheets.includes(this.calm))
      document.adoptedStyleSheets = [...sheets, this.calm];
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.queue.size) return this.pauseTransitions();
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
          (s) => s !== this.calm,
        );
      }),
    );
  }

  private setRoot(prop: string, value: string) {
    const root = document.documentElement.style;
    if (!this.rootSaved.has(prop))
      this.rootSaved.set(prop, {
        value: root.getPropertyValue(prop),
        priority: root.getPropertyPriority(prop),
      });
    root.setProperty(prop, value, "important");
  }

  private restoreRoot(prop: string) {
    const saved = this.rootSaved.get(prop);
    if (!saved) return;
    const root = document.documentElement.style;
    if (saved.value) root.setProperty(prop, saved.value, saved.priority);
    else root.removeProperty(prop);
    this.rootSaved.delete(prop);
  }

  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    const run = () => {
      this.scheduled = false;
      this.flush();
    };
    // Background tabs throttle rAF; finish promptly with setTimeout when hidden.
    if (document.hidden) setTimeout(run, 0);
    else requestAnimationFrame(run);
  }

  /** Recolor queued elements in slices so large pages stay responsive. */
  private flush(budgetMs = 16) {
    if (this.touched.size > 20_000)
      for (const ref of this.touched)
        if (!ref.deref()) this.touched.delete(ref);
    const started = performance.now();
    for (const el of this.queue) {
      this.queue.delete(el);
      this.recolor(el);
      if (performance.now() - started > budgetMs) return this.schedule();
    }
  }

  /** What the site itself sets for this property: recorded original, else current value. */
  private original(el: Element, style: CSSStyleDeclaration, prop: string) {
    return this.originals.get(el)?.get(prop) ?? style.getPropertyValue(prop);
  }

  /** The site's own text color for an element, looking through inheritance from recolored parents. */
  private originalColor(el: Element) {
    for (let node: Element | null = el; node; node = node.parentElement) {
      const recorded = this.originals.get(node)?.get("color");
      if (recorded) return recorded;
      const parent = node.parentElement;
      const value = getComputedStyle(node).color;
      if (!parent || getComputedStyle(parent).color !== value) return value;
    }
    return getComputedStyle(el).color;
  }

  /** The effective background behind an element, compositing translucent layers bottom-to-top. */
  private backdrop(el: Element, themed: boolean) {
    const layers: Rgba[] = [];
    let base: string | null = null;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const c = toRgba(
        themed
          ? style.backgroundColor
          : this.original(node, style, "background-color"),
      );
      if (!c || c.alpha === 0) continue;
      if (c.alpha >= 0.98) {
        base = c.hex;
        break;
      }
      layers.push(c);
    }
    if (!base) {
      const page =
        this.scan?.anchors.find((a) => a.role === "background")?.color ??
        "#ffffff";
      base = themed && this.remap ? this.remap.color(page, "bg") : page;
    }
    let out = base;
    for (let i = layers.length - 1; i >= 0; i--)
      out = mixHex(out, layers[i].hex, layers[i].alpha);
    return out;
  }

  private setAttr(el: Element, name: string, value: string) {
    let attrs = this.savedAttrs.get(el);
    if (!attrs) this.savedAttrs.set(el, (attrs = new Map()));
    if (!attrs.has(name)) attrs.set(name, el.getAttribute(name));
    el.setAttribute(name, value);
  }

  private restoreAttr(el: Element, name: string) {
    const attrs = this.savedAttrs.get(el);
    if (!attrs || !attrs.has(name)) return;
    const prev = attrs.get(name)!;
    if (prev === null) el.removeAttribute(name);
    else el.setAttribute(name, prev);
    attrs.delete(name);
    if (!attrs.size) this.savedAttrs.delete(el);
  }

  /** Force Chromium to repaint elements referencing an SVG <filter> via url(#id). */
  private invalidateFilter(el: Element) {
    const filter = el.closest("filter");
    if (!filter) return;
    const prev = filter.getAttribute("primitiveUnits");
    filter.setAttribute(
      "primitiveUnits",
      prev === "objectBoundingBox" ? "userSpaceOnUse" : "objectBoundingBox",
    );
    if (prev === null) filter.removeAttribute("primitiveUnits");
    else filter.setAttribute("primitiveUnits", prev);
  }

  /** Recolor SVG gradient stops, filter floods, and linear RGB tint transfers. */
  private recolorSvgFilterOrStop(el: SVGElement, style: CSSStyleDeclaration) {
    const remap = this.remap;
    if (!remap) return;
    const tag = el.tagName.toLowerCase();
    if (tag === "stop") {
      const own = this.originals.get(el);
      const value = this.original(el, style, "stop-color");
      const c = value ? toRgba(value) : null;
      if (c && c.alpha > 0 && (own?.has("stop-color") || !this.isTokenColor(c.hex))) {
        const next = remap.color(c.hex, "bg");
        if (next === c.hex) this.restoreProp(el, "stop-color");
        else this.setProp(el, "stop-color", value, formatColor({ hex: next, alpha: c.alpha }));
      }
      return;
    }
    if (tag === "feflood" || tag === "fedropshadow") {
      const own = this.originals.get(el);
      const value = this.original(el, style, "flood-color");
      const c = value ? toRgba(value) : null;
      if (c && c.alpha > 0 && (own?.has("flood-color") || !this.isTokenColor(c.hex))) {
        const next = remap.color(c.hex, "bg");
        if (next === c.hex) this.restoreProp(el, "flood-color");
        else this.setProp(el, "flood-color", value, formatColor({ hex: next, alpha: c.alpha }));
        this.invalidateFilter(el);
      }
      return;
    }
    if (tag === "fecomponenttransfer") {
      const funcs = ["feFuncR", "feFuncG", "feFuncB"].map((name) =>
        [...el.children].find((c) => c.tagName.toLowerCase() === name.toLowerCase()),
      );
      if (funcs.some((f) => !f || f.getAttribute("type") !== "linear")) return;
      const [fr, fg, fb] = funcs as Element[];
      let orig = this.origTransfers.get(el);
      if (!orig) {
        const nums = [fr, fg, fb].map((f) => ({
          s: parseFloat(f.getAttribute("slope") ?? "1"),
          i: parseFloat(f.getAttribute("intercept") ?? "0"),
        }));
        if (nums.some((n) => !Number.isFinite(n.s) || !Number.isFinite(n.i) || n.s < 0 || n.i < 0))
          return;
        const sums = nums.map((n) => n.s + n.i);
        const maxSum = Math.max(...sums);
        if (maxSum <= 0.02 || maxSum > 1.02) return;
        const ks = nums
          .map((n, idx) => (sums[idx] > 0.05 ? n.s / sums[idx] : null))
          .filter((v): v is number => v !== null);
        if (!ks.length || Math.max(...ks) - Math.min(...ks) > 0.03) return;
        const k = ks.reduce((a, b) => a + b, 0) / ks.length;
        orig = { hex: toHex(sums.map((v) => v * 255)), k };
        this.origTransfers.set(el, orig);
      }
      const next = remap.color(orig.hex, "bg");
      if (next === orig.hex) {
        for (const f of [fr, fg, fb]) {
          this.restoreAttr(f, "slope");
          this.restoreAttr(f, "intercept");
        }
      } else {
        const rgb = channels(next);
        [fr, fg, fb].forEach((f, idx) => {
          const sum = rgb[idx] / 255;
          this.setAttr(f, "slope", String(sum * orig!.k));
          this.setAttr(f, "intercept", String(sum * (1 - orig!.k)));
        });
      }
      this.invalidateFilter(el);
    }
  }

  private recolor(el: Element) {
    const remap = this.remap;
    this.overrides.seen(el);
    if (
      !remap ||
      isSkipped(el) ||
      !(el instanceof HTMLElement || el instanceof SVGElement)
    )
      return;
    const style = getComputedStyle(el);
    if (el instanceof SVGElement) {
      const svgTag = el.tagName.toLowerCase();
      if (
        svgTag === "stop" ||
        svgTag === "feflood" ||
        svgTag === "fedropshadow" ||
        svgTag === "fecomponenttransfer"
      ) {
        this.recolorSvgFilterOrStop(el, style);
        return;
      }
    }
    const own = this.originals.get(el);
    const parent =
      el.parentElement ?? (el.getRootNode() as ShadowRoot).host ?? null;
    const parentStyle = parent ? getComputedStyle(parent) : null;
    const currentColor = style.getPropertyValue("color");
    const ownColor = this.original(el, style, "color");
    const props =
      el instanceof SVGElement ? [...colorProps, ...svgProps] : colorProps;
    const changes = new Map<string, { from: string; to: string | null }>();
    for (const [prop, channel] of props) {
      if (prop === "background-color" && el === document.documentElement)
        continue;
      const value = this.original(el, style, prop);
      if (!value || value === "none" || value.startsWith("url(")) continue;
      // Inherited from a parent we've already recolored (or will): nothing to do here.
      if (
        !own?.has(prop) &&
        parentStyle?.getPropertyValue(prop) === value &&
        // Also `background: inherit` and friends: a value we just set on the parent.
        (inherited.has(prop) ||
          (parent && this.originals.get(parent)?.has(prop)))
      )
        continue;
      // SVG fill/stroke following currentColor already track the element's text color.
      if (prop === "fill" || prop === "stroke") {
        const attr = el.getAttribute(prop)?.trim().toLowerCase();
        if (attr === "currentcolor") continue;
        if (!own?.has(prop) && !attr && (value === ownColor || value === currentColor))
          continue;
      }
      // Text fill, borders, outlines, and underlines that follow currentColor track the text color.
      // Check both original and current computed color so switching themes never poisons them.
      if (
        prop === "-webkit-text-fill-color" &&
        (value === ownColor || (!own?.has(prop) && value === currentColor))
      )
        continue;
      if (
        prop !== "color" &&
        prop !== "background-color" &&
        !inherited.has(prop)
      ) {
        if (value === ownColor || (!own?.has(prop) && value === currentColor))
          continue;
        const side = prop.startsWith("border-")
          ? prop.replace("-color", "")
          : prop.startsWith("outline")
            ? "outline"
            : null;
        if (
          side &&
          (style.getPropertyValue(`${side}-style`) === "none" ||
            !parseFloat(style.getPropertyValue(`${side}-width`)))
        )
          continue;
      }
      const color = toRgba(value);
      if (!color || color.alpha === 0) continue;
      // Already themed through the site's own tokens.
      if (!own?.has(prop) && this.isTokenColor(color.hex)) continue;
      const next = remap.color(color.hex, channel);
      changes.set(prop, {
        from: value,
        to:
          next === color.hex
            ? null
            : formatColor({ hex: next, alpha: color.alpha }),
      });
    }
    // Gradients are colors too: recolor their stops, leave images alone.
    const image = this.original(el, style, "background-image");
    if (image.includes("gradient(") && !image.includes("url(")) {
      // Gradient text (background-clip: text) is text, not a backdrop.
      const clipped =
        style.getPropertyValue("background-clip") === "text" ||
        style.getPropertyValue("-webkit-background-clip") === "text";
      let moved = false;
      const next = image.replace(colorFunction, (match) => {
        const c = toRgba(match);
        if (!c) return match;
        if (
          !own?.has("background-image") &&
          c.alpha > 0 &&
          this.isTokenColor(c.hex)
        )
          return match;
        const hex = remap.color(c.hex, clipped ? "text" : "bg");
        if (hex === c.hex) return match;
        moved = true;
        return formatColor({ hex, alpha: c.alpha });
      });
      changes.set("background-image", { from: image, to: moved ? next : null });
    }
    for (const [prop, { from, to }] of changes) {
      if (to === null) this.restoreProp(el, prop);
      else this.setProp(el, prop, from, to);
    }
    if (el instanceof HTMLElement && el !== document.documentElement && el !== document.body) {
      this.restyleElement(el, style, own);
    }
    this.keepReadable(el);
  }

  /** Apply theme border-radius and flat-shadow style overrides to controls and cards. */
  private restyleElement(
    el: HTMLElement,
    style: CSSStyleDeclaration,
    own: Map<string, string> | undefined,
  ) {
    const remap = this.remap;
    if (!remap) return;
    if (remap.style.radius !== null) {
      const origRaw = this.original(el, style, "border-radius");
      const origPx = parseFloat(origRaw);
      const curPx = parseFloat(style.borderTopLeftRadius);
      const bg = toRgba(style.backgroundColor);
      const hasBorder =
        style.borderTopStyle !== "none" && parseFloat(style.borderTopWidth) > 0;
      const hasBox = (bg !== null && bg.alpha >= 0.15) || hasBorder;
      const control =
        isButton(el) ||
        isInput(el) ||
        (el.tagName === "A" && hasBox);
      const card =
        !control &&
        hasBox &&
        Number.isFinite(origPx) &&
        origPx >= 2 &&
        origPx <= 28;
      if (control || card) {
        const rect = el.getBoundingClientRect();
        const minDim = Math.min(rect.width, rect.height);
        // Leave circular avatars, icon dots, and full pills untouched.
        const isCircleOrPill =
          minDim > 0 &&
          Number.isFinite(origPx) &&
          origPx >= minDim * 0.45 &&
          (origPx >= 16 || Math.abs(rect.width - rect.height) < 2);
        if (!isCircleOrPill) {
          const alreadyFromToken =
            !own?.has("border-radius") &&
            Number.isFinite(curPx) &&
            this.isTokenRadius(curPx);
          if (!alreadyFromToken) {
            const nextR = control
              ? remap.style.radius
              : Math.round(remap.style.radius * 1.35);
            this.setProp(el, "border-radius", origRaw, `${nextR}px`);
          }
          // If a control wraps a backdrop-filter glass layer with a hardcoded polygon clip-path,
          // clip the parent to the new border-radius so rounded corners stay crisp.
          if (control && remap.style.radius > 0 && el.querySelector("[style*='clip-path']")) {
            this.setProp(
              el,
              "overflow",
              this.original(el, style, "overflow"),
              "hidden",
            );
          }
        }
      }
    } else if (own?.has("border-radius")) {
      this.restoreProp(el, "border-radius");
      if (own.has("overflow")) this.restoreProp(el, "overflow");
    } else if (own?.has("overflow")) {
      this.restoreProp(el, "overflow");
    }

    if (remap.style.shadow === 0) {
      const origShadow = this.original(el, style, "box-shadow");
      if (origShadow && origShadow !== "none")
        this.setProp(el, "box-shadow", origShadow, "none");
    } else if (own?.has("box-shadow")) {
      this.restoreProp(el, "box-shadow");
    }
  }

  /** Text keeps at least the contrast it had on the site (up to 4.5:1) against its new background. */
  private keepReadable(el: HTMLElement | SVGElement) {
    let hasText = false;
    for (const node of el.childNodes)
      if (node.nodeType === Node.TEXT_NODE && node.textContent!.trim())
        hasText = true;
    if (!hasText) return;
    const original = this.originalColor(el);
    const before = toRgba(original);
    const now = toRgba(getComputedStyle(el).color);
    if (!before || !now || now.alpha < 0.5) return;
    const want = Math.min(
      4.5,
      contrastRatio(before.hex, this.backdrop(el, false)),
    );
    const bg = this.backdrop(el, true);
    if (contrastRatio(now.hex, bg) >= want) return;
    // Button text on a button is a pair the theme chose on purpose.
    const mode = this.status.appearance ?? this.remap!.appearance;
    if (
      this.theme &&
      (this.pair?.theme !== this.theme || this.pair.mode !== mode)
    )
      this.pair = { theme: this.theme, mode, ...resolve(this.theme, mode) };
    const pair = this.pair as unknown as Record<string, string> | null;
    if (
      pair &&
      distance(now.hex, pair.accentForeground) <= 6 &&
      distance(bg, pair.accentFill) <= 24
    )
      return;
    const toward =
      contrastRatio("#ffffff", bg) > contrastRatio("#000000", bg)
        ? "#ffffff"
        : "#000000";
    let fixed = now.hex;
    for (let step = 1; step <= 20 && contrastRatio(fixed, bg) < want; step++)
      fixed = mixHex(now.hex, toward, step / 20);
    this.setProp(
      el,
      "color",
      original,
      formatColor({ hex: fixed, alpha: now.alpha }),
    );
  }

  private setProp(
    el: HTMLElement | SVGElement,
    prop: string,
    original: string,
    value: string,
  ) {
    const owner = this.overrides.active ? this.overrides.owns(el, prop) : null;
    if (owner === "all") return this.restoreProp(el, prop);
    const through = owner === "state";
    if (through && !this.stateSheet) this.stateSheet = this.makeStateSheet();
    const name = through ? `--tso-${prop.replace(/^-+/, "")}` : prop;
    let originals = this.originals.get(el);
    if (!originals) this.originals.set(el, (originals = new Map()));
    if (!originals.has(prop)) originals.set(prop, original);
    let saved = this.saved.get(el);
    if (!saved) {
      this.saved.set(el, (saved = new Map()));
      if (!this.refs.has(el)) {
        const ref = new WeakRef<Element>(el);
        this.refs.set(el, ref);
        this.touched.add(ref);
      }
    }
    if (!saved.has(name))
      saved.set(name, {
        value: el.style.getPropertyValue(name),
        priority: el.style.getPropertyPriority(name),
      });
    el.style.setProperty(name, value, "important");
    if (through) {
      const marks = new Set(el.getAttribute(STATE_ATTR)?.split(" "));
      marks.delete("");
      marks.add(name.slice(2));
      el.setAttribute(STATE_ATTR, [...marks].join(" "));
    }
    let applied = this.applied.get(el);
    if (!applied) this.applied.set(el, (applied = new Map()));
    // Store the browser's serialization, which is what we'll read back.
    applied.set(name, el.style.getPropertyValue(name));
  }

  private stateSheet: CSSStyleSheet | null = null;
  /** Zero specificity, so any of the person's state rules outranks it. */
  private makeStateSheet() {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      [...colorProps, ...svgProps, ["background-image"], ["border-radius"], ["box-shadow"]]
        .map(([prop]) => {
          const name = `tso-${prop.replace(/^-+/, "")}`;
          return `:where([${STATE_ATTR}~="${name}"]){${prop}:var(--${name})!important}`;
        })
        .join(""),
    );
    document.adoptedStyleSheets = [sheet, ...document.adoptedStyleSheets];
    return sheet;
  }

  /** Whether every value we set on this element is still there (our own writes are). */
  private intact(el: Element) {
    const applied = this.applied.get(el);
    if (!applied || !(el instanceof HTMLElement || el instanceof SVGElement))
      return true;
    for (const [prop, value] of applied)
      if (el.style.getPropertyValue(prop) !== value) return false;
    return true;
  }

  private forget(el: Element) {
    this.saved.delete(el);
    this.originals.delete(el);
    this.applied.delete(el);
  }

  private restoreProp(el: Element, prop: string) {
    const through = `--tso-${prop.replace(/^-+/, "")}`;
    if (this.saved.get(el)?.has(through)) {
      this.restoreName(el, through, prop);
      const marks = (el.getAttribute(STATE_ATTR) ?? "")
        .split(" ")
        .filter((m) => m && m !== through.slice(2));
      if (marks.length) el.setAttribute(STATE_ATTR, marks.join(" "));
      else el.removeAttribute(STATE_ATTR);
    }
    this.restoreName(el, prop, prop);
  }
  private restoreName(el: Element, name: string, prop: string) {
    const saved = this.saved.get(el)?.get(name);
    if (!saved || !(el instanceof HTMLElement || el instanceof SVGElement))
      return;
    if (saved.value) el.style.setProperty(name, saved.value, saved.priority);
    else el.style.removeProperty(name);
    this.saved.get(el)!.delete(name);
    this.originals.get(el)?.delete(prop);
    this.applied.get(el)?.delete(name);
  }

  private restore(el: Element) {
    for (const name of [...(this.saved.get(el)?.keys() ?? [])])
      if (name.startsWith("--tso-")) {
        this.restoreName(el, name, name);
        el.removeAttribute(STATE_ATTR);
      } else this.restoreProp(el, name);
    this.forget(el);
  }

  /** Remove every change and forget what we read. */
  private release() {
    this.observer?.disconnect();
    this.observer = null;
    this.queue.clear();
    for (const ref of this.touched) {
      const el = ref.deref();
      if (el) this.restore(el);
    }
    this.touched.clear();
    this.refs = new WeakMap();
    for (const [el, attrs] of this.savedAttrs) {
      for (const [name, prev] of attrs) {
        if (prev === null) el.removeAttribute(name);
        else el.setAttribute(name, prev);
      }
      this.invalidateFilter(el);
    }
    this.savedAttrs.clear();
    this.origTransfers = new WeakMap();
    if (this.svgReflushTimer !== null) {
      cancelAnimationFrame(this.svgReflushTimer);
      this.svgReflushTimer = null;
    }
    if (this.stateSheet) {
      const sheet = this.stateSheet;
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== sheet,
      );
      this.stateSheet = null;
    }
    if (this.stillSheet) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== this.stillSheet,
      );
    }
    if (this.themeSheet) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== this.themeSheet,
      );
    }
    if (this.siteThemeSaved) {
      const saved = this.siteThemeSaved;
      this.siteThemeSaved = null;
      restoreSiteTheme(saved);
    }
    const root = document.documentElement.style;
    for (const [prop, s] of this.rootSaved) {
      if (s.value) root.setProperty(prop, s.value, s.priority);
      else root.removeProperty(prop);
    }
    this.rootSaved.clear();
    this.tokenColors.clear();
    this.tokenRadii.clear();
    this.dualRemaps = null;
    this.siteTheme = null;
    this.remap = null;
    this.sample = null;
    this.scan = null;
    this.canvas = null;
  }

  revert() {
    this.pauseTransitions();
    this.overrides.detach();
    this.release();
    this.status = { applied: false };
  }

  private dualCss: ((dark: Remap, light: Remap) => string) | null = null;

  /** Show a person's rules, giving back or taking over whatever changed hands. */
  setOverrides(raw: unknown) {
    if (!this.theme || !this.status.applied) return;
    if (!this.overrides.active && Array.isArray(raw) && !raw.length) {
      this.overrides.attach(this.theme, this.status.appearance!);
      return;
    }
    this.pauseTransitions();
    const release = () => {
      if (!this.overrides.active) return;
      for (const el of allElements(document.documentElement))
        if (this.overrides.matches(el)) this.restore(el);
    };
    release();
    this.overrides.set(raw, this.theme);
    release();
    this.overrides.attach(this.theme, this.status.appearance!);
    for (const el of allElements(document.documentElement)) this.queue.add(el);
    this.flush(40);
  }

  /** The color a property paints: its own, or the first color of a gradient. */
  private paint(value: string) {
    if (!value || value === "none" || value.startsWith("url(")) return null;
    const first = value.includes("gradient(")
      ? (value.match(colorFunction)?.[0] ?? "")
      : value;
    const color = first ? toRgba(first) : null;
    return color && color.alpha > 0 ? color : null;
  }

  /** For one element: every color it shows, and the theme value behind each. */
  inspect(el: Element): Provenance[] {
    const theme = this.theme,
      scan = this.scan,
      appearance = this.status.appearance;
    if (!theme || !scan || !appearance || !this.remap) return [];
    this.pauseTransitions();
    type Look = Provenance & { node: Element; css: string; channel: Channel };
    const looks: Look[] = [];
    const add = (node: Element, css: string, label: string, channel: Channel) => {
      const shown = this.paint(getComputedStyle(node).getPropertyValue(css));
      if (!shown) return false;
      looks.push({
        prop: css,
        label,
        color: shown.hex,
        role: null,
        ...(node === el ? {} : { from: node }),
        node,
        css,
        channel,
      });
      return true;
    };
    const ground = (node: Element) =>
      add(node, "background-image", node === el ? "Background" : "Behind it", "bg") ||
      add(node, "background-color", node === el ? "Background" : "Behind it", "bg");
    for (let node: Element | null = el; node; node = node.parentElement ?? ((node.getRootNode() as ShadowRoot).host ?? null))
      if (ground(node)) break;
    const style = getComputedStyle(el);
    const graphic = el instanceof SVGElement;
    if (graphic) {
      add(el, "fill", "Fill", "text");
      add(el, "stroke", "Line", "text");
    } else if (el.textContent?.trim() || el.matches("input, textarea, select") || el.querySelector("svg"))
      add(el, "color", "Text", "text");
    for (const side of ["top", "right", "bottom", "left"])
      if (
        parseFloat(style.getPropertyValue(`border-${side}-width`)) &&
        style.getPropertyValue(`border-${side}-style`) !== "none"
      ) {
        add(el, `border-${side}-color`, "Border", "border");
        break;
      }

    const read = (look: Look, remap: Remap) => {
      // The canvas is painted by us, from the page's own color.
      if (look.node === document.documentElement && look.css === "background-color")
        return remap.color(this.canvas ?? "#ffffff", "bg");
      return (
        this.paint(getComputedStyle(look.node).getPropertyValue(look.css))?.hex ?? look.color
      );
    };
    // Values written onto elements one by one: the element's own, and any an
    // ancestor passes down. Each trial replays them exactly as theming would.
    const written: { el: HTMLElement | SVGElement; name: string; original: string; channel: Channel }[] = [];
    for (const { node, css, channel } of looks)
      for (let n: Element | null = node; n; n = inherited.has(css) ? (n.parentElement ?? (n.getRootNode() as ShadowRoot).host ?? null) : null) {
        const original = this.originals.get(n)?.get(css);
        const through = `--tso-${css.replace(/^-+/, "")}`;
        const name = this.saved.get(n)?.has(through) ? through : css;
        if (
          original !== undefined &&
          (n instanceof HTMLElement || n instanceof SVGElement) &&
          !written.some((w) => w.el === n && w.name === name)
        )
          written.push({ el: n, name, original, channel });
      }
    const replay = (remap: Remap, use: () => void) => {
      const before = written.map(
        ({ el, name }) => [el.style.getPropertyValue(name), el.style.getPropertyPriority(name)] as const,
      );
      for (const { el, name, original, channel } of written)
        el.style.setProperty(
          name,
          original.replace(colorFunction, (match) => {
            const c = toRgba(match);
            return c
              ? formatColor({ hex: remap.color(c.hex, channel), alpha: c.alpha })
              : match;
          }),
          "important",
        );
      use();
      written.forEach(({ el, name }, i) => {
        const [value, priority] = before[i];
        if (value) el.style.setProperty(name, value, priority);
        else el.style.removeProperty(name);
      });
    };
    const root = document.documentElement.style;
    const formats = this.sample?.tokenFormats ?? {};
    const trial = (changed: Theme, use: (remap: Remap) => void) => {
      const remap = planRemap(scan, changed, appearance);
      if (this.dualRemaps && this.dualCss && this.themeSheet) {
        const before = this.dualCss(this.dualRemaps.dark, this.dualRemaps.light);
        this.themeSheet.replaceSync(
          this.dualCss(
            appearance === "dark" ? remap : this.dualRemaps.dark,
            appearance === "light" ? remap : this.dualRemaps.light,
          ),
        );
        replay(remap, () => use(remap));
        this.themeSheet.replaceSync(before);
        return;
      }
      const values: [string, string][] = [
        ...Object.entries(remap.tokens).map(([n, v]): [string, string] => [
          n,
          formats[n] === "bare-hsl" ? bareHsl(v) : v,
        ]),
        ...Object.entries(remap.customTokens).map(([n, v]): [string, string] => [n, v.value]),
      ];
      const before = values.map(
        ([n]) => [n, root.getPropertyValue(n), root.getPropertyPriority(n)] as const,
      );
      for (const [n, v] of values) root.setProperty(n, v, "important");
      replay(remap, () => use(remap));
      for (const [n, v, priority] of before)
        if (v) root.setProperty(n, v, priority);
        else root.removeProperty(n);
    };
    // The same replay with nothing changed, so only the change itself can show.
    let normal: string[] = [];
    trial(theme, (remap) => {
      normal = looks.map((look) => read(look, remap));
    });
    const moved = looks.map(() => ({ role: null as string | null, by: 8 }));
    const palette = theme.modes[appearance]!;
    const now = resolve(theme, appearance);
    for (const [role] of themeColors) {
      // Far from the current value, so a real dependency can't be missed.
      const far = toHex(channels(now[role]).map((c) => (c + 128) % 256));
      const changed: Theme = {
        ...theme,
        modes: {
          ...theme.modes,
          [appearance]: {
            ...palette,
            ...(role in palette ? { [role]: far } : {}),
            overrides: {
              ...palette.overrides,
              ...(role in palette ? {} : { [role]: far }),
            },
          },
        },
      };
      trial(changed, (remap) =>
        looks.forEach((look, i) => {
          const next = read(look, remap);
          if (distance(next, normal[i]) <= 8) return;
          // Landing near the trial color means it's the value itself, which
          // outranks anything merely derived from it (automatic button text
          // moves with the button, but has its own value).
          const by =
            distance(next, normal[i]) + (distance(next, far) < 90 ? 10_000 : 0) +
            // With no button color of its own, a theme's buttons use the accent.
            // Either would work; Buttons is the one that changes only buttons.
            (role === "accentFill" && look.channel === "bg" ? 1000 : 0);
          if (by > moved[i].by) moved[i] = { role, by };
        }),
      );
    }
    return looks.map(({ node, css, channel: _c, ...look }, i) => ({
      ...look,
      role:
        this.overrides.owns(node, css) === "all" ? null : moved[i].role,
    }));
  }

  /** What a resting override currently decides on an element. */
  overridden(el: Element, prop: string) {
    return this.overrides.owns(el, prop) === "all";
  }

  getStatus() {
    return this.status;
  }
}

declare global {
  interface Window {
    __themespaceCompanion?: Engine;
    __themespaceEarly?: () => void;
  }
}

// Injected on demand and by registered content scripts; only the first copy listens.
if (!window.__themespaceCompanion) {
  const engine = (window.__themespaceCompanion = new Engine());
  const fonts = new FontLayer();
  let activeTheme: Theme | null = null;
  // A person can ask for fonts on a page with no theme, until they leave it.
  let fontsOnly = false;
  const showFonts = (raw: unknown, asked = false) => {
    const choice = parseFontChoice(raw);
    if (!activeTheme) {
      if (asked) fontsOnly = choice.mode !== "sync";
      return fontsOnly ? fonts.apply(resolveFonts(choice)) : fonts.clear();
    }
    const { body, ...rest } = activeTheme.fonts;
    // Syncing a font the site already uses leaves the site's copy alone.
    const own =
      choice.mode === "sync" && body && body === engine.siteFont()
        ? { heading: rest.heading, ui: rest.ui, mono: rest.mono }
        : null;
    if (!own) return fonts.apply(resolveFonts(choice, activeTheme));
    fonts.apply(
      Object.fromEntries(Object.entries(own).filter(([, family]) => family)),
    );
  };
  chrome.runtime.onMessage.addListener(
    (message: EngineMessage, _sender, reply: (value: unknown) => void) => {
      try {
        if (message.type === "ts:scan")
          reply({ sample: fonts.without(() => engine.siteSample()) });
        else if (message.type === "ts:apply") {
          engine.overrides.set(message.rules, message.theme);
          const apply = () =>
            engine.apply(message.theme, message.appearance, message.label);
          // The first apply reads the page, which must be the site's own.
          if (fonts.showing && !engine.getStatus().applied) fonts.without(apply);
          else apply();
          engine.setOverrides(message.rules);
          activeTheme = message.theme;
          showFonts(message.fonts);
          reply(engine.getStatus());
        } else if (message.type === "ts:revert") {
          engine.revert();
          activeTheme = null;
          fontsOnly = false;
          fonts.clear();
          reply(engine.getStatus());
        } else if (message.type === "ts:rules") {
          engine.setOverrides(message.rules);
          reply(engine.getStatus());
        } else if (message.type === "ts:own-font") {
          fonts.changed(message.family);
          reply(engine.getStatus());
        } else if (message.type === "ts:fonts") {
          showFonts(message.fonts, message.asked);
          reply(engine.getStatus());
        } else if (message.type === "ts:status") reply(engine.getStatus());
      } catch (error) {
        reply({
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return false;
    },
  );
  // Let the background apply this site's pinned theme.
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  if (window === window.top)
    scheme.addEventListener("change", () => {
      chrome.runtime
        .sendMessage({ type: "scheme", dark: scheme.matches })
        .catch(() => {});
    });
  chrome.runtime
    .sendMessage({ type: "engine-ready", dark: scheme.matches })
    .then((reply) => {
      if (!reply?.value) window.__themespaceEarly?.();
    })
    .catch(() => window.__themespaceEarly?.());
}
