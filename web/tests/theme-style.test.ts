import assert from "node:assert/strict";
import { test } from "node:test";
import { contrast, parseTheme, presets, resolve, type Theme } from "../lib/theme";
import { cssOutput, generateTarget } from "../lib/exporters";

const saved = (style: Record<string, unknown>) => {
  const theme = structuredClone(presets[1]) as unknown as Record<string, unknown>;
  return parseTheme({ ...theme, style });
};
const older = { size: 20, radius: 8, spacing: 4, shadow: 0.2, motion: 150 };
const withStyle = (theme: Theme, style: Partial<Theme["style"]>) =>
  parseTheme({ ...theme, style: { ...theme.style, ...style } });

test("a theme saved before the newer style fields exports exactly as it did", () => {
  const theme = saved(older);
  assert.equal(theme.style.contrast, 100);
  assert.equal(theme.style.glass, 100);
  // Base size 20 is past the code range, so code keeps the largest code size.
  assert.equal(theme.style.codeSize, 18);
  const explicit = withStyle(theme, { contrast: 100, glass: 100, codeSize: 18 });
  for (const target of ["css", "tailwind", "shadcn", "vscode", "ghostty", "tokens"])
    assert.deepEqual(generateTarget(explicit, target), generateTarget(theme, target));
});

test("contrast moves text and borders away from or toward the background", () => {
  const theme = saved(older);
  for (const mode of ["dark", "light"] as const) {
    const base = resolve(theme, mode),
      more = resolve(withStyle(theme, { contrast: 160 }), mode),
      less = resolve(withStyle(theme, { contrast: 60 }), mode);
    for (const role of ["foreground", "muted"]) {
      assert.ok(contrast(more[role], base.background) > contrast(base[role], base.background), `${mode} ${role} more`);
      assert.ok(contrast(less[role], base.background) < contrast(base[role], base.background), `${mode} ${role} less`);
    }
    assert.ok(contrast(more.border, base.background) > contrast(base.border, base.background), `${mode} border more`);
    assert.ok(contrast(less.border, base.background) < contrast(base.border, base.background), `${mode} border less`);
    assert.equal(more.background, base.background);
    assert.equal(more.accent, base.accent);
  }
});

test("contrast also adjusts a colour the theme overrides", () => {
  const theme = structuredClone(saved(older));
  theme.modes.dark!.overrides.syntaxComment = "#777777";
  const more = resolve(withStyle(theme, { contrast: 200 }), "dark");
  assert.notEqual(more.syntaxComment, "#777777");
});

test("style values outside their ranges are refused", () => {
  for (const style of [
    { ...older, contrast: 201 },
    { ...older, contrast: 40 },
    { ...older, glass: 39 },
    { ...older, glass: 101 },
    { ...older, codeSize: 9 },
    { ...older, codeSize: 19 },
    { ...older, glass: "80" },
  ])
    assert.throws(() => saved(style));
});

test("glass and code size are exported only away from their defaults", () => {
  const theme = saved(older);
  assert.doesNotMatch(cssOutput(theme), /--ts-glass|--ts-code-size/);
  const set = withStyle(theme, { glass: 80, codeSize: 13 });
  const css = cssOutput(set);
  assert.match(css, /--ts-glass: 80%;/);
  assert.match(css, /--ts-code-size: 13px;/);
  const tokens = generateTarget(set, "tokens")
    .map((f) => f.content)
    .join("\n");
  assert.match(tokens, /"codeFontSize"/);
  assert.match(tokens, /"glassOpacity"/);
});

test("editing starts from colours before contrast, so it isn't applied twice", async () => {
  const { resolveSource } = await import("../lib/theme");
  const { fixContrast } = await import("../lib/accessibility");
  const normal = saved(older);
  assert.deepEqual(
    resolveSource(withStyle(normal, { contrast: 60 }), "dark"),
    resolve(normal, "dark"),
  );
  const plain = fixContrast(normal, "dark");
  // Faded contrast is undone first, then the fix matches a normal theme's.
  const faded = fixContrast(withStyle(normal, { contrast: 60 }), "dark");
  assert.equal(faded.style.contrast, 100);
  assert.deepEqual(faded.modes, plain.modes);
  // More contrast stays, and none of it is saved into the colours.
  const boosted = fixContrast(withStyle(normal, { contrast: 150 }), "dark");
  assert.equal(boosted.style.contrast, 150);
  assert.deepEqual(boosted.modes, plain.modes);
});
