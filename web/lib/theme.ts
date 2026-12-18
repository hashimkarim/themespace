import { catalog, ranges, scripts } from "./font-catalog.js";

export type Appearance = "dark" | "light";
export const baseRoles = [
  "background",
  "surface",
  "accent",
  "foreground",
  "muted",
  "success",
  "warning",
  "error",
] as const;
export type BaseRole = (typeof baseRoles)[number];
export type Palette = Record<BaseRole, string> & {
  overrides: Record<string, string>;
};
/** The kinds of typography a font can be chosen for. */
export const fontRoles = ["body", "heading", "ui", "mono"] as const;
export type FontRole = (typeof fontRoles)[number];
export type FontFamilies = Partial<Record<FontRole, string>>;
export interface Theme {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  author: string;
  license: "CC0-1.0" | "MIT" | "All rights reserved" | "Unspecified";
  defaultAppearance: Appearance;
  modes: Partial<Record<Appearance, Palette>>;
  /** Only families the theme really has; a color theme has none. */
  fonts: FontFamilies;
  /** The pack those families were attached from. The theme keeps its own copy. */
  fontPack?: { id: string; name: string; author: string };
  /** What each field means and its default: docs/theme-format.md. */
  style: {
    size: number;
    codeSize: number;
    radius: number;
    spacing: number;
    shadow: number;
    motion: number;
    contrast: number;
    glass: number;
  };
  targets: string[];
  parent?: { id: string; name: string; author: string; version?: number };
}
export type Resolved = Record<string, string>;
export type FontCategory = "sans" | "serif" | "display" | "hand" | "mono";
export type CatalogFont = {
  name: string;
  category: FontCategory;
  /** File and the weight or weight range it covers. */
  files: [file: string, weight: string][];
  /** Each script it can write. Every file has a twin per script. */
  scripts: [script: string, range: string][];
};
/** The file holding one script of a family, from the Latin file's name. */
export const scriptFile = (file: string, script: string) =>
  file.replace("-latin-", `-${script}-`);
/** Languages to look for a font by, and the script they need. */
export const languages: [script: string, label: string][] = [
  ["latin-ext", "Central European"],
  ["vietnamese", "Vietnamese"],
  ["cyrillic", "Cyrillic"],
  ["greek", "Greek"],
  ["arabic", "Arabic"],
  ["hebrew", "Hebrew"],
  ["devanagari", "Devanagari"],
  ["bengali", "Bengali"],
  ["tamil", "Tamil"],
  ["thai", "Thai"],
  ["georgian", "Georgian"],
  ["armenian", "Armenian"],
];
/** The shipped families, then the stacks every device already has. */
export const fontCatalog: CatalogFont[] = [
  ...catalog.map(([name, category, ...files]) => ({
    name,
    category: category as FontCategory,
    files: files as CatalogFont["files"],
    scripts: scripts[name].split(" ").map((s): [string, string] => {
      const [script, range] = s.split(".");
      return [script, ranges[+range]];
    }),
  })),
  { name: "system-ui", category: "sans", files: [], scripts: [] },
  { name: "ui-serif", category: "serif", files: [], scripts: [] },
  { name: "ui-monospace", category: "mono", files: [], scripts: [] },
];
export const fontOptions = fontCatalog
  .filter((f) => f.category !== "mono")
  .map((f) => f.name);
export const monoOptions = fontCatalog
  .filter((f) => f.category === "mono")
  .map((f) => f.name);
/** Every family ThemeSpace ships. */
export const allFonts = [...fontOptions, ...monoOptions];
const shipped = new Set(allFonts);
/**
 * A name that's safe in CSS, HTML, XML, JSON, and every config format an
 * export writes: no quote, bracket, slash, or separator can appear in it.
 */
const safeName = /^[\p{L}\p{N}](?:[\p{L}\p{N}\p{M} ._+-]{0,58}[\p{L}\p{N}\p{M}+])?$/u;
export const isFamily = (value: unknown): value is string =>
  typeof value === "string" && safeName.test(value);
