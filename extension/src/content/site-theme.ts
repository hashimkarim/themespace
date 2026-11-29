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
      systemClass: string | null;
      hadDark: boolean;
      hadLight: boolean;
      hadSystem: boolean;
    };

const KNOWN_THEME_ATTRS = [
  "data-theme",
  "data-color-mode",
  "data-bs-theme",
  "data-color-scheme",
  "data-mode",
  "data-appearance",
];

const CLASS_PAIRS: [string, string, string | null][] = [
  ["dark", "light", "system"],
  ["theme-dark", "theme-light", "theme-system"],
  ["dark-mode", "light-mode", null],
  ["dark-theme", "light-theme", null],
  [
    "skin-theme-clientpref-night",
    "skin-theme-clientpref-day",
    "skin-theme-clientpref-os",
  ],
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
    rootScopedHits: number;
  };
  const attrs = new Map<string, AttrHits>();
  type ClassHits = {
    dark: boolean;
    light: boolean;
    system: boolean;
    htmlHits: number;
    bodyHits: number;
    descendantDarkHits: number;
  };
  const classes = new Map<string, ClassHits>();
  for (const [darkCls] of CLASS_PAIRS) {
    classes.set(darkCls, {
      dark: false,
      light: false,
      system: false,
      htmlHits: 0,
      bodyHits: 0,
      descendantDarkHits: 0,
    });
  }

  let hasPrefersColorSchemeMedia = false;

  const inspectSelector = (
    selectorText: string,
    inColorSchemeMedia: boolean,
  ) => {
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
        // Skip attributes scoped to non-root elements (e.g. button[data-theme="dark"]).
        const before = sel.slice(0, match.index);
        const prefixToken = before
          .match(/([a-zA-Z0-9_-]+)$/)?.[1]
          ?.toLowerCase();
        const explicitRoot =
          prefixToken === "html" ||
          prefixToken === "root" ||
          prefixToken === "body";
        if (prefixToken && !explicitRoot) continue;
        // Unknown attributes (like library toast widgets e.g. [data-sonner-theme="dark"])
        // must be explicitly scoped to html, :root, or body to count as a site theme.
        const isKnown = KNOWN_THEME_ATTRS.includes(attr);
        if (!isKnown && !explicitRoot) continue;

        let hit = attrs.get(attr);
        if (!hit) {
          hit = {
            dark: false,
            light: false,
            htmlHits: 0,
            bodyHits: 0,
            rootScopedHits: 0,
          };
          attrs.set(attr, hit);
        }
        if (mode === "dark") hit.dark = true;
        else hit.light = true;
        if (explicitRoot) hit.rootScopedHits++;
        if (targetsBodyOnly) hit.bodyHits++;
        else hit.htmlHits++;
      }

      // Class-based theme selectors, e.g. html.dark, :root.dark, :where(.dark, .dark *), .dark .card
      for (const [darkCls, lightCls, sysCls] of CLASS_PAIRS) {
        const hit = classes.get(darkCls)!;
        const rootDarkRe = new RegExp(
          `(?:^|[\\s>+~(])(?:html|:root|body)\\.${darkCls}(?=[\\s,.:#\\[>+~)]|$)`,
          "i",
        );
        const rootLightRe = new RegExp(
          `(?:^|[\\s>+~(])(?:html|:root|body)\\.${lightCls}(?=[\\s,.:#\\[>+~)]|$)`,
          "i",
        );
        if (rootDarkRe.test(sel)) {
          hit.dark = true;
          if (targetsBodyOnly) hit.bodyHits++;
          else hit.htmlHits++;
        } else if (
          new RegExp(
            `(?:^|[\\s>+~(])\\.${darkCls}(?=[\\s,>+~)]|$)`,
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
        if (
          sysCls &&
          new RegExp(
            `(?:^|[\\s>+~(])(?:html|:root|body)?\\.${sysCls}(?=[\\s,.:#\\[>+~)]|$)`,
            "i",
          ).test(sel)
        ) {
          hit.system = true;
          if (inColorSchemeMedia) hasPrefersColorSchemeMedia = true;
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

  // Score best attribute candidate.
  let bestAttr: { mech: SiteThemeMechanism; score: number } | null = null;
  for (const [attr, hit] of attrs) {
    const isKnown = KNOWN_THEME_ATTRS.includes(attr);
    const hasBoth = hit.dark && hit.light;
    if (!hasBoth && !isKnown) continue;
    const onDom = html.hasAttribute(attr) || Boolean(body?.hasAttribute(attr));
    const score =
      (onDom ? 20 : 0) +
      (hasBoth ? 10 : 0) +
      (isKnown ? 6 : 0) +
      (hit.rootScopedHits > 0 ? 4 : 0) +
      Math.min(5, hit.htmlHits + hit.bodyHits);
    if (!bestAttr || score > bestAttr.score) {
      const target: "html" | "body" =
        body?.hasAttribute(attr) && !html.hasAttribute(attr)
          ? "body"
          : hit.bodyHits > 0 && hit.htmlHits === 0
            ? "body"
            : "html";
      const curVal = siteThemeElement(target)
        ?.getAttribute(attr)
        ?.toLowerCase();
      const defaultAppearance: Appearance =
        curVal === "dark" || curVal === "light"
          ? !hit.dark && hit.light
            ? "dark"
            : hit.dark && !hit.light
              ? "light"
              : scannedAppearance
          : scannedAppearance;
      bestAttr = {
        score,
        mech: {
          kind: "attr",
          target,
          attr,
          darkValue: "dark",
          lightValue: "light",
          unsetFollowsMedia: hasPrefersColorSchemeMedia,
          defaultAppearance,
        },
      };
    }
  }

  // Fallback for known dark/light attributes already on html/body (e.g. cross-origin CSS).
  if (!bestAttr) {
    for (const attr of KNOWN_THEME_ATTRS) {
      for (const target of ["html", "body"] as const) {
        const el = siteThemeElement(target);
        const val = el?.getAttribute(attr)?.trim().toLowerCase();
        if (
          val === "dark" ||
          val === "light" ||
          val === "auto" ||
          val === "system" ||
          val === "light dark"
        ) {
          bestAttr = {
            score: 24,
            mech: {
              kind: "attr",
              target,
              attr,
              darkValue: "dark",
              lightValue: "light",
              unsetFollowsMedia:
                hasPrefersColorSchemeMedia ||
                val === "auto" ||
                val === "system" ||
                val === "light dark",
              defaultAppearance: scannedAppearance,
            },
          };
          break;
        }
      }
      if (bestAttr) break;
    }
  }

  // Score best class candidate (Tailwind .dark/.light/.system, Wikipedia skin-theme-clientpref-*, etc.).
  let bestClass: { mech: SiteThemeMechanism; score: number } | null = null;
  for (const [darkClass, lightClass, sysClass] of CLASS_PAIRS) {
    const hit = classes.get(darkClass)!;
    const htmlHasDark = html.classList.contains(darkClass);
    const htmlHasLight = html.classList.contains(lightClass);
    const htmlHasSys = Boolean(sysClass && html.classList.contains(sysClass));
    const bodyHasDark = Boolean(body?.classList.contains(darkClass));
    const bodyHasLight = Boolean(body?.classList.contains(lightClass));
    const bodyHasSys = Boolean(sysClass && body?.classList.contains(sysClass));
    const domSignal =
      htmlHasDark ||
      htmlHasLight ||
      htmlHasSys ||
      bodyHasDark ||
      bodyHasLight ||
      bodyHasSys;
    const cssSignal =
      hit.dark || (hit.light && domSignal) || hit.descendantDarkHits >= 3;
    if (!domSignal && !cssSignal) continue;

    const target: "html" | "body" =
      (bodyHasDark || bodyHasLight || bodyHasSys) &&
      !htmlHasDark &&
      !htmlHasLight &&
      !htmlHasSys
        ? "body"
        : hit.bodyHits > 0 && hit.htmlHits === 0 && hit.descendantDarkHits === 0
          ? "body"
          : "html";
    const hasSystem = Boolean(
      sysClass && (htmlHasSys || bodyHasSys || hit.system),
    );
    const usesLightClass =
      hit.light ||
      htmlHasLight ||
      bodyHasLight ||
      hasSystem ||
      (scannedAppearance === "dark" &&
        !htmlHasDark &&
        !bodyHasDark &&
        hasPrefersColorSchemeMedia);
    const score =
      (domSignal ? 22 : 0) +
      (hit.dark ? 8 : 0) +
      (hit.light ? 4 : 0) +
      (hasSystem ? 4 : 0) +
      (hit.descendantDarkHits >= 3 ? 5 : 0);
    if (!bestClass || score > bestClass.score) {
      bestClass = {
        score,
        mech: {
          kind: "class",
          target,
          darkClass,
          lightClass: usesLightClass ? lightClass : null,
          systemClass: hasSystem ? sysClass : null,
          unsetFollowsMedia:
            usesLightClass && (hasPrefersColorSchemeMedia || hasSystem),
          defaultAppearance: usesLightClass ? scannedAppearance : "light",
        },
      };
    }
  }

  if (bestAttr && bestClass) {
    return bestAttr.score >= bestClass.score ? bestAttr.mech : bestClass.mech;
  }
  return bestAttr?.mech ?? bestClass?.mech ?? null;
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
  if (
    mech.systemClass &&
    el?.classList.contains(mech.systemClass) &&
    typeof matchMedia === "function"
  ) {
    if (matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    if (matchMedia("(prefers-color-scheme: light)").matches) return "light";
  }
  if (!mech.lightClass && !mech.systemClass) return "light";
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
    systemClass: mech.systemClass ?? null,
    hadDark: Boolean(el?.classList.contains(mech.darkClass)),
    hadLight: Boolean(
      mech.lightClass && el?.classList.contains(mech.lightClass),
    ),
    hadSystem: Boolean(
      mech.systemClass && el?.classList.contains(mech.systemClass),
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
  if (mech.systemClass) el.classList.remove(mech.systemClass);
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
  if (saved.systemClass)
    el.classList.toggle(saved.systemClass, saved.hadSystem);
}
