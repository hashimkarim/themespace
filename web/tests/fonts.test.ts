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
import { fontCatalog, isFamily, languages, scriptFile } from "../lib/theme";
import { describeFontFile, isFontFile } from "../lib/own-fonts";
import { sameFonts, samples, shuffleFonts } from "../lib/font-samples";
import { codeLanguages, tokenize } from "../lib/code-samples";
import { cssVariables } from "../lib/exporters";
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
    resolveFonts(parseFontChoice({ mode: "single", single: "x}" }), theme),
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
  for (const { name, files, scripts } of fontCatalog) {
    for (const [script, range] of scripts) {
      assert.match(range, /^U\+[0-9A-F]/);
      for (const [file] of files) {
        const twin = scriptFile(file, script);
        assert.ok(existsSync(`public/typefaces/${twin}`), twin);
        assert.ok(css.includes(`url("/typefaces/${twin}")`), twin);
      }
    }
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

test("a font of one's own keeps its name, and no name can break out of it", () => {
  const theme = parseTheme({
    ...structuredClone(presets[0]),
    fonts: { body: "Font From The Future", mono: "Fira Code" },
  });
  assert.deepEqual(theme.fonts, {
    body: "Font From The Future",
    mono: "Fira Code",
  });
  assert.equal(
    cssVariables(theme, "dark")["--ts-font-sans"],
    '"Font From The Future", system-ui, sans-serif',
  );
  for (const name of ["游ゴシック", "M+ 1p", "Segoe UI Variable", "PT_Sans.v2"])
    assert.ok(isFamily(name), name);
  for (const name of ['a"b', "a'b", "a;b", "a\\b", "a}b", "a/*b", "a<b", "a&b", "a\nb", "a,b", " a", "a ", "", "a:b", "$a", "a`b", "x".repeat(61)]) {
    assert.ok(!isFamily(name), JSON.stringify(name));
    assert.throws(() =>
      parseTheme({ ...structuredClone(presets[0]), fonts: { body: name } }),
    );
  }
});

test("font files say what they are, whatever they're called", () => {
  for (const [file, family, weight, style] of [
    ["FooSans-Regular.ttf", "FooSans", "400", "normal"],
    ["Foo_Sans-SemiBoldItalic.woff2", "Foo Sans", "600", "italic"],
    ["Foo Sans ExtraLight.otf", "Foo Sans", "200", "normal"],
    ["FooSans-VariableFont_wght.ttf", "FooSans", "100 900", "normal"],
    ["FooSans[wght].ttf", "FooSans", "100 900", "normal"],
    ["FooBold.ttf", "Foo", "700", "normal"],
    ["Bold.ttf", "My font", "700", "normal"],
    ["x'};evil{.woff", "x evil", "400", "normal"],
  ]) {
    const face = describeFontFile(file);
    assert.deepEqual([face.family, face.weight, face.style], [family, weight, style], file);
    assert.ok(isFamily(face.family), file);
  }
  const bytes = (...b: number[]) => new Uint8Array(b).buffer;
  assert.ok(isFontFile(bytes(0, 1, 0, 0)));
  assert.ok(isFontFile(new TextEncoder().encode("wOF2....").buffer as ArrayBuffer));
  assert.ok(!isFontFile(new TextEncoder().encode("<svg").buffer as ArrayBuffer));
});

test("every language has words in its own script, and shuffles only pair real fonts", () => {
  for (const [script] of languages) {
    assert.ok(samples[script], script);
    const font = fontCatalog.find((f) => f.scripts.some(([s]) => s === script))!;
    const range = font.scripts.find(([s]) => s === script)![1];
    const spans = range.split(",").map((r) => r.replace("U+", "").split("-").map((h) => parseInt(h, 16)));
    for (const text of [samples[script].heading, samples[script].body])
      assert.ok([...text].some((c) => spans.some(([a, b = a]) => c.codePointAt(0)! > 255 && c.codePointAt(0)! >= a && c.codePointAt(0)! <= b)), `${script}: ${text}`);
  }
  const pools = { text: ["A", "B"], heading: ["A", "B", "C"], mono: ["M"] };
  for (let i = 0; i <= 10; i++) {
    const f = shuffleFonts(pools, () => i / 10);
    assert.ok(pools.text.includes(f.body!) && f.heading !== f.body && f.heading && f.mono === "M");
  }
  assert.ok(sameFonts({ body: "A", mono: "M" }, { mono: "M", body: "A" }));
  assert.ok(!sameFonts({ body: "A" }, { body: "A", heading: "A" }));
});

test("code is colored without losing a character, in every language and half-typed", () => {
  for (const language of codeLanguages) {
    const tokens = tokenize(language, language.code);
    assert.equal(tokens.map((t) => t.text).join(""), language.code, language.id);
    const kinds = new Set(tokens.map((t) => t.kind));
    for (const kind of ["keyword", "string", "number"] as const)
      assert.ok(kinds.has(kind), `${language.id} has no ${kind}`);
    for (let i = 0; i < language.code.length; i += 7) {
      const part = language.code.slice(0, i);
      assert.equal(tokenize(language, part).map((t) => t.text).join(""), part);
    }
    const start = Date.now();
    for (const nasty of ["\\".repeat(20000), '"'.repeat(20000), "a".repeat(20000), "/*".repeat(10000), "(".repeat(20000), " ".repeat(20000), "-".repeat(20000)])
      tokenize(language, nasty);
    assert.ok(Date.now() - start < 3000, `${language.id} is quick on anything: ${Date.now() - start}ms`);
  }
  const kind = (id: string, text: string) =>
    tokenize(codeLanguages.find((l) => l.id === id)!, codeLanguages.find((l) => l.id === id)!.code).find((t) => t.text === text)?.kind;
  assert.equal(kind("typescript", "settle"), "function");
  assert.equal(kind("typescript", "Promise"), "type");
  assert.equal(kind("python", "self"), "keyword");
  assert.equal(kind("rust", "brightest"), "function");
  assert.equal(kind("json", '"name"'), "type");
  assert.equal(kind("shell", "themespace"), "function");
});
