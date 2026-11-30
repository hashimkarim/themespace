import assert from "node:assert/strict";
import { test } from "node:test";
import { auditColorBlind, auditContrast } from "../lib/accessibility";
import { imageFile, imageRequest, textModels, textRequest, themeFromAnswer } from "../lib/describe";
import { parseTheme, presets } from "../lib/theme";

const palette = {
  background: "#101820", surface: "#18232E", foreground: "#E8F0F2", muted: "#9DB0B8", accent: "#5FD1C1",
  success: "#7BD88F", warning: "#F2C14E", error: "#FF7A70", button: "#FF8F70",
};
const light = { ...palette, background: "#f7faf9", surface: "#edf3f1", foreground: "#16211f", muted: "#55665f", accent: "#0f7a6c", button: "#c9502f" };
const answer = { name: "Tidepool", description: "Wet slate and sea glass.", prefers: "dark", dark: palette, light, radius: 12 };
const base = presets[0];

test("a good answer becomes a checked theme, and keeps what wasn't asked for", () => {
  const theme = themeFromAnswer(answer, { ...base, fonts: { body: "Inter" } });
  assert.equal(theme.name, "Tidepool");
  assert.equal(theme.id, "tidepool");
  assert.equal(theme.modes.dark!.background, "#101820");
  assert.equal(theme.modes.dark!.overrides.accentFill, "#ff8f70");
  assert.equal(theme.style.radius, 12);
  assert.deepEqual(theme.fonts, { body: "Inter" });
  assert.equal(theme.parent, undefined);
  assert.deepEqual(parseTheme(theme), theme);
});

test("an unreadable answer is repaired, in both modes", () => {
  const bad = { ...palette, foreground: "#26313a", muted: "#1d2a35", accent: "#203040", success: "#c08030", warning: "#c08030", error: "#c08030" };
  const theme = themeFromAnswer({ ...answer, dark: bad, light: { ...light, foreground: "#dddddd" } }, base);
  for (const mode of ["dark", "light"] as const) {
    assert.ok(auditContrast(theme, mode).every((c) => c.pass), mode);
    assert.deepEqual(auditColorBlind(theme, mode), [], mode);
  }
});

test("answers wrapped in prose or code are read; anything else is refused plainly", () => {
  assert.equal(themeFromAnswer("Here you go:\n```json\n" + JSON.stringify(answer) + "\n```", base).name, "Tidepool");
  for (const junk of ["", "no", "[]", null, 4, "{"])
    assert.throws(() => themeFromAnswer(junk, base), /didn't answer with a theme/);
  assert.throws(() => themeFromAnswer({ ...answer, dark: { ...palette, accent: "red;}*{}" } }, base), /dark accent/);
  assert.throws(() => themeFromAnswer({ ...answer, light: undefined }, base), /light background/);
});

test("nothing in an answer can be more than a theme", () => {
  const theme = themeFromAnswer(
    { ...answer, name: "<script>\u0000" + "x".repeat(200), description: 9, radius: 1e9, style: { font: "x" }, targets: ["rm"], dark: { ...palette, overrides: { accentFill: "url(x)" } } },
    base,
  );
  assert.ok(theme.name.length <= 60 && !theme.name.includes("\u0000"));
  assert.equal(theme.description, "");
  assert.equal(theme.style.radius, 24);
  assert.deepEqual(theme.targets, base.targets);
  assert.equal(theme.modes.dark!.overrides.accentFill, "#ff8f70");
});

test("requests carry the words, bounded, and the theme only when changing it", () => {
  const words = "x".repeat(5000);
  assert.ok(textRequest(words).length < 2200);
  assert.ok(!textRequest("calm").includes(base.name));
  assert.ok(textRequest("calmer", base).includes(base.modes.dark!.background));
  assert.match(imageRequest("a tidepool"), /No text/);
  assert.deepEqual(textModels({ models: ["a"], modelCatalog: { models: ["b"] } }), ["a"]);
  assert.deepEqual(textModels({ modelCatalog: { models: ["b"] } }), ["b"]);
});

test("only pictures become files", () => {
  const file = imageFile({ mediaType: "image/png", data: btoa("abc") });
  assert.equal(file.type, "image/png");
  assert.equal(file.size, 3);
  assert.throws(() => imageFile({ mediaType: "image/svg+xml", data: "" }));
});
