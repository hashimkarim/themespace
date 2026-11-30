import { makeAccessible } from "./accessibility";
import {
  baseRoles,
  hexPattern,
  parseTheme,
  slugify,
  type Appearance,
  type Palette,
  type Theme,
} from "./theme";

/*
 * Words to a theme, by a model the person connects. What comes back is only a
 * suggestion: every color is checked, and then made readable like any other.
 */

const roles: Record<(typeof baseRoles)[number], string> = {
  background: "the page",
  surface: "panels and cards on the page, close to it but distinct",
  foreground: "body text",
  muted: "secondary text, still comfortable to read",
  accent: "links and highlights, on the page",
  success: "good news",
  warning: "caution",
  error: "failure",
};
const limit = 2000;
const clean = (words: string) => words.trim().slice(0, limit);
export const textInstructions = [
  "You design color themes for apps, editors, and terminals.",
  "Answer with one JSON object and nothing else, in this shape:",
  '{"name": string, "description": string, "prefers": "dark" | "light", "dark": palette, "light": palette, "radius": 0-24}',
  "A palette gives a six-digit hex color for each of:",
  ...baseRoles.map((role) => `- ${role}: ${roles[role]}`),
  "- button: the fill of a main button; its text color is chosen for it",
  "Take the mood from the description: its light, materials, time, and place. Be specific and restrained, not a generic rainbow.",
  "Both palettes are the same theme: one at night, one by day. Dark backgrounds stay below 25% lightness, light ones above 88%.",
  "Success, warning, and error must be easy to tell apart, also without red or green cones.",
  "Body text needs a contrast of at least 7:1 on both background and surface, and everything else at least 4.5:1.",
  "Name it in one to three words. Describe it in one short sentence. Use no brand names.",
].join("\n");

/** The request for a theme, or for a change to the one at hand. */
export function textRequest(words: string, base?: Theme): string {
  const ask = clean(words);
  if (!base) return `Design a theme from this description:\n${ask}`;
  const shown = Object.fromEntries(
    Object.entries(base.modes).map(([mode, palette]) => [
      mode,
      {
        ...Object.fromEntries(baseRoles.map((role) => [role, palette[role]])),
        button: palette.overrides.accentFill ?? palette.accent,
      },
    ]),
  );
  return [
    "Change this theme:",
    JSON.stringify({
      name: base.name,
      ...shown,
      radius: base.style.radius,
    }),
    `Change only what this asks for, and keep the rest as it is:\n${ask}`,
  ].join("\n");
}

/** A picture to take colors from, rather than one to look at. */
export const imageRequest = (words: string) =>
  [
    "Generate exactly one image: a mood picture that a color palette will be taken from.",
    `Its subject and atmosphere: ${clean(words)}`,
    "Give it one dominant tone for backgrounds, a clear second tone, and two or three smaller, vivid accents that stand apart from each other.",
    "Large, calm areas of color. No text, letters, logos, frames, or interface elements.",
  ].join("\n");

/** Read an answer, whatever the model wrapped it in. */
function answerObject(answer: unknown): Record<string, unknown> {
  if (answer && typeof answer === "object" && !Array.isArray(answer))
    return answer as Record<string, unknown>;
  const text = typeof answer === "string" ? answer : "";
  const start = text.indexOf("{"),
    end = text.lastIndexOf("}");
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    if (value && typeof value === "object" && !Array.isArray(value))
      return value as Record<string, unknown>;
  } catch {
    /* falls through */
  }
  throw new Error("The model didn't answer with a theme. Try again.");
}
const line = (value: unknown, max: number) =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .trim()
        .slice(0, max)
        .trim()
    : "";
function paletteFrom(raw: unknown, mode: Appearance): Palette {
  const given = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const color = (role: string) => {
    const value = given[role];
    if (typeof value !== "string" || !hexPattern.test(value))
      throw new Error(`The model left out the ${mode} ${role} color. Try again.`);
    return value.toLowerCase();
  };
  const base = Object.fromEntries(
    baseRoles.map((role) => [role, color(role)]),
  ) as Omit<Palette, "overrides">;
  const button = color("button");
  return {
    ...base,
    overrides: button === base.accent ? {} : { accentFill: button },
  };
}

/** A checked, readable theme from a model's answer. */
export function themeFromAnswer(answer: unknown, base: Theme): Theme {
  const raw = answerObject(answer);
  const name = line(raw.name, 60) || "Described theme";
  const radius =
    typeof raw.radius === "number" && Number.isFinite(raw.radius)
      ? Math.round(Math.min(24, Math.max(0, raw.radius)))
      : base.style.radius;
  let theme: Theme = {
    ...base,
    id: slugify(name),
    name,
    description: line(raw.description, 160),
    defaultAppearance:
      raw.prefers === "light" || raw.prefers === "dark"
        ? raw.prefers
        : base.defaultAppearance,
    modes: {
      dark: paletteFrom(raw.dark, "dark"),
      light: paletteFrom(raw.light, "light"),
    },
    style: { ...base.style, radius },
  };
  delete theme.parent;
  for (const mode of ["dark", "light"] as const)
    theme = makeAccessible(theme, mode);
  return parseTheme(theme);
}

/** A generated picture as a file, for the same tool any picture goes through. */
export function imageFile(image: { mediaType: string; data: string }): File {
  if (!/^image\/(png|jpeg|webp)$/.test(image.mediaType))
    throw new Error("The model returned a picture ThemeSpace can't read.");
  const bytes = Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0));
  return new File([bytes], `described.${image.mediaType.slice(6)}`, {
    type: image.mediaType,
  });
}

/** Models a person can pick: what the host allows, else what the account reports. */
export function textModels(provider: {
  models?: string[];
  modelCatalog?: { models: string[] };
}): string[] {
  return provider.models?.length
    ? provider.models
    : (provider.modelCatalog?.models ?? []);
}
