import { parseColor, toHex, type Rgba } from "../core/color";
import {
  knownTokens,
  type CustomToken,
  type ScanSample,
  type StyleTokens,
  type Swatch,
} from "../core/scan";

const skip = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "IMG",
  "VIDEO",
  "CANVAS",
  "IFRAME",
  "PICTURE",
  "SOURCE",
  "META",
  "LINK",
  "HEAD",
  "BR",
]);
export const isSkipped = (el: Element) => skip.has(el.tagName);

let canvasContext: CanvasRenderingContext2D | null | undefined;
const normalized = new Map<string, Rgba | null>();

function parseAlpha(raw?: string): number {
  if (!raw) return 1;
  const t = raw.trim();
  if (t === "none") return 0;
  const n = t.endsWith("%") ? parseFloat(t) / 100 : parseFloat(t);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
}

function linearToSrgb255(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255;
}

function oklabToSrgb(L: number, a: number, b: number, alpha: number): Rgba {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = linearToSrgb255(
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
  );
  const g = linearToSrgb255(
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
  );
  const bl = linearToSrgb255(
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  );
  return { hex: toHex([r, g, bl]), alpha };
}

/** Exact sRGB conversion for modern CSS color spaces without premultiplied-alpha canvas loss. */
function parseModernColor(value: string): Rgba | null {
  const text = value.trim().toLowerCase();
  const srgb = /^color\(\s*srgb\s+([^/)]+?)(?:\s*\/\s*([^)]+))?\)$/.exec(text);
  if (srgb) {
    const parts = srgb[1].trim().split(/\s+/);
    if (parts.length !== 3) return null;
    const rgb = parts.map((p) => {
      if (p === "none") return 0;
      const n = p.endsWith("%") ? parseFloat(p) / 100 : parseFloat(p);
      return Number.isFinite(n) ? n * 255 : NaN;
    });
    if (rgb.some((n) => !Number.isFinite(n))) return null;
    return { hex: toHex(rgb), alpha: parseAlpha(srgb[2]) };
  }
  const oklab = /^oklab\(\s*([^/)]+?)(?:\s*\/\s*([^)]+))?\)$/.exec(text);
  if (oklab) {
    const parts = oklab[1].trim().split(/\s+/);
    if (parts.length !== 3) return null;
    const num = (p: string, scale: number) =>
      p === "none"
        ? 0
        : p.endsWith("%")
          ? (parseFloat(p) / 100) * scale
          : parseFloat(p);
    const L = num(parts[0], 1);
    const a = num(parts[1], 0.4);
    const b = num(parts[2], 0.4);
    if (!Number.isFinite(L) || !Number.isFinite(a) || !Number.isFinite(b))
      return null;
    return oklabToSrgb(L, a, b, parseAlpha(oklab[2]));
  }
  const oklch = /^oklch\(\s*([^/)]+?)(?:\s*\/\s*([^)]+))?\)$/.exec(text);
  if (oklch) {
    const parts = oklch[1].trim().split(/\s+/);
    if (parts.length !== 3) return null;
    const L =
      parts[0] === "none"
        ? 0
        : parts[0].endsWith("%")
          ? parseFloat(parts[0]) / 100
          : parseFloat(parts[0]);
    const C =
      parts[1] === "none"
        ? 0
        : parts[1].endsWith("%")
          ? (parseFloat(parts[1]) / 100) * 0.4
          : parseFloat(parts[1]);
    let H = 0;
    if (parts[2] !== "none") {
      if (parts[2].endsWith("rad")) H = parseFloat(parts[2]);
      else if (parts[2].endsWith("turn"))
        H = parseFloat(parts[2]) * Math.PI * 2;
      else if (parts[2].endsWith("grad"))
        H = (parseFloat(parts[2]) * Math.PI) / 200;
      else H = (parseFloat(parts[2]) * Math.PI) / 180;
    }
    if (!Number.isFinite(L) || !Number.isFinite(C) || !Number.isFinite(H))
      return null;
    return oklabToSrgb(L, C * Math.cos(H), C * Math.sin(H), parseAlpha(oklch[2]));
  }
  return null;
}

/** Normalize any CSS color (oklab, oklch, color(), lab) to sRGB hex + alpha. */
export function toRgba(value: string): Rgba | null {
  const direct = parseColor(value);
  if (direct) return direct;
  if (normalized.has(value)) return normalized.get(value)!;
  const modern = parseModernColor(value);
  if (modern) {
    normalized.set(value, modern);
    return modern;
  }
  if (canvasContext === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    canvasContext = canvas.getContext("2d", { willReadFrequently: true });
  }
  let out: Rgba | null = null;
  if (canvasContext) {
    canvasContext.clearRect(0, 0, 1, 1);
    canvasContext.fillStyle = "#010203";
    canvasContext.fillStyle = value;
    canvasContext.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvasContext.getImageData(0, 0, 1, 1).data;
    out = parseColor(`rgba(${r}, ${g}, ${b}, ${a / 255})`);
  }
  normalized.set(value, out);
  return out;
}

