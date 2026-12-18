import {
  contrast,
  readableOn,
  resolve,
  resolveSource,
  rgb,
  type Appearance,
  type Palette,
  type Theme,
} from "./theme";

/*
 * Whether a theme can be read, and by whom. Checks measure the colors a theme
 * really shows; fixes move only lightness, so a theme keeps its character.
 */

/* Color, as the eye measures it. */

const toLinear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const toGamma = (v: number) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
const linear = (hex: string) => rgb(hex).map((v) => toLinear(v / 255));
type Lab = [number, number, number];
function labOf([r, g, b]: number[]): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export type Lch = { l: number; c: number; h: number };
export function toLch(hex: string): Lch {
  const [l, a, b] = labOf(linear(hex));
  return { l, c: Math.hypot(a, b), h: Math.atan2(b, a) };
}
/** Back to sRGB, giving up only as much chroma as the screen can't show. */
export function fromLch({ l, c, h }: Lch): string {
  const at = (chroma: number) => {
    const a = chroma * Math.cos(h),
      b = chroma * Math.sin(h);
    const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
      M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
      S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
      -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
      -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
    ];
  };
  const shows = (chroma: number) =>
    at(chroma).every((v) => v >= -0.0005 && v <= 1.0005);
  let fit = c;
  if (!shows(c)) {
    let low = 0,
      high = c;
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2;
      if (shows(mid)) low = mid;
      else high = mid;
    }
    fit = low;
  }
  return (
    "#" +
    at(fit)
      .map((v) =>
        Math.round(Math.min(1, Math.max(0, toGamma(Math.max(0, v)))) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** How colors look without one kind of cone (Machado et al. 2009), in linear RGB. */
export const visions = {
  protanopia: {
    label: "Protanopia (no red)",
    matrix: [
      [0.152286, 1.052583, -0.204868],
      [0.114503, 0.786281, 0.099216],
      [-0.003882, -0.048116, 1.051998],
    ],
  },
  deuteranopia: {
    label: "Deuteranopia (no green)",
    matrix: [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.01182, 0.04294, 0.968881],
    ],
  },
  tritanopia: {
    label: "Tritanopia (no blue)",
    matrix: [
      [1.255528, -0.076749, -0.178779],
      [-0.078411, 0.930809, 0.147602],
      [0.004733, 0.691367, 0.3039],
    ],
  },
} as const;
export type Vision = keyof typeof visions;
const seen = (hex: string, vision: Vision | null): Lab => {
  const color = linear(hex);
  if (!vision) return labOf(color);
  return labOf(
    visions[vision].matrix.map((row) =>
      Math.min(1, Math.max(0, row.reduce((n, k, i) => n + k * color[i], 0))),
    ),
  );
};
const apart = (a: Lab, b: Lab) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How far apart two colors look; about 0.02 is the least anyone can see. */
export const difference = (a: string, b: string, vision: Vision | null = null) =>
  apart(seen(a, vision), seen(b, vision));

/* The audit */

/** WCAG 2.2: AA for text is 4.5:1, AAA 7:1; controls and focus rings need 3:1. */
export type Level = "AA" | "AAA";
export type Check = {
  id: string;
  label: string;
  fg: string;
  bg: string;
  ratio: number;
  target: number;
  pass: boolean;
};
/** Each pair a theme shows: the color to judge, and everything it sits on. */
const pairs: [role: string, on: string[], label: string, graphic?: boolean][] = [
  ["foreground", ["background", "surface", "elevated", "input", "hover"], "Text"],
  ["muted", ["background", "surface"], "Quiet text"],
  ["accent", ["background", "surface"], "Links"],
  ["accentForeground", ["accentFill"], "Button text"],
  ["accent2Foreground", ["accent2"], "Second button text"],
  ["accent3Foreground", ["accent3"], "Third button text"],
  ["selectionForeground", ["selection"], "Selected text"],
  ["focus", ["background", "surface"], "Focus ring", true],
  ["success", ["background", "surface"], "Success"],
  ["warning", ["background", "surface"], "Warning"],
  ["error", ["background", "surface"], "Error"],
  ["info", ["background", "surface"], "Info"],
  ["syntaxKeyword", ["background"], "Code keywords"],
  ["syntaxString", ["background"], "Code strings"],
  ["syntaxNumber", ["background"], "Code numbers"],
  ["syntaxFunction", ["background"], "Code functions"],
  ["syntaxType", ["background"], "Code types"],
  ["syntaxComment", ["background"], "Code comments"],
];
const target = (level: Level, graphic = false) =>
  graphic ? 3 : level === "AAA" ? 7 : 4.5;
export function auditContrast(
  theme: Theme,
  mode: Appearance,
  level: Level = "AA",
): Check[] {
  const c = resolve(theme, mode);
  return pairs.map(([role, on, label, graphic]) => {
    // Judged where it's hardest to read.
    const bg = on
      .map((name) => c[name])
      .sort((a, b) => contrast(c[role], a) - contrast(c[role], b))[0];
    const ratio = contrast(c[role], bg);
    const goal = target(level, graphic);
    return {
      id: role,
      label,
      fg: c[role],
      bg,
      ratio,
      target: goal,
      pass: ratio >= goal,
    };
  });
}

/** Colors that carry meaning, and must not turn into one another. */
const meanings = ["success", "warning", "error"] as const;
const distinct = 0.09;
export type Confusion = {
  vision: Vision;
  a: string;
  b: string;
};
export function auditColorBlind(theme: Theme, mode: Appearance): Confusion[] {
  const c = resolve(theme, mode);
  return (Object.keys(visions) as Vision[]).flatMap((vision) =>
    meanings.flatMap((a, i) =>
      meanings
        .slice(i + 1)
        .filter((b) => difference(c[a], c[b], vision) < distinct)
        .map((b) => ({ vision, a, b })),
    ),
  );
}

/* Fixes */

/** The nearest lightness that reads on every background; hue stays. */
export function readable(color: string, on: string[], goal: number): string {
  const worst = (hex: string) =>
    Math.min(...on.map((bg) => contrast(hex, bg)));
  if (worst(color) >= goal) return color;
  const from = toLch(color);
  let best = color,
    moved = Infinity;
  for (const end of [0, 1]) {
    // Contrast only grows toward an end once past the backgrounds.
    if (worst(fromLch({ ...from, l: end })) < goal) continue;
    let near = from.l,
      far: number = end;
    for (let i = 0; i < 20; i++) {
      const mid = (near + far) / 2;
      if (worst(fromLch({ ...from, l: mid })) >= goal) far = mid;
      else near = mid;
    }
    if (Math.abs(far - from.l) < moved) {
      moved = Math.abs(far - from.l);
      best = fromLch({ ...from, l: far });
    }
  }
  if (moved < Infinity) return best;
  // No lightness reads on all of them: the best there is.
  return worst("#ffffff") > worst("#000000") ? "#ffffff" : "#000000";
}
const withPalette = (theme: Theme, mode: Appearance, palette: Palette): Theme => ({
  ...theme,
  modes: { ...theme.modes, [mode]: palette },
});
const isBase = (palette: Palette, role: string): role is keyof Palette & string =>
  role !== "overrides" && role in palette;
/**
 * Make every check pass, changing as little as possible: only colors that fail,
 * and only their lightness.
 */
export function fixContrast(
  theme: Theme,
  mode: Appearance,
  level: Level = "AA",
): Theme {
  const palette = theme.modes[mode];
  if (!palette) return theme;
  // Faded contrast works against the fix, so it goes back to normal. The fix
  // then works on colours before contrast; more contrast only adds to it.
  let next =
    theme.style.contrast < 100
      ? { ...theme, style: { ...theme.style, contrast: 100 } }
      : theme;
  const set = (role: string, value: string) => {
    const p = next.modes[mode]!;
    next = withPalette(
      next,
      mode,
      isBase(p, role)
        ? ({ ...p, [role]: value } as Palette)
        : { ...p, overrides: { ...p.overrides, [role]: value } },
    );
  };
  // Base colors first: much of the rest is made from them. Text is settled
  // twice, because the panels it sits on are mixed from it.
  for (const pass of [0, 1, 2])
    for (const [role, on, , graphic] of pairs) {
      const c = resolveSource(next, mode);
      if (pass === 0 && !isBase(palette, role)) continue;
      const goal = target(level, graphic);
      const backgrounds = on.map((name) => c[name]);
      if (Math.min(...backgrounds.map((bg) => contrast(c[role], bg))) >= goal)
        continue;
      let color = readable(c[role], backgrounds, goal);
      // Text on a fill can't always reach the goal; the fill then gives way.
      if (/Foreground$/.test(role) && contrast(color, backgrounds[0]) < goal) {
        color = readableOn(backgrounds[0]);
        set(on[0], readable(backgrounds[0], [color], goal));
      }
      set(role, color);
    }
  // Mixed backgrounds can end up between light and dark; text can't win there.
  const c = resolveSource(next, mode);
  for (const role of ["elevated", "input", "hover", "selection"]) {
    const text = role === "selection" ? c.selectionForeground : c.foreground;
    if (contrast(text, c[role]) < target(level))
      set(role, readable(c[role], [text], target(level)));
  }
  return next;
}

/** How far a status color may turn, in degrees, before looking elsewhere. */
const turns = {
  success: [0, 20, 40, 60, 80, 100],
  warning: [0, -10, 10, -20, 20],
  error: [0, 12, -12, 24, -24, -36],
};
/** Where else it still reads as itself: greens to blues, golds, reds to magentas. */
const homes = {
  success: [140, 160, 180, 200, 220, 240, 260],
  warning: [55, 70, 85, 100],
  error: [330, 345, 0, 15, 30, 40],
};
/**
 * Success, warning, and error in colors everyone can tell apart, moved as
 * little as that takes. Meaning leans on blue versus orange and on lightness,
 * which survive every kind of color blindness.
 */
export function colorBlindSafe(
  theme: Theme,
  mode: Appearance,
  level: Level = "AA",
): Theme {
  const palette = theme.modes[mode];
  if (!palette || !auditColorBlind(theme, mode).length) return theme;
  const on = [palette.background, palette.surface];
  const kinds = [null, ...(Object.keys(visions) as Vision[])];
  const goal = target(level);
  type Option = { hex: string; cost: number; seen: Lab[] };
  /** The colors a role could take: near its own hue first, then anywhere it still means the same. */
  const options = (role: (typeof meanings)[number], wide: boolean): Option[] => {
    const start = toLch(palette[role]),
      from = seen(palette[role], null);
    const degrees = (start.h * 180) / Math.PI;
    const hues = wide ? homes[role] : turns[role].map((turn) => degrees + turn);
    const lights = wide
      ? Array.from({ length: 20 }, (_, i) => 0.2 + i * 0.04)
      : [0, -0.06, 0.06, -0.12, 0.12, -0.18, 0.18, -0.24, 0.24].map(
          (shift) => Math.min(0.97, Math.max(0.2, start.l + shift)),
        );
    const all = hues.flatMap((hue) =>
      lights.map((l) =>
        fromLch({ l, c: Math.max(start.c, 0.1), h: (hue * Math.PI) / 180 }),
      ),
    );
    return [...new Set([palette[role], ...all])]
      .filter((hex) => on.every((bg) => contrast(hex, bg) >= goal))
      .map((hex) => ({
        hex,
        cost: apart(seen(hex, null), from),
        seen: kinds.map((kind) => seen(hex, kind)),
      }))
      .sort((x, y) => x.cost - y.cost);
  };
  const gap = (a: Option, b: Option) =>
    Math.min(...kinds.map((_, i) => apart(a.seen[i], b.seen[i])));
  let widest: Option[] | null = null,
    widestGap = -1;
  const search = (wide: boolean): Option[] | null => {
    const [success, warning, error] = meanings.map((role) => options(role, wide));
    let best: Option[] | null = null,
      least = Infinity;
    for (const s of success)
      for (const w of warning) {
        if (s.cost + w.cost >= least) break;
        const sw = gap(s, w);
        if (sw <= widestGap && sw < distinct) continue;
        for (const e of error) {
          const cost = s.cost + w.cost + e.cost;
          if (cost >= least) break;
          const closest = Math.min(sw, gap(s, e), gap(w, e));
          // Just past the line, so rounding can't put it back.
          if (closest >= distinct + 0.003) {
            best = [s, w, e];
            least = cost;
          } else if (closest > widestGap) {
            widest = [s, w, e];
            widestGap = closest;
          }
        }
      }
    return best;
  };
  const best = search(false) ?? search(true);
  const chosen = best ?? widest;
  if (!chosen) return theme;
  const next = { ...palette, overrides: { ...palette.overrides } };
  meanings.forEach((role, i) => (next[role] = chosen[i].hex));
  return withPalette(theme, mode, next);
}

/** Readable, and told apart by everyone. Contrast goes first: it can bring colors together. */
export function makeAccessible(
  theme: Theme,
  mode: Appearance,
  level: Level = "AA",
): Theme {
  const readableTheme = fixContrast(theme, mode, level);
  return fixContrast(
    colorBlindSafe(readableTheme, mode, level),
    mode,
    level,
  );
}