/** A font of the person's own: added to their browser, or installed. */
export const isOwnFont = (family: string) => !shipped.has(family);
/** Reads families by role, accepting the older single `sans` family. */
export function parseFamilies(raw: unknown): FontFamilies {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const out: FontFamilies = {};
  for (const role of fontRoles) {
    const family = p[role] ?? (role === "body" ? p.sans : undefined);
    if (family === undefined || family === null) continue;
    // A name we don't ship is a font of someone's own, or one from a newer
    // ThemeSpace. It shows where it's available, and a system font elsewhere.
    if (!isFamily(family)) throw new Error("Choose a supported font family.");
    out[role] = family;
  }
  return out;
}
export const extraRoles = [
  "elevated",
  "input",
  "border",
  "focus",
  "accentFill",
  "accentForeground",
  "accent2",
  "accent2Foreground",
  "accent3",
  "accent3Foreground",
  "selection",
  "selectionForeground",
  "hover",
  "info",
  "syntaxKeyword",
  "syntaxString",
  "syntaxNumber",
  "syntaxFunction",
  "syntaxType",
  "syntaxComment",
  "chart1",
  "chart2",
  "chart3",
  "chart4",
  "chart5",
  ...Array.from({ length: 16 }, (_, i) => `ansi${i}`),
];
export const hexPattern = /^#[0-9a-f]{6}$/i;
export const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-$/, "") || "my-theme";
export const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a: string, b: string, weight: number) =>
  "#" +
  rgb(a)
    .map((v, i) =>
      Math.round(v * (1 - weight) + rgb(b)[i] * weight)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
export function luminance(hex: string) {
  const channels = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((a, b) => b - a);
  return (x + 0.05) / (y + 0.05);
}
export const readableOn = (color: string) =>
  contrast(color, "#101320") > contrast(color, "#ffffff")
    ? "#101320"
    : "#ffffff";
/** Every colour a theme exports, with its contrast applied. */
export function resolve(theme: Theme, appearance: Appearance): Resolved {
  return withContrast(
    resolveSource(theme, appearance),
    theme.style.contrast,
    appearance,
  );
}
/**
 * The colours before contrast. Anything that edits a colour starts from these,
 * or the contrast would be saved into the colour and applied twice.
 */
export function resolveSource(theme: Theme, appearance: Appearance): Resolved {
  const p = theme.modes[appearance];
  if (!p) throw new Error(`This theme has no ${appearance} appearance.`);
  const { overrides, ...base } = p;
  const accentFill = overrides.accentFill ?? p.accent;
  const accent2 = overrides.accent2 ?? p.success;
  const accent3 = overrides.accent3 ?? p.warning;
  const c: Resolved = {
    ...base,
    elevated: mix(p.background, p.foreground, 0.07),
    input: mix(p.surface, p.foreground, 0.04),
    border: mix(p.background, p.foreground, 0.15),
    focus: p.accent,
    accentFill,
    accentForeground: readableOn(accentFill),
    accent2,
    accent2Foreground: readableOn(accent2),
    accent3,
    accent3Foreground: readableOn(accent3),
    selection: mix(p.background, p.accent, 0.26),
    selectionForeground: p.foreground,
    hover: mix(p.background, p.foreground, 0.11),
    info: mix(p.accent, p.success, 0.3),
    syntaxKeyword: p.accent,
    syntaxString: p.warning,
    syntaxNumber: mix(p.warning, p.error, 0.3),
    syntaxFunction: mix(p.accent, p.foreground, 0.18),
    syntaxType: mix(p.success, p.accent, 0.45),
    syntaxComment: p.muted,
    chart1: p.accent,
    chart2: accent2,
    chart3: accent3,
    chart4: p.error,
    chart5: mix(p.accent, "#d38ed7", 0.65),
  };
  const ansi = [
    p.background,
    p.error,
    p.success,
    p.warning,
    p.accent,
    mix(p.accent, "#d38ed7", 0.65),
    c.info,
    p.foreground,
    p.muted,
    mix(p.error, p.foreground, 0.18),
    mix(p.success, p.foreground, 0.18),
    mix(p.warning, p.foreground, 0.18),
    mix(p.accent, p.foreground, 0.25),
    mix(c.chart5, p.foreground, 0.2),
    mix(c.info, p.foreground, 0.2),
    appearance === "dark" ? "#ffffff" : "#101320",
  ];
  ansi.forEach((color, index) => {
    c[`ansi${index}`] = color;
  });
  return { ...c, ...overrides };
}
/** A theme's code size when it has none: the base size, within the code range. */
export const codeSizeFor = (size: number) => Math.min(18, Math.max(10, size));
/**
 * Below 100 fades text and borders toward the background; above, pushes text
 * toward black or white and borders toward the text, a quarter as far.
 */
function withContrast(c: Resolved, level: number, appearance: Appearance) {
  if (level === 100) return c;
  const base = Math.min(level, 100) / 100,
    boost = Math.max(level - 100, 0) / 100,
    target = appearance === "dark" ? "#ffffff" : "#000000",
    text = (color: string) => mix(mix(c.background, color, base), target, boost),
    foreground = text(c.foreground);
  return {
    ...c,
    foreground,
    muted: text(c.muted),
    syntaxComment: text(c.syntaxComment),
    border: mix(mix(c.background, c.border, base), foreground, boost / 4),
  };
}
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected an object.");
  return value as Record<string, unknown>;
};
const string = (value: unknown, max: number, name: string) => {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > max ||
    /[\u0000-\u001f]/.test(value)
  )
    throw new Error(`Invalid ${name}.`);
  return value.trim();
};
const number = (value: unknown, min: number, max: number, name: string) => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  )
    throw new Error(`Invalid ${name}.`);
  return value;
};
/** Families ThemeSpace once attached to its presets. Only used to recognize and drop them. */
export const assignedFonts: Record<string, [string, string]> = {
  comfy: ["Plus Jakarta Sans", "JetBrains Mono"],
  afterglow: ["DM Sans", "IBM Plex Mono"],
  matcha: ["Plus Jakarta Sans", "IBM Plex Mono"],
  tideline: ["Inter", "JetBrains Mono"],
  papertrail: ["IBM Plex Sans", "IBM Plex Mono"],
  orchid: ["Space Grotesk", "Fira Code"],
  dracula: ["DM Sans", "Fira Code"],
  "one-dark": ["Inter", "Fira Code"],
  catppuccin: ["Plus Jakarta Sans", "JetBrains Mono"],
  "tokyo-night": ["Space Grotesk", "JetBrains Mono"],
  nord: ["Rubik", "Source Code Pro"],
  gruvbox: ["IBM Plex Sans", "Fira Code"],
  "rose-pine": ["DM Sans", "IBM Plex Mono"],
  solarized: ["IBM Plex Sans", "Source Code Pro"],
  kanagawa: ["IBM Plex Sans", "JetBrains Mono"],
  everforest: ["DM Sans", "Fira Code"],
  github: ["Inter", "JetBrains Mono"],
  monokai: ["Inter", "Source Code Pro"],
  ayu: ["Inter", "IBM Plex Mono"],
  vesper: ["Geist", "Geist Mono"],
  "synthwave-84": ["Space Grotesk", "Fira Code"],
  flexoki: ["IBM Plex Sans", "IBM Plex Mono"],
};
/**
 * Older themes always stored a font pair, so ThemeSpace filled one in. Drop
 * the families it assigned and keep the ones someone chose or a scan found.
 */
