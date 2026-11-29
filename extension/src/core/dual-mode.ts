import type { Appearance } from "../../../web/lib/theme";
import { bareHsl, mixHex } from "./color";
import type { Remap } from "./remap";

/**
 * Describes how a multi-theme website switches between dark and light modes.
 * Detected once from the untouched page's stylesheets and DOM attributes/classes.
 */
export type SiteThemeMechanism =
  | {
      kind: "attr";
      target: "html" | "body";
      attr: string;
      darkValue: string;
      lightValue: string;
      /** True when an unset/auto attribute follows prefers-color-scheme. */
      unsetFollowsMedia: boolean;
      /** Mode used when the attribute is unset (and prefers-color-scheme isn't used). */
      defaultAppearance: Appearance;
    }
  | {
      kind: "class";
      target: "html" | "body";
      darkClass: string;
      lightClass: string | null;
      systemClass?: string | null;
      unsetFollowsMedia: boolean;
      defaultAppearance: Appearance;
    };

export type DualModeCssOptions = {
  tokenFormats?: Record<string, "color" | "bare-hsl">;
  canvas: string;
  textAnchor?: string;
};

const safeIdent = /^[a-zA-Z0-9_-]+$/;

function formatModeDecls(
  remap: Remap,
  opts: DualModeCssOptions,
  includeCanvas: boolean,
): string {
  const formats = opts.tokenFormats ?? {};
  const lines: string[] = [];
  for (const [name, value] of Object.entries(remap.tokens)) {
    const formatted = formats[name] === "bare-hsl" ? bareHsl(value) : value;
    lines.push(`${name}:${formatted}!important;`);
  }
  for (const [name, { value }] of Object.entries(remap.customTokens)) {
    lines.push(`${name}:${value}!important;`);
  }
  if (includeCanvas) {
    const track = remap.color(opts.canvas, "bg");
    lines.push(`background-color:${track}!important;`);
    if (opts.textAnchor) {
      lines.push(
        `scrollbar-color:${mixHex(remap.color(opts.textAnchor, "text"), track, 0.55)} ${track}!important;`,
      );
    }
  }
  return lines.join("");
}

function formatSharedStyleDecls(remap: Remap): string {
  const lines: string[] = [];
  for (const [name, value] of Object.entries(remap.style.radiusTokens)) {
    lines.push(`${name}:${value}!important;`);
  }
  for (const [name, value] of Object.entries(remap.style.fontTokens)) {
    lines.push(`${name}:${value}!important;`);
  }
  for (const [name, value] of Object.entries(remap.style.shadowTokens)) {
    lines.push(`${name}:${value}!important;`);
  }
  return lines.join("");
}

function wrapRule(
  target: "html" | "body",
  htmlSelector: string,
  bodySelector: string,
  tokenAndCanvasDecls: string,
  tokenOnlyDecls: string,
): string {
  if (target === "html") {
    return tokenAndCanvasDecls ? `${htmlSelector}{${tokenAndCanvasDecls}}` : "";
  }
  const parts: string[] = [];
  if (tokenAndCanvasDecls)
    parts.push(`html:root:has(>${bodySelector}){${tokenAndCanvasDecls}}`);
  if (tokenOnlyDecls) parts.push(`${bodySelector}{${tokenOnlyDecls}}`);
  return parts.join("\n");
}

/**
 * Build a dual-mode CSS stylesheet that injects BOTH dark and light ThemeSpace
 * tokens scoped to the website's own dark/light selector mechanism.
 *
 * Because both palettes live in an adopted stylesheet (without inline :root
 * color overrides blocking them), clicking the website's own theme toggle
 * switches instantaneously between ThemeSpace Dark and ThemeSpace Light.
 */
export function buildDualModeCss(
  mech: SiteThemeMechanism,
  dark: Remap,
  light: Remap,
  opts: DualModeCssOptions,
): string {
  if (mech.kind === "attr") {
    if (
      !safeIdent.test(mech.attr) ||
      !safeIdent.test(mech.darkValue) ||
      !safeIdent.test(mech.lightValue)
    )
      return "";
  } else {
    if (
      !safeIdent.test(mech.darkClass) ||
      (mech.lightClass && !safeIdent.test(mech.lightClass))
    )
      return "";
  }

  const darkFull = formatModeDecls(dark, opts, true);
  const lightFull = formatModeDecls(light, opts, true);
  const darkTokensOnly = formatModeDecls(dark, opts, false);
  const lightTokensOnly = formatModeDecls(light, opts, false);
  const shared = formatSharedStyleDecls(dark);

  const rules: string[] = [];
  if (shared) {
    rules.push(
      mech.target === "body"
        ? `html:root,body{${shared}}`
        : `html:root{${shared}}`,
    );
  }

  const emitUnset = (htmlUnset: string, bodyUnset: string) => {
    const defFull = mech.defaultAppearance === "dark" ? darkFull : lightFull;
    const defTokens =
      mech.defaultAppearance === "dark" ? darkTokensOnly : lightTokensOnly;
    const defRule = wrapRule(
      mech.target,
      htmlUnset,
      bodyUnset,
      defFull,
      defTokens,
    );
    if (defRule) rules.push(defRule);
    if (mech.unsetFollowsMedia) {
      const mediaDark = wrapRule(
        mech.target,
        htmlUnset,
        bodyUnset,
        darkFull,
        darkTokensOnly,
      );
      const mediaLight = wrapRule(
        mech.target,
        htmlUnset,
        bodyUnset,
        lightFull,
        lightTokensOnly,
      );
      if (mediaDark)
        rules.push(`@media (prefers-color-scheme:dark){${mediaDark}}`);
      if (mediaLight)
        rules.push(`@media (prefers-color-scheme:light){${mediaLight}}`);
    }
  };

  if (mech.kind === "attr") {
    const dAttr = `[${mech.attr}="${mech.darkValue}"]`;
    const lAttr = `[${mech.attr}="${mech.lightValue}"]`;
    const uAttr = `:not(${dAttr}):not(${lAttr})`;
    const darkRule = wrapRule(
      mech.target,
      `html:root${dAttr}`,
      `body${dAttr}`,
      darkFull,
      darkTokensOnly,
    );
    const lightRule = wrapRule(
      mech.target,
      `html:root${lAttr}`,
      `body${lAttr}`,
      lightFull,
      lightTokensOnly,
    );
    if (darkRule) rules.push(darkRule);
    if (lightRule) rules.push(lightRule);
    emitUnset(`html:root${uAttr}`, `body${uAttr}`);
  } else {
    const dCls = `.${mech.darkClass}`;
    const darkRule = wrapRule(
      mech.target,
      `html:root${dCls}`,
      `body${dCls}`,
      darkFull,
      darkTokensOnly,
    );
    if (darkRule) rules.push(darkRule);
    if (mech.lightClass) {
      const lCls = `.${mech.lightClass}`;
      const uCls = `:not(${dCls}):not(${lCls})`;
      const lightRule = wrapRule(
        mech.target,
        `html:root${lCls}`,
        `body${lCls}`,
        lightFull,
        lightTokensOnly,
      );
      if (lightRule) rules.push(lightRule);
      emitUnset(`html:root${uCls}`, `body${uCls}`);
    } else {
      const lightRule = wrapRule(
        mech.target,
        `html:root:not(${dCls})`,
        `body:not(${dCls})`,
        lightFull,
        lightTokensOnly,
      );
      if (lightRule) rules.push(lightRule);
    }
  }

  return rules.join("\n");
}
