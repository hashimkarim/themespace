import assert from "node:assert/strict";
import { test } from "node:test";
import {
  attachFonts,
  parseFontChoice,
  parseFontPack,
  resolveFonts,
  starterPacks,
} from "../lib/fonts";
import { existsSync, readFileSync } from "node:fs";
import { fontCatalog } from "../lib/theme";
import { planSync } from "../lib/library";
import {
  defaultPreferences,
  parsePreferences,
  siteVariables,
} from "../lib/preferences";
import { parseTheme, presets } from "../lib/theme";

const old = (extra: object, fonts: object) => {
  const { style, ...rest } = structuredClone(presets[0]);
  const { size: _size, ...oldStyle } = style;
  return parseTheme({
    ...rest,
    style: oldStyle,
    fonts: { size: 16, ...fonts },
    ...extra,
  });
};

test("fonts ThemeSpace assigned are dropped from older themes; chosen fonts stay", () => {
  const comfy = { sans: "Plus Jakarta Sans", mono: "JetBrains Mono" };
  assert.deepEqual(old({}, comfy).fonts, {});
  assert.deepEqual(
    old({ id: "x" }, { sans: "Geist", mono: "Geist Mono" }).fonts,
    {},
  );
  const parent = { id: "comfy", name: "Comfy", author: "ThemeSpace" };
  assert.deepEqual(old({ id: "x", parent }, comfy).fonts, {});
  assert.deepEqual(old({ id: "x", author: "Imported" }, comfy).fonts, {});
  assert.deepEqual(
    old({ id: "mine" }, { sans: "Inter", mono: "Fira Code" }).fonts,
    { body: "Inter", mono: "Fira Code" },
  );
  const scan = { id: "site-a", author: "ThemeSpace Companion" };
  assert.deepEqual(old(scan, { sans: "Inter", mono: "JetBrains Mono" }).fonts, {
    body: "Inter",
  });
  assert.deepEqual(old(scan, comfy).fonts, {});
  assert.equal(old({}, comfy).style.size, 16, "the base size survives");
  // Once stored in the new format, even the same pair is a deliberate choice.
  const chosen = { ...structuredClone(presets[0]), fonts: comfy };
  assert.deepEqual(parseTheme(chosen).fonts, {
    body: comfy.sans,
    mono: comfy.mono,
  });
});

test("font choices resolve by mode and only name known families", () => {
  const theme = { fonts: { body: "Inter" } };
  assert.deepEqual(resolveFonts(parseFontChoice(null), presets[0]), {});
  assert.deepEqual(resolveFonts(parseFontChoice(null), theme), {
    body: "Inter",
    heading: "Inter",
    ui: "Inter",
  });
  const choice = parseFontChoice({
    mode: "multi",
    single: "Rubik",
    multi: { heading: "DM Sans", body: "x;}*{color:red", bogus: "Inter" },
  });
  assert.deepEqual(resolveFonts(choice, theme), { heading: "DM Sans" });
  assert.equal(
    resolveFonts({ ...choice, mode: "single" }, theme).mono,
    "Rubik",
  );
  assert.deepEqual(
    resolveFonts(parseFontChoice({ mode: "single", single: "x" }), theme),
    {},
  );
});

test("site theme and fonts are tracked independently", () => {
  const fonts = { mode: "multi" as const, multi: { heading: "Rubik" } };
  const before = parsePreferences({
    ...defaultPreferences,
    themeId: "comfy",
    fonts,
  });
  const after = parsePreferences({ ...before, themeId: "orchid" });
  assert.deepEqual(after.fonts, fonts);
  const a = siteVariables(before, "dark"),
    b = siteVariables(after, "dark");
  assert.notEqual(a["--app-bg"], b["--app-bg"]);
  assert.equal(a["--app-heading"], b["--app-heading"]);
  assert.match(b["--app-heading"], /Rubik/);
  assert.match(b["--app-sans"], /geist/);
  const { fonts: _f, ...legacy } = before;
  assert.equal(parsePreferences(legacy).fonts.mode, "sync");
});

