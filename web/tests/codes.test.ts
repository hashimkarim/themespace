import assert from "node:assert/strict";
import test from "node:test";
import {
  canonical,
  codeFor,
  randomCode,
  readCode,
  showCode,
} from "../lib/codes";
import { catalogFrom, type Scheme } from "../lib/catalog-source";
import { shippedCode } from "../lib/shipped-code";
import { shipped, shippedCodes } from "../lib/shipped-codes";
import { contrast, parseTheme, presets } from "../lib/theme";

test("codes are read however someone types them", () => {
  assert.equal(readCode("SHJLK"), "SHJLK");
  assert.equal(readCode(" shj-lk "), "SHJLK");
  assert.equal(readCode("kqmx-htzr"), "KQMXHTZR", "the dash isn't counted");
  for (const text of ["", "SHJL", "SHJLKBCDF", "SHAJL", "SHJ1K", "SHJ.K"])
    assert.equal(readCode(text), null, text);
});

test("people's codes have 8 letters and a dash, shipped ones 5", async () => {
  const code = randomCode();
  assert.match(showCode(code), /^[B-DF-HJ-NP-TV-Z]{4}-[B-DF-HJ-NP-TV-Z]{4}$/);
  assert.equal(readCode(showCode(code)), code);
  const shippedCode = await codeFor(canonical(presets[0]));
  assert.equal(shippedCode.length, 5);
  assert.equal(showCode(shippedCode), shippedCode);
});

test("the same theme has the same code, and an edited one another", async () => {
  const nord = presets.find((p) => p.id === "nord")!;
  const code = await codeFor(canonical(nord));
  assert.equal(readCode(code), code);
  // Order and unknown fields don't matter, as both are dropped when read.
  const shuffled = Object.fromEntries(
    Object.entries({ ...nord, extra: 1 }).reverse(),
  ) as unknown as typeof nord;
  assert.equal(await codeFor(canonical(shuffled)), code);
  const edited = structuredClone(nord);
  edited.modes.dark!.accent = "#ff0000";
  assert.notEqual(await codeFor(canonical(edited)), code);
  assert.notEqual(await codeFor(canonical(nord), 1), code, "another attempt");
});

test("every shipped theme has its own code and ID", async () => {
  const codes = await shippedCodes();
  assert.equal(codes.size, shipped.length);
  assert.equal(new Set(shipped.map((t) => t.id)).size, shipped.length);
  // The site works out a shipped theme's code from that theme alone.
  for (const theme of shipped)
    assert.equal(codes.get(await shippedCode(theme)), theme);
});

test("catalogue themes are valid, credited and readable", () => {
  for (const theme of shipped.slice(presets.length)) {
    assert.deepEqual(parseTheme(theme), theme);
    assert.doesNotMatch(theme.author, /@\S+\.|https?:/, theme.id);
    for (const palette of Object.values(theme.modes))
      for (const role of ["foreground", "muted"] as const)
        assert.ok(
          contrast(palette[role], palette.background) >= 4.5,
          `${theme.id} ${role}`,
        );
    for (const palette of Object.values(theme.modes)) {
      const on = (role: "foreground" | "muted") =>
        contrast(palette[role], palette.surface);
      assert.ok(on("foreground") >= 4.5 && on("muted") >= 3, theme.id);
    }
  }
});

test("a scheme's light and dark versions become one theme", () => {
  const scheme = (slug: string, variant: "dark" | "light"): Scheme => ({
    slug,
    name: slug === "fog-dark" ? "Fog Dark" : "Fog Light",
    author: "Ada (ada@example.com)",
    variant,
    palette: Object.fromEntries(
      [..."0123456789ABCDEF"].map((key, i) => {
        const step = Math.min(i * 32, 255),
          level = variant === "dark" ? step : 255 - step;
        return [
          `base0${key}`,
          "#" + level.toString(16).padStart(2, "0").repeat(3),
        ];
      }),
    ),
  });
  const { themes } = catalogFrom([
    scheme("fog-dark", "dark"),
    scheme("fog-light", "light"),
  ]);
  assert.equal(themes.length, 1);
  assert.equal(themes[0].name, "Fog");
  assert.equal(themes[0].author, "Ada");
  assert.deepEqual(Object.keys(themes[0].modes), ["dark", "light"]);
});
