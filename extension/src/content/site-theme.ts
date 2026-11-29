import type { Appearance } from "../../../web/lib/theme";
import type { SiteThemeMechanism } from "../core/dual-mode";

export type SavedSiteTheme =
  | {
      kind: "attr";
      target: "html" | "body";
      attr: string;
      prevValue: string | null;
    }
  | {
      kind: "class";
      target: "html" | "body";
      darkClass: string;
      lightClass: string | null;
      hadDark: boolean;
      hadLight: boolean;
    };

const KNOWN_THEME_ATTRS = [
  "data-theme",
  "data-color-mode",
  "data-bs-theme",
  "data-color-scheme",
  "data-mode",
  "data-appearance",
];

const CLASS_PAIRS: [string, string][] = [
  ["dark", "light"],
  ["theme-dark", "theme-light"],
  ["dark-mode", "light-mode"],
  ["dark-theme", "light-theme"],
];

const ATTR_PATTERN =
  /\[([a-z][a-z0-9_-]*)\s*=\s*["']?(dark|light)["']?\]/gi;

export function siteThemeElement(
  target: "html" | "body",
): HTMLElement | null {
  return target === "body" ? document.body : document.documentElement;
}

/**
 * Inspect accessible stylesheets and DOM attributes/classes to detect whether
 * the website natively supports switching between dark and light themes.
 */
export function detectSiteTheme(
  scannedAppearance: Appearance,
): SiteThemeMechanism | null {
  type AttrHits = {
    dark: boolean;
    light: boolean;
    htmlHits: number;
    bodyHits: number;
  };
  const attrs = new Map<string, AttrHits>();
  type ClassHits = {
    dark: boolean;
    light: boolean;
    htmlHits: number;
    bodyHits: number;
    descendantDarkHits: number;
  };
  const classes = new Map<string, ClassHits>();
  for (const [darkCls] of CLASS_PAIRS) {
    classes.set(darkCls, {
      dark: false,
      light: false,
      htmlHits: 0,
      bodyHits: 0,
      descendantDarkHits: 0,
    });
  }

  let hasPrefersColorSchemeMedia = false;

  const inspectSelector = (selectorText: string, inColorSchemeMedia: boolean) => {
    for (const rawPart of selectorText.split(",")) {
      const sel = rawPart.trim();
      if (!sel) continue;

      if (
        inColorSchemeMedia &&
        /(?:^|[\s>+~])(?:html|:root|body)(?:$|[\s.:#\[>+~])/i.test(sel)
      ) {
        hasPrefersColorSchemeMedia = true;
      }

      const targetsBodyOnly =
        /\bbody(?=[.#\[]|$)/i.test(sel) &&
        !/(?:^|[\s>+~])(?:html|:root)(?:$|[\s.:#\[>+~])/i.test(sel);

      // Attribute-based theme selectors, e.g. :root[data-theme="dark"]
      ATTR_PATTERN.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = ATTR_PATTERN.exec(sel))) {
        const attr = match[1].toLowerCase();
        const mode = match[2].toLowerCase();
        if (!attr.startsWith("data-") && attr !== "theme") continue;
        // Skip attributes scoped strictly to non-root elements (e.g. button[data-theme="dark"]).
        const before = sel.slice(0, match.index);
        const prefixToken = before.match(/([a-zA-Z0-9_-]+)$/)?.[1]?.toLowerCase();
        if (prefixToken && prefixToken !== "html" && prefixToken !== "root" && prefixToken !== "body") {
          continue;
        }
        let hit = attrs.get(attr);
        if (!hit) {
          hit = { dark: false, light: false, htmlHits: 0, bodyHits: 0 };
          attrs.set(attr, hit);
        }
        if (mode === "dark") hit.dark = true;
        else hit.light = true;
        if (targetsBodyOnly) hit.bodyHits++;
        else hit.htmlHits++;
      }

      // Class-based theme selectors, e.g. html.dark, :root.dark, .dark .card
      for (const [darkCls, lightCls] of CLASS_PAIRS) {
        const hit = classes.get(darkCls)!;
        const rootDarkRe = new RegExp(
          `(?:^|[\\s>+~])(?:html|:root|body)\\.${darkCls}(?=[\\s.:#\\[>+~]|$)`,
          "i",
        );
        const rootLightRe = new RegExp(
          `(?:^|[\\s>+~])(?:html|:root|body)\\.${lightCls}(?=[\\s.:#\\[>+~]|$)`,
          "i",
        );
        if (rootDarkRe.test(sel)) {
          hit.dark = true;
          if (targetsBodyOnly) hit.bodyHits++;
          else hit.htmlHits++;
        } else if (
          new RegExp(
            `^(?::is\\(|:where\\()?\\.${darkCls}(?:\\))?[\\s>+~]`,
            "i",
          ).test(sel)
        ) {
          hit.descendantDarkHits++;
        }
        if (rootLightRe.test(sel)) {
          hit.light = true;
          if (targetsBodyOnly) hit.bodyHits++;
          else hit.htmlHits++;
        }
      }
    }
  };

  const walk = (rules: CSSRuleList, inColorSchemeMedia = false) => {
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if ("selectorText" in rule && "style" in rule) {
        inspectSelector((rule as CSSStyleRule).selectorText, inColorSchemeMedia);
      } else if ("cssRules" in rule) {
        const nextMedia =
          inColorSchemeMedia ||
          (rule.type === CSSRule.MEDIA_RULE &&
            /prefers-color-scheme\s*:/i.test(
              (rule as CSSMediaRule).conditionText ?? "",
            ));
        try {
          walk((rule as CSSGroupingRule).cssRules, nextMedia);
        } catch {
          /* skip unreadable nested rules */
        }
      }
    }
  };

  for (let i = 0; i < document.styleSheets.length; i++) {
    try {
      const rules = document.styleSheets[i].cssRules;
      if (rules) walk(rules);
    } catch {
      /* cross-origin stylesheet */
    }
  }

  const html = document.documentElement;
  const body = document.body;

  // 1. Prefer attribute-based mechanisms seen in stylesheets (both dark+light, or known attr).
  let bestAttr: { attr: string; hit: AttrHits; score: number } | null = null;
  for (const [attr, hit] of attrs) {
    const isKnown = KNOWN_THEME_ATTRS.includes(attr);
    const hasBoth = hit.dark && hit.light;
    if (!hasBoth && !isKnown) continue;
    const onDom =
      html.hasAttribute(attr) || Boolean(body?.hasAttribute(attr));
    const score =
      (hasBoth ? 10 : 0) +
      (isKnown ? 5 : 0) +
      (onDom ? 4 : 0) +
      Math.min(5, hit.htmlHits + hit.bodyHits);
    if (!bestAttr || score > bestAttr.score) bestAttr = { attr, hit, score };
  }

  if (bestAttr) {
    const { attr, hit } = bestAttr;
    const target: "html" | "body" =
      body?.hasAttribute(attr) && !html.hasAttribute(attr)
        ? "body"
        : hit.bodyHits > 0 && hit.htmlHits === 0
          ? "body"
          : "html";
    const curVal = siteThemeElement(target)?.getAttribute(attr)?.toLowerCase();
    const defaultAppearance: Appearance =
      curVal === "dark" || curVal === "light"
        ? !hit.dark && hit.light
          ? "dark"
          : hit.dark && !hit.light
            ? "light"
            : scannedAppearance
        : scannedAppearance;
    return {
      kind: "attr",
      target,
      attr,
      darkValue: "dark",
      lightValue: "light",
      unsetFollowsMedia: hasPrefersColorSchemeMedia,
      defaultAppearance,
    };
  }

  // Check if html or body already carries a known dark/light theme attribute (e.g. from cross-origin CSS).
  for (const attr of KNOWN_THEME_ATTRS) {
    for (const target of ["html", "body"] as const) {
      const el = siteThemeElement(target);
      const val = el?.getAttribute(attr)?.trim().toLowerCase();
      if (val === "dark" || val === "light") {
        return {
          kind: "attr",
          target,
          attr,
          darkValue: "dark",
          lightValue: "light",
          unsetFollowsMedia: hasPrefersColorSchemeMedia,
          defaultAppearance: scannedAppearance,
        };
      }
    }
  }

  // 2. Class-based mechanisms (e.g. Tailwind html.dark, .theme-dark / .theme-light).
  for (const [darkClass, lightClass] of CLASS_PAIRS) {
    const hit = classes.get(darkClass)!;
    const htmlHasDark = html.classList.contains(darkClass);
    const htmlHasLight = html.classList.contains(lightClass);
    const bodyHasDark = Boolean(body?.classList.contains(darkClass));
    const bodyHasLight = Boolean(body?.classList.contains(lightClass));
    const domSignal = htmlHasDark || htmlHasLight || bodyHasDark || bodyHasLight;
    const cssSignal =
      hit.dark ||
      (hit.light && domSignal) ||
      hit.descendantDarkHits >= 3;
    if (!domSignal && !cssSignal) continue;

    const target: "html" | "body" =
      (bodyHasDark || bodyHasLight) && !htmlHasDark && !htmlHasLight
        ? "body"
        : hit.bodyHits > 0 && hit.htmlHits === 0 && hit.descendantDarkHits === 0
          ? "body"
          : "html";
    const usesLightClass = hit.light || htmlHasLight || bodyHasLight;
    return {
      kind: "class",
      target,
      darkClass,
      lightClass: usesLightClass ? lightClass : null,
      unsetFollowsMedia: usesLightClass && hasPrefersColorSchemeMedia,
      defaultAppearance: usesLightClass ? scannedAppearance : "light",
    };
  }

  return null;
}

/** Read the website's currently active dark/light mode according to its detected mechanism. */
export function readSiteAppearance(mech: SiteThemeMechanism): Appearance {
  const el = siteThemeElement(mech.target);
  if (mech.kind === "attr") {
    const raw = el?.getAttribute(mech.attr)?.trim().toLowerCase();
    if (raw === mech.darkValue) return "dark";
    if (raw === mech.lightValue) return "light";
    if (mech.unsetFollowsMedia && typeof matchMedia === "function") {
      if (matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
      if (matchMedia("(prefers-color-scheme: light)").matches) return "light";
    }
    return mech.defaultAppearance;
  }
  if (el?.classList.contains(mech.darkClass)) return "dark";
  if (mech.lightClass && el?.classList.contains(mech.lightClass)) return "light";
  if (!mech.lightClass) return "light";
  if (mech.unsetFollowsMedia && typeof matchMedia === "function") {
    if (matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    if (matchMedia("(prefers-color-scheme: light)").matches) return "light";
  }
  return mech.defaultAppearance;
}

/** Snapshot the website's current theme attribute/classes before we modify them. */
export function captureSiteTheme(mech: SiteThemeMechanism): SavedSiteTheme {
  const el = siteThemeElement(mech.target);
  if (mech.kind === "attr") {
    return {
      kind: "attr",
      target: mech.target,
      attr: mech.attr,
      prevValue: el?.getAttribute(mech.attr) ?? null,
    };
  }
  return {
    kind: "class",
    target: mech.target,
    darkClass: mech.darkClass,
    lightClass: mech.lightClass,
    hadDark: Boolean(el?.classList.contains(mech.darkClass)),
    hadLight: Boolean(
      mech.lightClass && el?.classList.contains(mech.lightClass),
    ),
  };
}

/** Sync the website's native theme attribute/classes to the given appearance. */
export function writeSiteAppearance(
  mech: SiteThemeMechanism,
  appearance: Appearance,
): void {
  const el = siteThemeElement(mech.target);
  if (!el) return;
  if (mech.kind === "attr") {
    const next = appearance === "dark" ? mech.darkValue : mech.lightValue;
    if (el.getAttribute(mech.attr) !== next) el.setAttribute(mech.attr, next);
    return;
  }
  if (appearance === "dark") {
    el.classList.add(mech.darkClass);
    if (mech.lightClass) el.classList.remove(mech.lightClass);
  } else {
    el.classList.remove(mech.darkClass);
    if (mech.lightClass) el.classList.add(mech.lightClass);
  }
}

/** Restore the website's original theme attribute/classes on revert. */
export function restoreSiteTheme(saved: SavedSiteTheme): void {
  const el = siteThemeElement(saved.target);
  if (!el) return;
  if (saved.kind === "attr") {
    if (saved.prevValue === null) el.removeAttribute(saved.attr);
    else el.setAttribute(saved.attr, saved.prevValue);
    return;
  }
  el.classList.toggle(saved.darkClass, saved.hadDark);
  if (saved.lightClass) el.classList.toggle(saved.lightClass, saved.hadLight);
}