export const isButton = (el: Element) =>
  el.tagName === "BUTTON" ||
  el.getAttribute("role") === "button" ||
  (el.tagName === "INPUT" &&
    ["submit", "button", "reset"].includes((el as HTMLInputElement).type));
export const isInput = (el: Element) =>
  (el.tagName === "INPUT" && !isButton(el)) ||
  el.tagName === "TEXTAREA" ||
  el.tagName === "SELECT";

/** Every element in the document, including open shadow roots. */
export function* allElements(root: ParentNode = document): Generator<Element> {
  if (root instanceof Element) yield root;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node as Element;
    yield el;
    if (el.shadowRoot) yield* allElements(el.shadowRoot);
  }
}

function add(map: Map<string, number>, hex: string, weight: number) {
  map.set(hex, (map.get(hex) ?? 0) + weight);
}
const swatches = (map: Map<string, number>, limit = 12): Swatch[] =>
  [...map]
    .map(([hex, weight]) => ({ hex, weight }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit);

/** The opaque background actually behind a point on screen. */
function backgroundAt(x: number, y: number): string | null {
  for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
    const c = toRgba(getComputedStyle(el).backgroundColor);
    if (c && c.alpha >= 0.9) return c.hex;
  }
  // Nothing opaque: the browser's default canvas shows through.
  return document.elementFromPoint(x, y) ? "#ffffff" : null;
}

const bareHslPattern =
  /^\d+(?:\.\d+)?(?:deg|rad|grad|turn)?[\s,]+\d+(?:\.\d+)?%[\s,]+\d+(?:\.\d+)?%(?:\s*\/\s*[\d.]+%?)?$/i;

function matchesRootSelector(selectorText: string): boolean {
  for (const part of selectorText.split(",")) {
    const sel = part.trim();
    if (!sel || sel.includes("::")) continue;
    try {
      if (document.documentElement.matches(sel)) return true;
    } catch {
      /* ignore unsupported pseudo-selectors like :host */
    }
  }
  return false;
}

