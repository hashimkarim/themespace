import {
  assignedFonts,
  parseTheme,
  presets,
  resolve,
  type Appearance,
  type Theme,
} from "./theme.js";
import { shippedCodes } from "./shipped-codes";
import catalog from "../data/catalog.json";

/**
 * What the Rust crate in `rust/themespace` ships and must match. This file
 * writes both, so the website stays the one owner of the theme format and the
 * colour maths. `npm run rust:fixtures` writes them; a test fails when they're
 * out of date.
 */
const contrasts = [50, 73, 100, 137, 200];

/** The same edits every run, so the files only change when the rules do. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- these edits break the type on purpose
const cases: [name: string, edit: (theme: Record<string, any>) => unknown][] = [
  ["as it is", (t) => t],
  ["not an object", () => []],
  ["null", () => null],
  ["version 2", (t) => ({ ...t, schemaVersion: 2 })],
  ["version missing", (t) => ({ ...t, schemaVersion: undefined })],
  ["unknown field", (t) => ({ ...t, extra: { a: 1 } })],
  ["bad default appearance", (t) => ({ ...t, defaultAppearance: "system" })],
  ["default appearance missing", (t) => ({ ...t, modes: { light: t.modes.light } })],
  ["one appearance", (t) => ({ ...t, modes: { dark: t.modes.dark, light: null } })],
  ["modes missing", (t) => ({ ...t, modes: undefined })],
  ["short colour", (t) => (t.modes.dark.accent = "#abc", t)],
  ["upper case colour", (t) => (t.modes.dark.accent = "#ABCDEF", t)],
  ["colour missing", (t) => (delete t.modes.light.muted, t)],
  ["override", (t) => (t.modes.dark.overrides = { ansi15: "#FFFFFF" }, t)],
  ["unknown override", (t) => (t.modes.dark.overrides = { ansi16: "#ffffff" }, t)],
  ["overrides missing", (t) => (delete t.modes.dark.overrides, t)],
  ["overrides a list", (t) => (t.modes.dark.overrides = [], t)],
  ["style missing", (t) => ({ ...t, style: undefined })],
  ["older style", (t) => (t.style = { radius: 6, spacing: 4, shadow: 0, motion: 0 }, t)],
  ["code size from a large size", (t) => (t.style = { size: 22, radius: 6, spacing: 4, shadow: 0, motion: 0 }, t)],
  ["fractions", (t) => (Object.assign(t.style, { radius: 6.5, shadow: 0.35 }), t)],
  ...(
    [
      ["size", 10.9, 22.1],
      ["codeSize", 9, 19],
      ["radius", -1, 25],
      ["spacing", 1, 9],
      ["shadow", -0.1, 1.1],
      ["motion", -1, 601],
      ["contrast", 49, 201],
      ["glass", 39, 101],
    ] as const
  ).flatMap(([key, low, high]): typeof cases => [
    [`${key} too low`, (t) => (t.style[key] = low, t)],
    [`${key} too high`, (t) => (t.style[key] = high, t)],
    [`${key} as text`, (t) => (t.style[key] = "14", t)],
    [`${key} null`, (t) => (t.style[key] = null, t)],
  ]),
  ["id made safe", (t) => ({ ...t, id: "  Café Crème ½ — Ünïted!! " })],
  ["id of symbols", (t) => ({ ...t, id: "★★★" })],
  ["long id", (t) => ({ ...t, id: "ab ".repeat(26) })],
  ["id too long", (t) => ({ ...t, id: "a".repeat(81) })],
  ["blank name", (t) => ({ ...t, name: "   " })],
  ["name trimmed", (t) => ({ ...t, name: "\u00a0 Nom \ufeff" })],
  ["name with a line break", (t) => ({ ...t, name: "a\nb" })],
  ["name at its limit in emoji", (t) => ({ ...t, name: "😀".repeat(40) })],
  ["name over its limit in emoji", (t) => ({ ...t, name: "😀".repeat(41) })],
  ["author missing", (t) => ({ ...t, author: undefined })],
  ["description not text", (t) => ({ ...t, description: 4 })],
  ["description cut and cleaned", (t) => ({ ...t, description: " a\tb " + "x".repeat(600) })],
  ["unknown license", (t) => ({ ...t, license: "GPL" })],
  ["all rights reserved", (t) => ({ ...t, license: "All rights reserved" })],
  ["repeated targets", (t) => ({ ...t, targets: ["css", "bat", "css"] })],
  ["bad target", (t) => ({ ...t, targets: ["CSS"] })],
  ["too many targets", (t) => ({ ...t, targets: Array(61).fill("css") })],
  ["targets missing", (t) => ({ ...t, targets: undefined })],
  ["fonts", (t) => ({ ...t, fonts: { body: "Inter", heading: "Söhne Breit", mono: "Fira Code" } })],
  ["font in another script", (t) => ({ ...t, fonts: { body: "हिन्दी फ़ॉन्ट" } })],
  ["unsafe font", (t) => ({ ...t, fonts: { body: 'x";}' } })],
  ["font name of symbols", (t) => ({ ...t, fonts: { body: "Ⓐbc" } })],
  ["font ending in a space", (t) => ({ ...t, fonts: { body: "Inter " } })],
  ["font name too long", (t) => ({ ...t, fonts: { body: "a".repeat(61) } })],
  ["fonts null", (t) => ({ ...t, fonts: null })],
  ["older sans font", (t) => ({ ...t, fonts: { sans: "Lora" } })],
  ["older assigned fonts", (t) => ({ ...t, id: "preset-nord", fonts: { sans: "Rubik", mono: "Source Code Pro", size: 15 } })],
  ["older assigned fonts of a parent", (t) => ({ ...t, id: "mine", parent: { id: "nord", name: "Nord", author: "x" }, fonts: { sans: "Rubik", mono: "Source Code Pro", size: 15 } })],
  ["older chosen fonts", (t) => ({ ...t, fonts: { sans: "Lora", mono: "Fira Code", size: 15 } })],
  ["older default fonts", (t) => ({ ...t, fonts: { sans: "Geist", mono: "Geist Mono", size: 15 } })],
  ["older import", (t) => ({ ...t, author: "Imported", fonts: { sans: "Plus Jakarta Sans", mono: "JetBrains Mono", size: 14 } })],
  ["older scan", (t) => ({ ...t, author: "ThemeSpace Companion", fonts: { sans: "Lora", mono: "JetBrains Mono", size: 14 } })],
  ["older scan without a font", (t) => ({ ...t, author: "ThemeSpace Companion", fonts: { sans: "Geist", mono: "Fira Code", size: 14 } })],
  ["font pack", (t) => ({ ...t, fonts: { body: "Inter" }, fontPack: { id: "A Pack", name: "A pack", author: "Me" } })],
  ["font pack without fonts", (t) => ({ ...t, fontPack: { id: "a", name: "A", author: "Me" } })],
  ["parent", (t) => ({ ...t, parent: { id: "nord", name: "Nord", author: "x", version: 3 } })],
  ["parent version zero", (t) => ({ ...t, parent: { id: "nord", name: "Nord", author: "x", version: 0 } })],
  ["parent without a name", (t) => ({ ...t, parent: { id: "nord", author: "x" } })],
];

function parsed(input: unknown) {
  try {
    return { theme: parseTheme(input) };
  } catch (error) {
    return { error: (error as Error).message };
  }
}

export async function rustFiles(): Promise<Record<string, string>> {
  const colours = presets.flatMap((preset) =>
    contrasts.flatMap((contrast) =>
      (Object.keys(preset.modes) as Appearance[]).map((appearance) => ({
        id: preset.id,
        contrast,
        appearance,
        colors: resolve(
          { ...preset, style: { ...preset.style, contrast } } as Theme,
          appearance,
        ),
      })),
    ),
  );
  const list = (items: unknown[]) =>
    "[\n" + items.map((item) => JSON.stringify(item)).join(",\n") + "\n]\n";
  return {
    "data/themes.json": list(presets.map(parseTheme)),
    "data/catalog.json": list(catalog),
    "data/codes.json":
      JSON.stringify(
        Object.fromEntries(
          [...(await shippedCodes())].map(([code, theme]) => [code, theme.id]),
        ),
        null,
        1,
      ) + "\n",
    "data/assigned-fonts.json": JSON.stringify(assignedFonts, null, 1) + "\n",
    "tests/fixtures/colors.json": list(colours),
    "tests/fixtures/parse.json": list(
      cases.map(([name, edit]) => {
        const nord = presets.find((p) => p.id === "nord");
        // Through JSON, as a file would arrive.
        const input = JSON.parse(
          JSON.stringify(edit(JSON.parse(JSON.stringify(nord))) ?? null),
        );
        return { name, input, ...parsed(input) };
      }),
    ),
  };
}