function ownFonts(
  fonts: Theme["fonts"],
  theme: Theme,
  legacy: boolean,
): Theme["fonts"] {
  if (!legacy) return fonts;
  const same = (pair?: [string, string]) =>
    !!pair && fonts.body === pair[0] && fonts.mono === pair[1];
  const presetId = (id = "") => id.replace(/^preset-/, "");
  const defaults: [string, string] = ["Geist", "Geist Mono"];
  if (
    same(defaults) ||
    same(assignedFonts[presetId(theme.id)]) ||
    same(assignedFonts[presetId(theme.parent?.id)]) ||
    (theme.author === "Imported" && same(assignedFonts.comfy))
  )
    return {};
  // Scans only ever read the sans family; the rest came from the Comfy preset.
  if (theme.author === "ThemeSpace Companion")
    return fonts.body &&
      fonts.body !== defaults[0] &&
      fonts.body !== assignedFonts.comfy[0]
      ? { body: fonts.body }
      : {};
  return fonts;
}
export function parseTheme(value: unknown): Theme {
  const t = object(value);
  if (t.schemaVersion !== 1)
    throw new Error(
      "Unsupported theme version. Choose a ThemeSpace version 1 JSON file.",
    );
  const mode = t.defaultAppearance;
  if (mode !== "light" && mode !== "dark")
    throw new Error("Choose a valid default appearance.");
  const modes = object(t.modes),
    parsed: Theme["modes"] = {};
  for (const key of ["dark", "light"] as const) {
    if (!modes[key]) continue;
    const p = object(modes[key]),
      colors: Record<string, string> = {};
    for (const role of baseRoles) {
      if (typeof p[role] !== "string" || !hexPattern.test(p[role]))
        throw new Error(
          `Invalid ${key} ${role} color. Use six-digit hex colors.`,
        );
      colors[role] = p[role].toLowerCase();
    }
    const overrides: Record<string, string> = {};
    for (const [role, color] of Object.entries(object(p.overrides ?? {}))) {
      if (
        !extraRoles.includes(role) ||
        typeof color !== "string" ||
        !hexPattern.test(color)
      )
        throw new Error(`Invalid override: ${role}.`);
      overrides[role] = color.toLowerCase();
    }
    parsed[key] = { ...colors, overrides } as Palette;
  }
  if (!parsed[mode]) throw new Error("The default appearance is missing.");
  const fonts = object(t.fonts ?? {}),
    style = object(t.style);
  const families = parseFamilies(fonts);
  if (
    !Array.isArray(t.targets) ||
    t.targets.length > 60 ||
    !t.targets.every(
      (id) => typeof id === "string" && /^[a-z0-9-]{1,50}$/.test(id),
    )
  )
    throw new Error("Invalid export targets.");
  // Older themes kept the base size with the families.
  const size = number(style.size ?? fonts.size ?? 14, 11, 22, "font size");
  const license = t.license;
  if (
    license !== "CC0-1.0" &&
    license !== "MIT" &&
    license !== "All rights reserved" &&
    license !== "Unspecified"
  )
    throw new Error("Choose a valid license.");
  const theme: Theme = {
    schemaVersion: 1,
    id: slugify(string(t.id, 80, "theme ID")),
    name: string(t.name, 80, "theme name"),
    description:
      typeof t.description === "string"
        ? t.description
            .trim()
            .slice(0, 500)
            .replace(/[\u0000-\u001f]/g, " ")
        : "",
    author: string(t.author, 80, "author"),
    license,
    defaultAppearance: mode,
    modes: parsed,
    fonts: {},
    style: {
      size,
      codeSize: number(style.codeSize ?? codeSizeFor(size), 10, 18, "code size"),
      radius: number(style.radius, 0, 24, "radius"),
      spacing: number(style.spacing, 2, 8, "spacing"),
      shadow: number(style.shadow, 0, 1, "shadow"),
      motion: number(style.motion, 0, 600, "motion"),
      // Added later; their defaults change nothing (docs/theme-format.md).
      contrast: number(style.contrast ?? 100, 50, 200, "contrast"),
      glass: number(style.glass ?? 100, 40, 100, "glass opacity"),
    },
    targets: [...new Set(t.targets as string[])],
  };
  if (t.parent) {
    const p = object(t.parent);
    theme.parent = {
      id: string(p.id, 100, "parent ID"),
      name: string(p.name, 80, "parent name"),
      author: string(p.author, 80, "parent author"),
      ...(p.version === undefined
        ? {}
        : { version: number(p.version, 1, 1e9, "parent version") }),
    };
  }
  theme.fonts = ownFonts(families, theme, "size" in fonts);
  if (t.fontPack && Object.keys(theme.fonts).length) {
    const pack = object(t.fontPack);
    theme.fontPack = {
      id: slugify(string(pack.id, 100, "font pack ID")),
      name: string(pack.name, 80, "font pack name"),
      author: string(pack.author, 80, "font pack author"),
    };
  }
  return theme;
}
export const palette = (
  background: string,
  surface: string,
  accent: string,
  foreground: string,
  muted: string,
  success: string,
  warning: string,
  error: string,
  overrides: Record<string, string> = {},
): Palette => ({
  background,
  surface,
  accent,
  foreground,
  muted,
  success,
  warning,
  error,
  overrides,
});
function preset(
  id: string,
  name: string,
  description: string,
  dark: Palette,
  light: Palette,
  extra?: {
    author?: string;
    license?: Theme["license"];
    defaultAppearance?: Appearance;
    fonts?: Partial<Theme["fonts"]>;
    style?: Partial<Theme["style"]>;
  },
): Theme {
  return {
    schemaVersion: 1,
    id,
    name,
    description,
    author: extra?.author ?? "ThemeSpace",
    license: extra?.license ?? "CC0-1.0",
    defaultAppearance: extra?.defaultAppearance ?? "dark",
    modes: { dark, light },
    fonts: { ...extra?.fonts },
    style: {
      size: 14,
      codeSize: codeSizeFor(extra?.style?.size ?? 14),
      radius: 8,
      spacing: 4,
      shadow: 0.2,
      motion: 150,
      contrast: 100,
      glass: 100,
      ...extra?.style,
    },
    targets: ["css", "scss", "tailwind", "shadcn", "ghostty", "vscode"],
  };
}
export const presets: Theme[] = [
  preset(
    "comfy",
    "Comfy",
    "Deep navy, soft periwinkle. A familiar place to settle in.",
    palette(
      "#23283d",
      "#1e2233",
      "#7289da",
      "#dadada",
      "#8e9297",
      "#43b581",
      "#eaca8b",
      "#d25050",
    ),
    palette(
      "#f4f4fa",
      "#e9eaf3",
      "#6157af",
      "#28283b",
      "#6a6b7d",
      "#2e805f",
      "#946d24",
      "#b84251",
    ),
  ),
  preset(
    "afterglow",
    "Afterglow",
    "Warm terracotta and dusky rose, just after the sun goes down.",
    palette(
      "#292329",
      "#211c22",
      "#e2a58b",
      "#f0e4dc",
      "#b1a0a2",
      "#aebd92",
      "#ecc489",
      "#d88588",
    ),
    palette(
      "#fbf4ed",
      "#f0e4dc",
      "#a25744",
      "#372a2b",
      "#826d6a",
      "#60734c",
      "#906827",
      "#af4e58",
    ),
  ),
  preset(
    "matcha",
    "Matcha",
    "Mossy greens, soft neutrals, and a slower kind of morning.",
    palette(
      "#242b27",
      "#1d2320",
      "#a6bf93",
      "#e0e6d8",
      "#98a697",
      "#95bf9b",
      "#d5bf89",
      "#cd8c82",
    ),
    palette(
      "#f2f5e9",
      "#e5ebda",
      "#58704d",
      "#2f382e",
      "#707b67",
      "#4e7754",
      "#8e6e34",
      "#a3534b",
    ),
  ),
  preset(
    "tideline",
    "Tideline",
    "Cool sea glass and deep ocean blue. Room to breathe.",
    palette(
      "#192c36",
      "#14252e",
      "#79b9c5",
      "#d7e9eb",
      "#88a4ad",
      "#89c5b1",
      "#dcc59a",
      "#df9692",
    ),
    palette(
      "#eff7f8",
      "#e0edf0",
      "#347787",
      "#243d45",
      "#637f86",
      "#39745f",
      "#886d33",
      "#b05254",
    ),
  ),
  preset(
    "papertrail",
    "Papertrail",
    "Soft paper, warm graphite, and a considered blue accent.",
    palette(
      "#2b2925",
      "#23211e",
      "#b5c0d8",
      "#e8e1d5",
      "#aaa18f",
      "#a7b896",
      "#d2b886",
      "#ce9990",
    ),
    palette(
      "#f9f6ef",
      "#efebe1",
      "#5c7096",
      "#373831",
      "#827e70",
      "#60754e",
      "#8c6a2b",
      "#a8574c",
    ),
  ),
  preset(
    "orchid",
    "Orchid",
    "Velvety plum and lavender with a little after-hours energy.",
    palette(
      "#282331",
      "#201b28",
      "#c3a0de",
      "#e9e0f0",
      "#a59aac",
      "#95bdac",
      "#dbc397",
      "#df96ad",
    ),
    palette(
      "#f8f2fa",
      "#eee3f1",
      "#9163aa",
      "#3d2947",
      "#8b7494",
      "#477665",
      "#8b6c32",
      "#af5275",
    ),
  ),
  preset(
    "dracula",
    "Dracula",
    "Iconic gothic dark palette with purple, pink, and neon green accents, paired with Alucard light.",
    palette(
      "#282a36",
      "#21222c",
      "#bd93f9",
      "#f8f8f2",
      "#8b95b7",
      "#50fa7b",
      "#f1fa8c",
      "#ff5555",
      {
        elevated: "#343746",
        border: "#44475a",
        accent2: "#ff79c6",
        accent3: "#8be9fd",
        info: "#8be9fd",
        syntaxKeyword: "#ff79c6",
        syntaxString: "#f1fa8c",
        syntaxNumber: "#bd93f9",
        syntaxFunction: "#50fa7b",
        syntaxType: "#8be9fd",
        syntaxComment: "#6272a4",
      },
    ),
    palette(
      "#fffbeb",
      "#f5f1e1",
      "#644ac9",
      "#1f1f1f",
      "#6c664b",
      "#14710a",
      "#846e15",
      "#cb3a2a",
      {
        elevated: "#ebe6d4",
        border: "#d6d0bd",
        accent2: "#a3144d",
        accent3: "#036a96",
        info: "#036a96",
        syntaxKeyword: "#a3144d",
        syntaxString: "#846e15",
        syntaxNumber: "#644ac9",
        syntaxFunction: "#14710a",
        syntaxType: "#036a96",
        syntaxComment: "#6c664b",
      },
    ),
    {
      author: "Dracula Theme",
      license: "MIT",
    },
  ),
  preset(
    "one-dark",
    "Atom One Dark",
    "Atom's beloved balanced dark charcoal with crisp sky blue, orchid purple, and sage green, plus One Light.",
    palette(
      "#282c34",
      "#21252b",
      "#61afef",
      "#abb2bf",
      "#7f848e",
      "#98c379",
      "#e5c07b",
      "#e06c75",
      {
        elevated: "#2c313c",
        border: "#3e4451",
        accent2: "#c678dd",
        accent3: "#56b6c2",
        info: "#56b6c2",
        syntaxKeyword: "#c678dd",
        syntaxString: "#98c379",
        syntaxNumber: "#d19a66",
        syntaxFunction: "#61afef",
        syntaxType: "#e5c07b",
        syntaxComment: "#5c6370",
      },
    ),
    palette(
      "#fafafa",
      "#f0f0f1",
      "#4078f2",
      "#383a42",
      "#696c77",
      "#50a14f",
      "#c18401",
      "#e45649",
      {
        elevated: "#e5e5e6",
        border: "#d3d4d8",
        accent2: "#a626a4",
        accent3: "#0184bc",
        info: "#0184bc",
        syntaxKeyword: "#a626a4",
        syntaxString: "#50a14f",
        syntaxNumber: "#986801",
        syntaxFunction: "#4078f2",
        syntaxType: "#c18401",
        syntaxComment: "#a0a1a7",
      },
    ),
    {
      author: "Atom / One Dark",
      license: "MIT",
      style: { radius: 6 },
    },
  ),
  preset(
    "catppuccin",
    "Catppuccin",
    "Soothing pastel theme featuring Mocha dark and Latte light.",
    palette(
      "#1e1e2e",
      "#181825",
      "#cba6f7",
      "#cdd6f4",
      "#a6adc8",
      "#a6e3a1",
      "#f9e2af",
      "#f38ba8",
      {
        elevated: "#313244",
        border: "#45475a",
        accent2: "#89b4fa",
        accent3: "#f5c2e7",
        info: "#89dceb",
        syntaxKeyword: "#cba6f7",
        syntaxString: "#a6e3a1",
        syntaxNumber: "#fab387",
        syntaxFunction: "#89b4fa",
        syntaxType: "#f9e2af",
        syntaxComment: "#6c7086",
      },
    ),
    palette(
      "#eff1f5",
      "#e6e9ef",
      "#8839ef",
      "#4c4f69",
      "#6c6f85",
      "#40a02b",
      "#df8e1d",
      "#d20f39",
      {
        elevated: "#dce0e8",
        border: "#ccd0da",
        accent2: "#1e66f5",
        accent3: "#ea76cb",
        info: "#04a5e5",
        syntaxKeyword: "#8839ef",
        syntaxString: "#40a02b",
        syntaxNumber: "#fe640b",
        syntaxFunction: "#1e66f5",
        syntaxType: "#df8e1d",
        syntaxComment: "#8c8fa1",
      },
    ),
    {
      author: "Catppuccin",
      license: "MIT",
      style: { radius: 10 },
    },
  ),
  preset(
    "tokyo-night",
    "Tokyo Night",
    "Clean midnight indigo inspired by the neon glow of downtown Tokyo, with Tokyo Night Day.",
    palette(
      "#1a1b26",
      "#16161e",
      "#7aa2f7",
      "#c0caf5",
      "#787c99",
      "#9ece6a",
      "#e0af68",
      "#f7768e",
      {
        elevated: "#24283b",
        border: "#292e42",
        accent2: "#bb9af7",
        accent3: "#7dcfff",
        info: "#7dcfff",
        syntaxKeyword: "#bb9af7",
        syntaxString: "#9ece6a",
        syntaxNumber: "#ff9e64",
        syntaxFunction: "#7aa2f7",
        syntaxType: "#2ac3de",
        syntaxComment: "#565f89",
      },
    ),
    palette(
      "#e1e2e7",
      "#d5d6db",
      "#2e7de9",
      "#343b58",
      "#6172b0",
      "#587539",
      "#8c6c3e",
      "#f52a65",
      {
        elevated: "#c4c8da",
        border: "#b4b5b9",
        accent2: "#9854f1",
        accent3: "#007197",
        info: "#007197",
        syntaxKeyword: "#9854f1",
        syntaxString: "#587539",
        syntaxNumber: "#b15c00",
        syntaxFunction: "#2e7de9",
        syntaxType: "#007197",
        syntaxComment: "#848cb5",
      },
    ),
    {
      author: "enkia",
      license: "MIT",
    },
  ),
  preset(
    "nord",
    "Nord",
    "Arctic, north-bluish Polar Night dark and Snow Storm light palettes.",
    palette(
      "#2e3440",
      "#272c36",
      "#88c0d0",
      "#eceff4",
      "#9aa5ba",
      "#a3be8c",
      "#ebcb8b",
      "#bf616a",
      {
        elevated: "#3b4252",
        border: "#4c566a",
        accent2: "#81a1c1",
        accent3: "#b48ead",
        info: "#88c0d0",
        syntaxKeyword: "#81a1c1",
        syntaxString: "#a3be8c",
        syntaxNumber: "#b48ead",
        syntaxFunction: "#88c0d0",
        syntaxType: "#8fbcbb",
        syntaxComment: "#616e88",
      },
    ),
    palette(
      "#eceff4",
      "#e5e9f0",
      "#5e81ac",
      "#2e3440",
      "#4c566a",
      "#5f7d4b",
      "#9a732a",
      "#bf616a",
      {
        elevated: "#d8dee9",
        border: "#c8d0e0",
        accent2: "#4c7299",
        accent3: "#8f6a88",
        info: "#5e81ac",
        syntaxKeyword: "#5e81ac",
        syntaxString: "#5f7d4b",
        syntaxNumber: "#8f6a88",
        syntaxFunction: "#4c7299",
        syntaxType: "#4a807f",
        syntaxComment: "#6a768c",
      },
    ),
    {
      author: "Arctic Ice Studio",
      license: "MIT",
      style: { radius: 6 },
    },
  ),
  preset(
    "gruvbox",
    "Gruvbox",
    "Retro groove warm palette with earthy browns, amber, olive, and burnt orange.",
    palette(
      "#282828",
      "#1d2021",
      "#fe8019",
      "#ebdbb2",
      "#a89984",
      "#b8bb26",
      "#fabd2f",
      "#fb4934",
      {
        elevated: "#3c3836",
        border: "#504945",
        accent2: "#fabd2f",
        accent3: "#83a598",
        info: "#83a598",
        syntaxKeyword: "#fb4934",
        syntaxString: "#b8bb26",
        syntaxNumber: "#d3869b",
        syntaxFunction: "#fabd2f",
        syntaxType: "#8ec07c",
        syntaxComment: "#928374",
      },
    ),
    palette(
      "#fbf1c7",
      "#f2e5bc",
      "#af3a03",
      "#3c3836",
      "#665c54",
      "#79740e",
      "#b57614",
      "#9d0006",
      {
        elevated: "#ebdbb2",
        border: "#d5c4a1",
        accent2: "#b57614",
        accent3: "#076678",
        info: "#076678",
        syntaxKeyword: "#9d0006",
        syntaxString: "#79740e",
        syntaxNumber: "#8f3f71",
        syntaxFunction: "#b57614",
        syntaxType: "#427b58",
        syntaxComment: "#7c6f64",
      },
    ),
    {
      author: "morhetz",
      license: "MIT",
      style: { radius: 4 },
    },
  ),
  preset(
    "rose-pine",
    "Rosé Pine",
    "All natural pine, faux fur, and a bit of soho vibes — Main dark and Dawn light.",
    palette(
      "#191724",
      "#1f1d2e",
      "#ebbcba",
      "#e0def4",
      "#908caa",
      "#9ccfd8",
      "#f6c177",
      "#eb6f92",
      {
        elevated: "#26233a",
        border: "#403d52",
        accent2: "#c4a7e7",
        accent3: "#9ccfd8",
        info: "#9ccfd8",
        syntaxKeyword: "#31748f",
        syntaxString: "#f6c177",
        syntaxNumber: "#ebbcba",
        syntaxFunction: "#eb6f92",
        syntaxType: "#9ccfd8",
        syntaxComment: "#6e6a86",
      },
    ),
    palette(
      "#faf4ed",
      "#fffaf3",
      "#d7827e",
      "#575279",
      "#797593",
      "#286983",
      "#ea9d34",
      "#b4637a",
      {
        elevated: "#f2e9e1",
        border: "#dfdad9",
        accent2: "#907aa9",
        accent3: "#56949f",
        info: "#56949f",
        syntaxKeyword: "#286983",
        syntaxString: "#ea9d34",
        syntaxNumber: "#d7827e",
        syntaxFunction: "#b4637a",
        syntaxType: "#56949f",
        syntaxComment: "#9893a5",
      },
    ),
    {
      author: "Rosé Pine",
      license: "MIT",
      style: { radius: 10 },
    },
  ),
  preset(
    "solarized",
    "Solarized",
    "Precision symmetrical dark and light color scheme built around deep teal and warm cream.",
    palette(
      "#002b36",
      "#073642",
      "#268bd2",
      "#93a1a1",
      "#657b83",
      "#859900",
      "#b58900",
      "#dc322f",
      {
        elevated: "#0b3d4a",
        border: "#1c4e5b",
        accent2: "#2aa198",
        accent3: "#cb4b16",
        info: "#2aa198",
        syntaxKeyword: "#859900",
        syntaxString: "#2aa198",
        syntaxNumber: "#d33682",
        syntaxFunction: "#268bd2",
        syntaxType: "#b58900",
        syntaxComment: "#586e75",
      },
    ),
    palette(
      "#fdf6e3",
      "#eee8d5",
      "#268bd2",
      "#586e75",
      "#657b83",
      "#859900",
      "#b58900",
      "#dc322f",
      {
        elevated: "#e6dfc9",
        border: "#d3ccb8",
        accent2: "#2aa198",
        accent3: "#cb4b16",
        info: "#2aa198",
        syntaxKeyword: "#859900",
        syntaxString: "#2aa198",
        syntaxNumber: "#d33682",
        syntaxFunction: "#268bd2",
        syntaxType: "#b58900",
        syntaxComment: "#93a1a1",
      },
    ),
    {
      author: "Ethan Schoonover",
      license: "MIT",
      style: { radius: 4 },
    },
  ),
  preset(
    "kanagawa",
    "Kanagawa",
    "Sumi ink and soft gold inspired by Hokusai's Great Wave — Wave dark and Lotus light.",
    palette(
      "#1f1f28",
      "#16161d",
      "#7e9cd8",
      "#dcd7ba",
      "#9a998e",
      "#98bb6c",
      "#e6c384",
      "#ff5d62",
      {
        elevated: "#2a2a37",
        border: "#363646",
        accent2: "#957fb8",
        accent3: "#ffa066",
        info: "#7fb4ca",
        syntaxKeyword: "#957fb8",
        syntaxString: "#98bb6c",
        syntaxNumber: "#d27e99",
        syntaxFunction: "#7e9cd8",
        syntaxType: "#7aa89f",
        syntaxComment: "#727169",
      },
    ),
    palette(
      "#f2ecbc",
      "#e7dba0",
      "#4d699b",
      "#545464",
      "#716e61",
      "#6f894e",
      "#cc6d00",
      "#c84053",
      {
        elevated: "#dcd5ac",
        border: "#c9c095",
        accent2: "#624c83",
        accent3: "#b35b79",
        info: "#597b75",
        syntaxKeyword: "#624c83",
        syntaxString: "#6f894e",
        syntaxNumber: "#b35b79",
        syntaxFunction: "#4d699b",
        syntaxType: "#597b75",
        syntaxComment: "#8a8980",
      },
    ),
    {
      author: "rebelot",
      license: "MIT",
    },
  ),
  preset(
    "everforest",
    "Everforest",
    "Comfortable, eye-friendly forest green palette designed to be warm and soft.",
    palette(
      "#2d353b",
      "#232a2e",
      "#a7c080",
      "#d3c6aa",
      "#859289",
      "#a7c080",
      "#dbbc7f",
      "#e67e80",
      {
        elevated: "#343f44",
        border: "#475258",
        accent2: "#7fbbb3",
        accent3: "#d699b6",
        info: "#83c092",
        syntaxKeyword: "#e67e80",
        syntaxString: "#a7c080",
        syntaxNumber: "#d699b6",
        syntaxFunction: "#7fbbb3",
        syntaxType: "#dbbc7f",
        syntaxComment: "#859289",
      },
    ),
    palette(
      "#fdf6e3",
      "#f4f0d9",
      "#8da101",
      "#5c6a72",
      "#829181",
      "#8da101",
      "#dfa000",
      "#f85552",
      {
        elevated: "#efebd4",
        border: "#d8d3ba",
        accent2: "#3a94c5",
        accent3: "#df69ba",
        info: "#35a77c",
        syntaxKeyword: "#f85552",
        syntaxString: "#8da101",
        syntaxNumber: "#df69ba",
        syntaxFunction: "#3a94c5",
        syntaxType: "#dfa000",
        syntaxComment: "#939f91",
      },
    ),
    {
      author: "sainnhe",
      license: "MIT",
    },
  ),
  preset(
    "github",
    "GitHub",
    "Clean, high-legibility Primer Dark and Light palettes used across GitHub.",
    palette(
      "#0d1117",
      "#161b22",
      "#2f81f7",
      "#e6edf3",
      "#8b949e",
      "#3fb950",
      "#d29922",
      "#f85149",
      {
        elevated: "#21262d",
        border: "#30363d",
        accent2: "#a371f7",
        accent3: "#3fb950",
        info: "#58a6ff",
        syntaxKeyword: "#ff7b72",
        syntaxString: "#a5d6ff",
        syntaxNumber: "#79c0ff",
        syntaxFunction: "#d2a8ff",
        syntaxType: "#ffa657",
        syntaxComment: "#8b949e",
      },
    ),
    palette(
      "#ffffff",
      "#f6f8fa",
      "#0969da",
      "#1f2328",
      "#656d76",
      "#1a7f37",
      "#9a6700",
      "#cf222e",
      {
        elevated: "#eaeef2",
        border: "#d0d7de",
        accent2: "#8250df",
        accent3: "#1a7f37",
        info: "#0969da",
        syntaxKeyword: "#cf222e",
        syntaxString: "#0a3069",
        syntaxNumber: "#0550ae",
        syntaxFunction: "#8250df",
        syntaxType: "#953800",
        syntaxComment: "#6e7781",
      },
    ),
    {
      author: "GitHub Primer",
      license: "MIT",
      style: { radius: 6 },
    },
  ),
  preset(
    "monokai",
    "Monokai",
    "Classic high-contrast dark olive-charcoal with vibrant magenta, lime, and cyan syntax.",
    palette(
      "#272822",
      "#1e1f1c",
      "#a6e22e",
      "#f8f8f2",
      "#90908a",
      "#a6e22e",
      "#e6db74",
      "#f92672",
      {
        elevated: "#3e3d32",
        border: "#49483e",
        accent2: "#f92672",
        accent3: "#66d9ef",
        info: "#66d9ef",
        syntaxKeyword: "#f92672",
        syntaxString: "#e6db74",
        syntaxNumber: "#ae81ff",
        syntaxFunction: "#a6e22e",
        syntaxType: "#66d9ef",
        syntaxComment: "#75715e",
      },
    ),
    palette(
      "#fafafa",
      "#f0f0ec",
      "#e11d64",
      "#272822",
      "#75715e",
      "#5f8c00",
      "#a38600",
      "#d91b5c",
      {
        elevated: "#e6e6e0",
        border: "#d4d4cc",
        accent2: "#7c3aed",
        accent3: "#0089a7",
        info: "#0089a7",
        syntaxKeyword: "#e11d64",
        syntaxString: "#a38600",
        syntaxNumber: "#7c3aed",
        syntaxFunction: "#5f8c00",
        syntaxType: "#0089a7",
        syntaxComment: "#90908a",
      },
    ),
    {
      author: "Classic Monokai",
      license: "MIT",
      style: { radius: 4 },
    },
  ),
  preset(
    "ayu",
    "Ayu",
    "Crisp modern dark slate and warm golden accents — Ayu Mirage dark and Ayu Light.",
    palette(
      "#1f2430",
      "#191e2a",
      "#ffcc66",
      "#cbccc6",
      "#707a8c",
      "#bae67e",
      "#ffa759",
      "#f28779",
      {
        elevated: "#272d38",
        border: "#333b4a",
        accent2: "#73d0ff",
        accent3: "#d4bfff",
        info: "#73d0ff",
        syntaxKeyword: "#ffa759",
        syntaxString: "#bae67e",
        syntaxNumber: "#d4bfff",
        syntaxFunction: "#ffd580",
        syntaxType: "#73d0ff",
        syntaxComment: "#5c6773",
      },
    ),
    palette(
      "#fafafa",
      "#f3f4f5",
      "#e67e22",
      "#5c6166",
      "#787f87",
      "#86b300",
      "#c97a16",
      "#f07171",
      {
        elevated: "#e7e8e9",
        border: "#d8d9db",
        accent2: "#399ee6",
        accent3: "#a37acc",
        info: "#399ee6",
        syntaxKeyword: "#fa8d3e",
        syntaxString: "#86b300",
        syntaxNumber: "#a37acc",
        syntaxFunction: "#f2ae49",
        syntaxType: "#399ee6",
        syntaxComment: "#abb0b6",
      },
    ),
    {
      author: "Ayu Theme",
      license: "MIT",
    },
  ),
  preset(
    "vesper",
    "Vesper",
    "Minimal obsidian dark with warm peach and mint highlights.",
    palette(
      "#101010",
      "#161616",
      "#ffc799",
      "#ffffff",
      "#a0a0a0",
      "#99ffe4",
      "#ffc799",
      "#ff8080",
      {
        elevated: "#1c1c1c",
        border: "#282828",
        accent2: "#99ffe4",
        accent3: "#a0a0a0",
        info: "#99ffe4",
        syntaxKeyword: "#a0a0a0",
        syntaxString: "#99ffe4",
        syntaxNumber: "#ffc799",
        syntaxFunction: "#ffc799",
        syntaxType: "#ffc799",
        syntaxComment: "#8b8b8b",
      },
    ),
    palette(
      "#fafafa",
      "#f2f2f2",
      "#b85d19",
      "#101010",
      "#666666",
      "#0f7a5c",
      "#9e5a10",
      "#cc3333",
      {
        elevated: "#e8e8e8",
        border: "#dcdcdc",
        accent2: "#0f7a5c",
        accent3: "#666666",
        info: "#0f7a5c",
        syntaxKeyword: "#666666",
        syntaxString: "#0f7a5c",
        syntaxNumber: "#b85d19",
        syntaxFunction: "#b85d19",
        syntaxType: "#b85d19",
        syntaxComment: "#888888",
      },
    ),
    {
      author: "Rauno Freiberg",
      license: "MIT",
      style: { radius: 6, shadow: 0 },
    },
  ),
  preset(
    "synthwave-84",
    "SynthWave '84",
    "Retro 80s violet twilight with electric magenta, laser cyan, and sunset gold.",
    palette(
      "#262335",
      "#1f1c2e",
      "#ff7edb",
      "#ffffff",
      "#989ec9",
      "#72f1b8",
      "#fede5d",
      "#fe4450",
      {
        elevated: "#34294f",
        border: "#493d68",
        accent2: "#36f9f6",
        accent3: "#fede5d",
        info: "#36f9f6",
        syntaxKeyword: "#fede5d",
        syntaxString: "#ff8b39",
        syntaxNumber: "#f97e72",
        syntaxFunction: "#36f9f6",
        syntaxType: "#fe4450",
        syntaxComment: "#848bbd",
      },
    ),
    palette(
      "#fbf8ff",
      "#f2ecfa",
      "#c92a9b",
      "#262335",
      "#6b648a",
      "#18855c",
      "#a37500",
      "#d62839",
      {
        elevated: "#e7ddf5",
        border: "#d6c8eb",
        accent2: "#0a8791",
        accent3: "#c76b00",
        info: "#0a8791",
        syntaxKeyword: "#a37500",
        syntaxString: "#c76b00",
        syntaxNumber: "#d62839",
        syntaxFunction: "#0a8791",
        syntaxType: "#c92a9b",
        syntaxComment: "#7c759c",
      },
    ),
    {
      author: "Robb Owen",
      license: "MIT",
    },
  ),
  preset(
    "flexoki",
    "Flexoki",
    "Inky, warm paper color scheme crafted for long reading and writing sessions.",
    palette(
      "#100f0f",
      "#1c1b1a",
      "#4385be",
      "#cecdc3",
      "#878580",
      "#879a39",
      "#d0a215",
      "#d14d41",
      {
        elevated: "#282726",
        border: "#343331",
        accent2: "#3aa99f",
        accent3: "#da702c",
        info: "#3aa99f",
        syntaxKeyword: "#879a39",
        syntaxString: "#3aa99f",
        syntaxNumber: "#8b7ec8",
        syntaxFunction: "#da702c",
        syntaxType: "#d0a215",
        syntaxComment: "#878580",
      },
    ),
    palette(
      "#fffcf0",
      "#f2f0e5",
      "#205ea6",
      "#100f0f",
      "#6f6e69",
      "#66800b",
      "#ad8301",
      "#af3029",
      {
        elevated: "#e6e4d9",
        border: "#cecdc3",
        accent2: "#24837b",
        accent3: "#bc5215",
        info: "#24837b",
        syntaxKeyword: "#66800b",
        syntaxString: "#24837b",
        syntaxNumber: "#5e409d",
        syntaxFunction: "#bc5215",
        syntaxType: "#ad8301",
        syntaxComment: "#878580",
      },
    ),
    {
      author: "Steph Ango",
      license: "MIT",
      defaultAppearance: "light",
      style: { radius: 6 },
    },
  ),
];
presets[0].author = "Comfy community";
presets[0].license = "Unspecified";
presets[0].modes.dark!.overrides = { input: "#191f2e", elevated: "#101320" };
presets[0].description +=
  " Dark palette from comfy-themes; light companion by ThemeSpace.";
presets[4].defaultAppearance = "light";
export function remixTheme(source: Theme, version?: number): Theme {
  const result = structuredClone(source);
  result.id = slugify(`${source.id}-remix`);
  result.name = `${source.name} remix`.slice(0, 80);
  result.author = "You";
  result.parent = {
    id: source.id,
    name: source.name,
    author: source.author,
    ...(version ? { version } : {}),
  };
  return result;
}