/** Collect every active CSS custom property name declared on rules matching :root / <html>. */
function collectRootCustomPropNames(): Set<string> {
  const names = new Set<string>();
  const walk = (rules: CSSRuleList) => {
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if ("selectorText" in rule && "style" in rule) {
        const styleRule = rule as CSSStyleRule;
        if (matchesRootSelector(styleRule.selectorText)) {
          const style = styleRule.style;
          for (let j = 0; j < style.length; j++) {
            const prop = style[j];
            if (
              prop.startsWith("--") &&
              !prop.startsWith("--tw-") &&
              !prop.startsWith("--lightningcss-")
            )
              names.add(prop);
          }
        }
      } else if ("cssRules" in rule) {
        const group = rule as CSSGroupingRule;
        if (
          "conditionText" in rule &&
          rule.type === CSSRule.MEDIA_RULE &&
          !matchMedia((rule as CSSMediaRule).conditionText).matches
        )
          continue;
        try {
          walk(group.cssRules);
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
  return names;
}

function resolveColorProp(
  probe: HTMLSpanElement,
  raw: string,
): CustomToken | null {
  if (!raw || raw.startsWith('"') || raw.startsWith("'")) return null;
  const candidates: [string, "color" | "bare-hsl"][] = [[raw, "color"]];
  // shadcn v3 stores bare HSL components ("222 47% 11%").
  if (bareHslPattern.test(raw)) candidates.push([`hsl(${raw})`, "bare-hsl"]);
  for (const [candidate, format] of candidates) {
    probe.style.color = "";
    probe.style.color = candidate;
    if (probe.style.color) {
      const c = toRgba(getComputedStyle(probe).color);
      return c && c.alpha > 0 ? { hex: c.hex, alpha: c.alpha, format } : null;
    }
  }
  return null;
}

function parseRadiusPx(raw: string, rootPx: number): number | null {
  const m = /^(\d+(?:\.\d+)?)(px|rem|em)?$/i.exec(raw.trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] ?? "px").toLowerCase();
  const px = unit === "px" ? n : n * rootPx;
  return px <= 32 ? px : null;
}

/** Read the page's colors, weighted by how much of the page each one covers. */
export function collect(limit = 8000): ScanSample {
  const surface = new Map<string, number>(),
    button = new Map<string, number>(),
    input = new Map<string, number>(),
    body = new Map<string, number>(),
    link = new Map<string, number>(),
    buttonText = new Map<string, number>(),
    borders = new Map<string, number>(),
    radii = new Map<number, number>();
  const viewportArea = innerWidth * innerHeight;
  let seen = 0;
  for (const el of allElements(document.body ?? document.documentElement)) {
    if (isSkipped(el) || ++seen > limit) continue;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const style = getComputedStyle(el);
    if (
      style.visibility === "hidden" ||
      style.display === "none" ||
      style.opacity === "0"
    )
      continue;
    const area = Math.min(rect.width * rect.height, viewportArea * 4);
    const bg = toRgba(style.backgroundColor);
    if (bg && bg.alpha >= 0.6) {
      if (isButton(el) || (el.tagName === "A" && area < 40_000)) {
        add(button, bg.hex, area);
        const r = parseFloat(style.borderTopLeftRadius);
        if (Number.isFinite(r)) radii.set(r, (radii.get(r) ?? 0) + 1);
      } else if (isInput(el)) add(input, bg.hex, area);
      else add(surface, bg.hex, area);
    }
    for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
      const width = parseFloat(
        style.getPropertyValue(`border-${side.toLowerCase()}-width`),
      );
      if (
        !width ||
        style.getPropertyValue(`border-${side.toLowerCase()}-style`) === "none"
      )
        continue;
      const c = toRgba(
        style.getPropertyValue(`border-${side.toLowerCase()}-color`),
      );
      if (c && c.alpha >= 0.3)
        add(
          borders,
          c.hex,
          side === "Top" || side === "Bottom" ? rect.width : rect.height,
        );
    }
    let chars = 0;
    for (const node of el.childNodes)
      if (node.nodeType === Node.TEXT_NODE)
        chars += node.textContent!.trim().length;
    if (chars) {
      const c = toRgba(style.color);
      if (c && c.alpha >= 0.5) {
        const weight = chars * parseFloat(style.fontSize || "16");
        if (el.closest("button,[role=button],input[type=submit]"))
          add(buttonText, c.hex, weight);
        else if (el.closest("a")) add(link, c.hex, weight);
        else add(body, c.hex, weight);
      }
    }
  }

  // The page color is what sits behind most of the viewport.
  const page = new Map<string, number>();
  for (let i = 1; i <= 5; i++)
    for (let j = 1; j <= 5; j++) {
      const hex = backgroundAt((innerWidth * i) / 6, (innerHeight * j) / 6);
      if (hex) add(page, hex, 1);
    }
  const pageColor = swatches(page, 1)[0]?.hex ?? "#ffffff";

  const tokens: Record<string, string> = {};
  const tokenFormats: Record<string, "bare-hsl" | "color"> = {};
  const customTokens: Record<string, CustomToken> = {};
  const styleTokens: StyleTokens = {
    radius: {},
    fonts: { sans: [], mono: [] },
    shadows: [],
  };
  const knownSet = new Set(knownTokens);
  const rootStyle = getComputedStyle(document.documentElement);
  const rootPx = parseFloat(rootStyle.fontSize) || 16;
  const probe = document.createElement("span");
  probe.style.display = "none";
  document.documentElement.appendChild(probe);
  try {
    for (const name of knownTokens) {
      const raw = rootStyle.getPropertyValue(name).trim();
      const value = resolveColorProp(probe, raw);
      if (value && value.alpha >= 0.9) {
        tokens[name] = value.hex;
        tokenFormats[name] = value.format;
      } else if (value) {
        customTokens[name] = value;
      }
    }
    for (const name of collectRootCustomPropNames()) {
      const raw = rootStyle.getPropertyValue(name).trim();
      if (!raw) continue;
      if (!knownSet.has(name)) {
        const value = resolveColorProp(probe, raw);
        if (value) {
          customTokens[name] = value;
          continue;
        }
      }
      // Classify non-color design tokens on :root (radius, font families, shadows).
      const lower = name.toLowerCase();
      if (
        /(?:^|-)radius(?:$|-)/.test(lower) &&
        !/(?:full|pill|round|circle|3xl)/.test(lower)
      ) {
        const px = parseRadiusPx(raw, rootPx);
        if (px !== null) styleTokens.radius[name] = px;
      } else if (
        /(?:^|-)font(?:$|-)/.test(lower) &&
        !/(?:weight|size|style|stretch|feature|variation|optical|synthesis|line|track|lead)/.test(
          lower,
        ) &&
        !/^[\d.-]/.test(raw) &&
        !raw.includes("cubic-bezier")
      ) {
        if (/(?:mono|code)/.test(lower)) styleTokens.fonts.mono.push(name);
        else styleTokens.fonts.sans.push(name);
      } else if (/(?:^|-)shadow(?:$|-)/.test(lower) && raw.includes("px")) {
        styleTokens.shadows.push(name);
      }
    }
  } finally {
    probe.remove();
  }
  const family = getComputedStyle(document.body ?? document.documentElement)
    .fontFamily.split(",")[0]
    ?.replace(/["']/g, "")
    .trim();
  const radius =
    [...radii].sort((a, b) => b[1] - a[1])[0]?.[0] ??
    styleTokens.radius["--radius"] ??
    styleTokens.radius["--radius-control"] ??
    styleTokens.radius["--ts-radius"];
  return {
    url: location.href,
    title: document.title,
    page: pageColor,
    tokens,
    tokenFormats,
    customTokens,
    styleTokens,
    backgrounds: {
      surface: swatches(surface),
      button: swatches(button),
      input: swatches(input),
    },
    texts: {
      body: swatches(body),
      link: swatches(link),
      button: swatches(buttonText),
    },
    borders: swatches(borders),
    font: family || undefined,
    radius,
  };
}
