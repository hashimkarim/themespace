import {
  allFonts,
  fontRoles,
  parseFamilies,
  slugify,
  type FontFamilies,
  type FontRole,
  type Theme,
} from "./theme";

export { allFonts, fontRoles, type FontFamilies, type FontRole };
export const fontRoleLabels: Record<FontRole, string> = {
  body: "Body text",
  heading: "Headings",
  ui: "Buttons & controls",
  mono: "Code",
};

/** A set of fonts with a name: used alone, or attached to a theme. */
export type FontPack = {
  schemaVersion: 1;
  kind: "fonts";
  id: string;
  name: string;
  author: string;
  description: string;
  fonts: FontFamilies;
};
export type PublishedFontPack = {
  id: string;
  pack: FontPack;
  version: number;
  publishedAt: string;
};

export function parseFontPack(raw: unknown): FontPack {
  const p = raw as Record<string, unknown> | null;
  if (
    !p ||
    typeof p !== "object" ||
    p.schemaVersion !== 1 ||
    p.kind !== "fonts"
  )
    throw new Error("Choose a ThemeSpace font pack.");
  const text = (value: unknown, max: number, label: string) => {
    if (typeof value !== "string" || !value.trim() || value.length > max)
      throw new Error(`Enter a ${label} of up to ${max} characters.`);
    return value.trim().replace(/[\u0000-\u001f]/g, " ");
  };
  const fonts = parseFamilies(p.fonts);
  if (!Object.keys(fonts).length)
    throw new Error("Choose at least one font for the pack.");
  return {
    schemaVersion: 1,
    kind: "fonts",
    id: slugify(text(p.id, 100, "pack ID")),
    name: text(p.name, 80, "pack name"),
    author: text(p.author, 80, "creator name"),
    description:
      typeof p.description === "string"
        ? p.description
            .trim()
            .slice(0, 300)
            .replace(/[\u0000-\u001f]/g, " ")
        : "",
    fonts,
  };
}

const starter = (
  name: string,
  description: string,
  fonts: FontFamilies,
): FontPack => ({
  schemaVersion: 1,
  kind: "fonts",
  id: slugify(name),
  name,
  author: "ThemeSpace",
  description,
  fonts,
});
export const starterPacks: FontPack[] = [
  starter("Clean Slate", "Neutral and crisp, for everything.", {
    body: "Inter",
    mono: "JetBrains Mono",
  }),
  starter("Soft Landing", "Round, friendly, easy on the eyes.", {
    body: "Plus Jakarta Sans",
    heading: "Rubik",
    mono: "Fira Code",
  }),
  starter("Night Arcade", "Wide, techy headings over calm text.", {
    body: "DM Sans",
    heading: "Space Grotesk",
    mono: "Fira Code",
  }),
  starter("Blueprint", "Engineered, with a little warmth.", {
    body: "IBM Plex Sans",
    mono: "IBM Plex Mono",
  }),
  starter("Modernist", "Sharp and Swiss.", {
    body: "Geist",
    mono: "Geist Mono",
  }),
  starter("Morning Paper", "Editorial serifs with a plain-spoken interface.", {
    body: "Newsreader",
    heading: "Fraunces",
    ui: "Instrument Sans",
    mono: "IBM Plex Mono",
  }),
  starter("Storybook", "Warm, bookish, unhurried.", {
    body: "Lora",
    heading: "Young Serif",
    ui: "Nunito Sans",
    mono: "Courier Prime",
  }),
  starter("Headliner", "Tall posters, quiet text.", {
    body: "Work Sans",
    heading: "Bebas Neue",
    mono: "Space Mono",
  }),
  starter("Cartridge", "Pixels, for the fun of it.", {
    body: "Pixelify Sans",
    heading: "Press Start 2P",
    mono: "VT323",
  }),
  starter("Easy Reader", "Letterforms made to be told apart.", {
    body: "Atkinson Hyperlegible",
    mono: "Reddit Mono",
  }),
  starter("Notebook", "Handwritten headings, tidy text.", {
    body: "Figtree",
    heading: "Caveat",
    mono: "Sometype Mono",
  }),
  starter("Terminal", "Monospace everywhere.", {
    body: "JetBrains Mono",
    heading: "JetBrains Mono",
    ui: "JetBrains Mono",
    mono: "JetBrains Mono",
  }),
];

/** Give a theme a copy of a pack's fonts, or take its fonts away. */
export function attachFonts(theme: Theme, pack: FontPack | null): Theme {
  const next = { ...theme, fonts: pack ? { ...pack.fonts } : {} };
  if (pack)
    next.fontPack = { id: pack.id, name: pack.name, author: pack.author };
  else delete next.fontPack;
  return next;
}

/** A font setting, stored apart from any theme. Each mode keeps its own fonts. */
export type FontChoice = {
  mode: "sync" | "pack" | "single" | "multi";
  pack?: FontPack;
  single?: string;
  multi: FontFamilies;
};
export const defaultFontChoice: FontChoice = { mode: "sync", multi: {} };

export function parseFontChoice(raw: unknown): FontChoice {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const given = (
    p.multi && typeof p.multi === "object" ? p.multi : {}
  ) as Record<string, unknown>;
  const multi: FontFamilies = {};
  for (const role of fontRoles) {
    const family = given[role];
    if (typeof family === "string" && allFonts.includes(family))
      multi[role] = family;
  }
  let pack: FontPack | undefined;
  try {
    if (p.pack) pack = parseFontPack(p.pack);
  } catch {
    /* an unreadable pack counts as none */
  }
  const single =
    typeof p.single === "string" && allFonts.includes(p.single)
      ? p.single
      : undefined;
  return {
    mode:
      p.mode === "single" || p.mode === "multi" || p.mode === "pack"
        ? p.mode
        : "sync",
    ...(pack ? { pack } : {}),
    ...(single ? { single } : {}),
    multi,
  };
}

/** In a pack or theme, headings and controls follow the body font unless set. */
export function packFamilies(fonts: FontFamilies): FontFamilies {
  const heading = fonts.heading ?? fonts.body,
    ui = fonts.ui ?? fonts.body;
  return {
    ...(fonts.body ? { body: fonts.body } : {}),
    ...(heading ? { heading } : {}),
    ...(ui ? { ui } : {}),
    ...(fonts.mono ? { mono: fonts.mono } : {}),
  };
}

/** The family for each role. A missing role keeps the website's own font. */
export function resolveFonts(
  choice: FontChoice,
  theme?: Pick<Theme, "fonts"> | null,
): FontFamilies {
  if (choice.mode === "pack")
    return choice.pack ? packFamilies(choice.pack.fonts) : {};
  if (choice.mode === "single")
    return choice.single
      ? packFamilies({ body: choice.single, mono: choice.single })
      : {};
  if (choice.mode === "multi") return { ...choice.multi };
  return packFamilies(theme?.fonts ?? {});
}
