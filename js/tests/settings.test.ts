import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canonical } from "../../web/lib/codes";
import { presets } from "../../web/lib/theme";
import { change, controls, valueOf, worn } from "../src/core/controls";
import { copyDraft, createDraft, editDraft, roles, saveDraft, setColor } from "../src/core/draft";
import {
  add,
  builtIn,
  choose,
  codeFor,
  defaultSettings,
  loadThemes,
  mainList,
  readSettings,
  remove,
  search,
  type Settings,
} from "../src/core/settings";
import { darkOnly, fixture, fixtureFile, mine, nord } from "./shared";

const known = await loadThemes();
const adding = (settings: Settings, ...themes: (typeof nord)[]) =>
  themes.reduce((s, theme) => add(s, theme, undefined, known).settings, settings);

test("the Rust crate and this package agree", () => {
  assert.equal(readFileSync(fixtureFile, "utf8"), fixture(), "Run: npm run fixture");
  const { settings } = JSON.parse(fixture());
  assert.deepEqual(readSettings(settings), settings);
});

test("light and dark can wear different themes", () => {
  let settings = choose(defaultSettings, nord, "light");
  assert.deepEqual([settings.light.id, settings.dark.id], ["nord", "comfy"]);
  settings = choose(settings, nord);
  assert.equal(settings.dark.id, "nord");
  // A theme with one appearance takes only that one.
  settings = adding(defaultSettings, darkOnly("night"));
  assert.deepEqual([settings.light.id, settings.dark.id], ["comfy", "night"]);
  assert.equal(choose(settings, darkOnly("night"), "light").light.id, "comfy");
});

test("the main list has the featured, the own and the ones in use", () => {
  const zenburn = known.find((t) => t.id === "zenburn")!;
  const settings = choose(adding(defaultSettings, mine("mine")), zenburn, "dark");
  assert.deepEqual(mainList(settings).map((t) => t.id).slice(6), ["mine", "zenburn"]);
});

test("what can't be read in saved settings becomes the default", () => {
  for (const bad of [null, 5, "x", [], { mode: "blue", added: {}, changes: 3 }])
    assert.deepEqual(readSettings(bad), defaultSettings);
  const saved = JSON.parse(fixture()).settings;
  saved.light = darkOnly("night");
  saved.changes = { size: 900, contrast: "high", radius: null };
  saved.added.push({ theme: {} }, null);
  const read = readSettings(saved);
  assert.equal(read.light.id, "comfy", "it has no light version");
  assert.equal(read.dark.id, "mine", "the rest is kept");
  assert.deepEqual(read.changes, { size: 22 });
  assert.equal(read.added.length, 1);
});

test("adding never loses a theme", () => {
  assert.deepEqual(adding(defaultSettings, nord).added, [], "it's already here");
  // A built-in theme's ID belongs to it, loaded or not.
  for (const list of [known, presets]) {
    const taken = add(defaultSettings, mine("zenburn"), undefined, list);
    assert.equal(taken.theme.id, "zenburn-2");
  }
  let settings = adding(defaultSettings, mine("nord"));
  const { style } = nord;
  const newer = mine("nord-2", { style: { ...style, radius: 1 } });
  settings = adding(settings, newer);
  assert.equal(settings.added.length, 1, "a newer copy takes its place");
  assert.equal(settings.light.style.radius, 1);
  settings = adding(settings, mine("nord-2", { author: "Ada" }));
  assert.deepEqual(settings.added.map((a) => a.theme.id), ["nord-2", "nord-2-2"]);
});

test("removing the theme in use falls back", () => {
  let settings = adding(defaultSettings, mine("mine"));
  settings = choose(settings, nord, "light");
  settings = remove(settings, "mine");
  assert.deepEqual([settings.light.id, settings.dark.id], ["nord", "comfy"]);
  assert.equal(remove(settings, "nord"), settings, "built-in themes stay");
});

test("sliders belong to the app until reset", () => {
  for (const control of controls) {
    const before = valueOf(control, defaultSettings, "dark");
    let settings = change(defaultSettings, control, 1e9);
    assert.equal(valueOf(control, settings, "dark"), control.max);
    settings = choose(change(settings, control, -1e9), nord);
    assert.equal(valueOf(control, settings, "light"), control.min);
    assert.doesNotThrow(() => canonical(worn(settings, "dark")));
    settings = change(choose(settings, presets[0]), control, undefined);
    assert.equal(valueOf(control, settings, "dark"), before);
    assert.deepEqual(settings, defaultSettings);
  }
});

test("every built-in theme has a code that finds it", async () => {
  assert.ok(known.length > 400);
  for (const theme of known)
    assert.equal(await builtIn(codeFor(defaultSettings, theme.id)!), theme);
  assert.equal(await builtIn("BBBBB"), undefined);
});

test("search looks at names and authors", () => {
  assert.deepEqual(search(known, "MOCHA cat").map((t) => t.id), ["catppuccin-mocha"]);
  assert.ok(search(known, "Bram de Haan").length >= 10, "by author");
  assert.equal(search(known, " ").length, known.length);
});

test("a new theme starts from the ones in use", () => {
  const start = choose(defaultSettings, nord, "light");
  let draft = createDraft(start);
  assert.equal(draft.theme.modes.light!.background, nord.modes.light!.background);
  draft = setColor(draft, roles[0], "dark", "#010203");
  assert.throws(() => saveDraft(start, { ...draft, name: " " }), /Give the theme a name/);
  draft.name = "Comfy";
  const { settings, theme } = saveDraft(start, draft);
  assert.deepEqual([theme.id, theme.parent!.name], ["comfy-2", "Comfy"]);
  assert.equal(settings.dark.modes.dark!.background, "#010203");
  assert.equal(saveDraft(settings, draft).theme.id, "comfy-3", "two with one name");
  assert.equal(presets[0].modes.dark!.background, defaultSettings.dark.modes.dark!.background);
});

test("editing changes a theme where it's used and drops its code", () => {
  const start = add(defaultSettings, mine("mine"), "SHJLK", known).settings;
  assert.equal(saveDraft(start, editDraft(start.added[0].theme)).settings, start);
  const accent = roles.find((r) => r.key === "accent")!;
  const draft = setColor(editDraft(start.added[0].theme), accent, "dark", "#FF0000");
  const { settings } = saveDraft(start, draft);
  assert.equal(settings.dark.modes.dark!.accent, "#ff0000");
  assert.deepEqual([settings.added.length, codeFor(settings, "mine")], [1, undefined]);
  assert.equal(setColor(draft, accent, "dark", "#ff00"), draft, "half typed");
  const long = copyDraft(mine("long", { name: "x".repeat(80) }));
  assert.doesNotThrow(() => saveDraft(start, long));
});