test("a theme carries its own copy of a font pack", () => {
  const pack = starterPacks[1];
  const theme = parseTheme(
    JSON.parse(JSON.stringify(attachFonts(presets[0], pack))),
  );
  assert.deepEqual(theme.fonts, pack.fonts);
  assert.equal(theme.fontPack?.name, pack.name);
  assert.equal(resolveFonts(parseFontChoice(null), theme).ui, pack.fonts.body);
  const plain = attachFonts(theme, null);
  assert.deepEqual(plain.fonts, {});
  assert.equal(plain.fontPack, undefined);
  for (const p of starterPacks) assert.deepEqual(parseFontPack(p), p);
  assert.throws(() => parseFontPack({ ...pack, fonts: {} }), /at least one/);
  assert.throws(
    () => parseFontPack({ ...pack, fonts: { body: "x;}*{}" } }),
    /supported font/,
  );
  const choice = parseFontChoice({ mode: "pack", pack });
  assert.equal(resolveFonts(choice, presets[0]).heading, "Rubik");
  assert.deepEqual(resolveFonts(parseFontChoice({ mode: "pack" }), theme), {});
});

test("sync never overwrites an edit either side hasn't seen", () => {
  const plan = (
    mine: Parameters<typeof planSync>[0][string] | null,
    theirs?: number,
  ) =>
    planSync(
      mine ? { a: mine } : {},
      theirs === undefined ? {} : { a: theirs },
    )[0]?.action;
  assert.equal(plan(null, 5), "pull");
  assert.equal(plan({ revision: null, dirty: true }), "push");
  assert.equal(plan({ revision: 5, dirty: true }, 5), "push");
  assert.equal(plan({ revision: 5, dirty: true }, 6), "conflict");
  assert.equal(plan({ revision: null, dirty: true }, 6), "conflict");
  assert.equal(plan({ revision: 5, dirty: false }, 6), "pull");
  assert.equal(plan({ revision: 5, dirty: false }, 5), undefined);
  assert.equal(plan({ revision: 5, dirty: false }), "drop");
  assert.equal(plan({ revision: 5, dirty: true }), "push");
  assert.equal(plan({ revision: null, dirty: false }), undefined);
  assert.equal(plan({ revision: 5, dirty: false, deleted: true }, 5), "delete");
  assert.equal(plan({ revision: 5, dirty: false, deleted: true }, 6), "pull");
  assert.equal(plan({ revision: 5, dirty: false, deleted: true }), "forget");
});

test("the catalog is safe to put in CSS, complete on disk, and licensed", () => {
  assert.ok(fontCatalog.length >= 165);
  assert.equal(
    new Set(fontCatalog.map((f) => f.name)).size,
    fontCatalog.length,
  );
  const css = readFileSync("app/typefaces.css", "utf8");
  for (const { name, files } of fontCatalog) {
    assert.match(name, /^[A-Za-z0-9][A-Za-z0-9 -]*$/);
    for (const [file, weight] of files) {
      assert.match(file, /^[a-z0-9-]+\.woff2$/);
      assert.match(weight, /^\d{1,4}( \d{1,4})?$/);
      assert.equal(
        readFileSync(`public/typefaces/${file}`).subarray(0, 4).toString(),
        "wOF2",
        file,
      );
      assert.ok(css.includes(`url("/typefaces/${file}")`), file);
      const slug = file.replace(/-latin-.*/, "");
      assert.ok(existsSync(`public/typefaces/licenses/${slug}.txt`), slug);
    }
  }
});

test("a theme from a newer ThemeSpace keeps everything but the unknown font", () => {
  const theme = parseTheme({
    ...structuredClone(presets[0]),
    fonts: { body: "Font From The Future", mono: "Fira Code" },
  });
  assert.deepEqual(theme.fonts, { mono: "Fira Code" });
});
