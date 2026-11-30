import assert from "node:assert/strict";
import { test } from "node:test";
import {
  auditColorBlind,
  auditContrast,
  colorBlindSafe,
  difference,
  fixContrast,
  fromLch,
  makeAccessible,
  readable,
  toLch,
} from "../lib/accessibility";
import { contrast, parseTheme, presets, resolve, rgb, type Appearance, type Theme } from "../lib/theme";

const modes: Appearance[] = ["dark", "light"];
const hueGap = (a: string, b: string) => {
  const d = Math.abs(toLch(a).h - toLch(b).h);
  return Math.min(d, 2 * Math.PI - d);
};

test("colors survive the trip through LCH, and impossible ones stay on hue", () => {
  for (const hex of ["#000000", "#ffffff", "#ff0000", "#0b2050", "#9fc62d", "#7f7f7f"])
    assert.ok(rgb(fromLch(toLch(hex))).every((v, i) => Math.abs(v - rgb(hex)[i]) <= 1), hex);
  const wild = fromLch({ l: 0.9, c: 0.4, h: toLch("#0000ff").h });
  assert.match(wild, /^#[0-9a-f]{6}$/);
  assert.ok(hueGap(wild, "#0000ff") < 0.1);
});

test("known contrast and known confusions are reported as they are", () => {
  const theme = structuredClone(presets[0]);
  theme.modes.light = { ...theme.modes.light!, background: "#ffffff", surface: "#ffffff", muted: "#767676", success: "#00a000", error: "#c04000", overrides: {} };
  const muted = auditContrast(theme, "light").find((c) => c.id === "muted")!;
  assert.ok(Math.abs(muted.ratio - 4.54) < 0.01 && muted.pass);
  assert.ok(!auditContrast(theme, "light", "AAA").find((c) => c.id === "muted")!.pass);
  // The classic pair: plainly different, except without red or green cones.
  assert.ok(difference("#8a7a00", "#b06000") > 0.05);
  const red = difference("#c04000", "#5a7a00"), deutan = difference("#c04000", "#5a7a00", "deuteranopia");
  assert.ok(red > 0.2 && deutan < red / 2, `${red} ${deutan}`);
});

test("a fix moves lightness, the least it can, and never hue", () => {
  for (const [color, bg, goal] of [["#6b7cff", "#101320", 7], ["#ffd54a", "#ffffff", 4.5], ["#888888", "#777777", 4.5]] as const) {
    const fixed = readable(color, [bg], goal);
    assert.ok(contrast(fixed, bg) >= goal, color);
    if (toLch(color).c > 0.02) assert.ok(hueGap(color, fixed) < 0.12, `${color} → ${fixed}`);
  }
  assert.equal(readable("#ffffff", ["#000000"], 7), "#ffffff", "what passes isn't touched");
});

const everyTheme = (run: (theme: Theme, mode: Appearance, name: string) => void) => {
  for (const theme of presets)
    for (const mode of modes) if (theme.modes[mode]) run(theme, mode, `${theme.id} ${mode}`);
};
test("every preset can be fixed to AA and AAA, and fixing twice changes nothing", () => {
  everyTheme((theme, mode, name) => {
    for (const level of ["AA", "AAA"] as const) {
      const fixed = fixContrast(theme, mode, level);
      const failing = auditContrast(fixed, mode, level).filter((c) => !c.pass);
      assert.deepEqual(failing.map((c) => `${c.id} ${c.ratio.toFixed(2)}`), [], `${name} ${level}`);
      assert.deepEqual(parseTheme(fixed).modes[mode], fixed.modes[mode], name);
      assert.deepEqual(fixContrast(fixed, mode, level), fixed, `${name} ${level} settles`);
      const other = mode === "dark" ? "light" : "dark";
      assert.equal(fixed.modes[other], theme.modes[other], "the other mode is untouched");
    }
  });
});

test("only colors that fail are changed", () => {
  everyTheme((theme, mode, name) => {
    const before = auditContrast(theme, mode).filter((c) => c.pass).map((c) => c.id);
    const was = resolve(theme, mode), now = resolve(fixContrast(theme, mode), mode);
    for (const role of ["background", "surface"]) assert.equal(now[role], was[role], `${name} ${role}`);
    for (const role of ["foreground", "muted", "accent", "success", "warning", "error"])
      if (before.includes(role)) assert.equal(now[role], was[role], `${name} ${role}`);
  });
});

test("every preset has a version anyone can tell apart, still readable", () => {
  let changed = 0;
  everyTheme((theme, mode, name) => {
    for (const level of ["AA", "AAA"] as const) {
      const both = makeAccessible(theme, mode, level);
      assert.deepEqual(auditColorBlind(both, mode), [], `${name} ${level}`);
      assert.ok(auditContrast(both, mode, level).every((c) => c.pass), `${name} ${level}`);
    }
    const start = fixContrast(theme, mode);
    const safe = colorBlindSafe(start, mode);
    const c = resolve(safe, mode);
    for (const role of ["success", "warning", "error"])
      assert.ok(contrast(c[role], c.background) >= 4.5, `${name} ${role}`);
    if (!auditColorBlind(start, mode).length) assert.deepEqual(safe.modes[mode], start.modes[mode], `${name} was fine`);
    else changed++;
  });
  assert.ok(changed > 5, "the check really finds something");
});
