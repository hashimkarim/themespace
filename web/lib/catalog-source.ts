import {
  contrast,
  mix,
  parseTheme,
  presets,
  slugify,
  type Appearance,
  type Palette,
  type Theme,
} from "./theme";

/** A base16 or base24 scheme file (https://github.com/tinted-theming/schemes). */
export type Scheme = {
  slug: string;
  name: string;
  author: string;
  variant: Appearance;
  palette: Record<string, string>;
};

/** The scheme's own quiet colour, moved toward the text until it can be read. */
function readable(color: string, background: string, text: string) {
  for (let step = 0; step <= 1; step += 0.05) {
    const next = mix(color, text, step);
    if (contrast(next, background) >= 4.5) return next;
  }
  return text;
}

/** The scheme's panel colour, moved toward the page until text on it can be read. */
function panel(color: string, background: string, text: string, quiet: string) {
  for (let step = 0; step < 1; step += 0.05) {
    const next = mix(color, background, step);
    if (contrast(text, next) >= 4.5 && contrast(quiet, next) >= 3) return next;
  }
  return background;
}

function paletteFrom(scheme: Scheme): Palette | null {
  const base = (key: string) => {
    const color = scheme.palette[`base0${key}`];
    return (color.startsWith("#") ? color : `#${color}`).toLowerCase();
  };
  const background = base("0");
  const foreground = ["5", "6", "7"]
    .map(base)
    .find((c) => contrast(c, background) >= 4.5);
  if (!foreground) return null;
  const muted = readable(base("4"), background, foreground);
  return {
    background,
    surface: panel(base("1"), background, foreground, muted),
    accent: base("D"),
    foreground,
    muted,
    success: base("B"),
    warning: base("A"),
    error: base("8"),
    // Where base16 says which colour a role has, ours is not worked out.
    overrides: {
      info: base("C"),
      syntaxKeyword: base("E"),
      syntaxString: base("B"),
      syntaxNumber: base("9"),
      syntaxFunction: base("D"),
      syntaxType: base("A"),
      syntaxComment: base("3"),
      ansi5: base("E"),
      ansi6: base("C"),
      ansi8: base("3"),
      ansi15: base("7"),
    },
  };
}

/** "Ayu Dark" and "Ayu Light" are one theme. */
const family = (slug: string) =>
  slug.replace(/-(dark|light)(?=-|$)/, "").replace(/^one$/, "onedark");
const capital = (name: string) =>
  name === name.toLowerCase()
    ? name.replace(/(^|[ -])\p{L}/gu, (c) => c.toUpperCase())
    : name;
const plain = (name: string) =>
  name
    .replace(/\s*[-,(]*\s*\b(dark|light)\b\)?/i, "")
    .replace(/\s+/g, " ")
    .trim();

export function catalogFrom(schemes: Scheme[]) {
  const left: Record<string, string[]> = {
    "already a starter": [],
    "text too faint": [],
  };
  const starters = new Set(presets.flatMap((p) => [p.id, slugify(p.name)]));
  const groups = new Map<string, Scheme[]>();
  for (const scheme of schemes) {
    const key = family(scheme.slug);
    const group = groups.get(key) ?? [];
    // A third version of the same scheme, or a second dark one, stands alone.
    if (group.some((s) => s.variant === scheme.variant) || group.length === 2)
      groups.set(scheme.slug, [scheme]);
    else groups.set(key, [...group, scheme]);
  }
  const themes: Theme[] = [];
  for (const [key, group] of groups) {
    if (starters.has(key)) {
      left["already a starter"].push(...group.map((s) => s.slug));
      continue;
    }
    const modes: Theme["modes"] = {};
    for (const scheme of group) {
      const palette = paletteFrom(scheme);
      if (palette) modes[scheme.variant] = palette;
      else left["text too faint"].push(scheme.slug);
    }
    const kept = group.filter((s) => modes[s.variant]);
    if (!kept.length) continue;
    const name = capital(
      kept.length === 2 ? plain(kept[0].name) : kept[0].name,
    );
    const author =
      kept[0].author
        // Names only: some list an address too.
        .replace(/\s*[(<][^)>]*(@|https?:|www\.|\.[a-z]{2,})[^)>]*[)>]/gi, "")
        .replace(/\s*,?\s*https?:\S+/gi, "")
        .replace(/\S+@\S+\.\S+/g, "")
        .trim()
        .slice(0, 80) || "Unknown";
    themes.push(
      parseTheme({
        schemaVersion: 1,
        id: kept.length === 2 ? key : kept[0].slug,
        name,
        description: `${name}, from the Tinted Theming collection.`,
        author,
        license: "MIT",
        defaultAppearance: modes.dark ? "dark" : "light",
        modes,
        fonts: {},
        style: { size: 14, radius: 8, spacing: 4, shadow: 0.2, motion: 150 },
        targets: [],
      }),
    );
  }
  return { themes: themes.sort((a, b) => a.id.localeCompare(b.id)), left };
}
