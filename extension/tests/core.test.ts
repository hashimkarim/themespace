import assert from "node:assert/strict";
import { test } from "node:test";
import { presets, resolve, parseTheme } from "../../web/lib/theme";
import { semanticVariables } from "../../web/lib/exporters";
import { parseColor, formatColor } from "../src/core/color";
import {
  themeFromScan,
  knownTokens,
  tokenChannel,
  type ScanSample,
} from "../src/core/scan";
import { parseRules, readableCss } from "../src/core/overrides";
import { planRemap } from "../src/core/remap";
import { buildDualModeCss } from "../src/core/dual-mode";

const lightSite: ScanSample = {
  url: "https://news.example.com/article",
  title: "Example News",
  page: "#ffffff",
  tokens: {},
  backgrounds: {
    surface: [
      { hex: "#f6f8fa", weight: 400_000 },
      { hex: "#eef1f4", weight: 30_000 },
    ],
    button: [
      { hex: "#1f6feb", weight: 9_000 },
      { hex: "#f6f8fa", weight: 4_000 },
    ],
    input: [{ hex: "#fbfcfd", weight: 6_000 }],
  },
  texts: {
    body: [
      { hex: "#1f2328", weight: 50_000 },
      { hex: "#59636e", weight: 9_000 },
      { hex: "#b4232c", weight: 200 },
    ],
    link: [{ hex: "#0969da", weight: 4_000 }],
    button: [{ hex: "#ffffff", weight: 1_200 }],
  },
  borders: [
    { hex: "#d1d9e0", weight: 8_000 },
    { hex: "#e6eaef", weight: 2_000 },
  ],
  font: "Inter",
  radius: 6,
};

const everyColor = (s: ScanSample) => [
  s.page,
  ...Object.values(s.backgrounds)
    .flat()
    .map((x) => x.hex),
  ...Object.values(s.texts)
    .flat()
    .map((x) => x.hex),
  ...s.borders.map((x) => x.hex),
];

test("scanning a site and applying the result back changes nothing", () => {
  const scan = themeFromScan(lightSite);
  assert.equal(scan.appearance, "light");
  const c = resolve(scan.theme, "light");
  assert.equal(c.background, "#ffffff");
  assert.equal(c.surface, "#f6f8fa");
  assert.equal(c.foreground, "#1f2328");
  assert.equal(c.muted, "#59636e");
  assert.equal(c.accent, "#0969da", "Links become the text accent");
  assert.equal(c.accentFill, "#1f6feb", "Colorful buttons become the fill");
  assert.equal(c.accentForeground, "#ffffff");
  assert.equal(c.border, "#d1d9e0");
  assert.equal(c.input, "#fbfcfd");
  assert.deepEqual(
    parseTheme(JSON.parse(JSON.stringify(scan.theme))),
    scan.theme,
  );

  const remap = planRemap(scan, scan.theme);
  for (const hex of everyColor(lightSite))
    for (const channel of ["bg", "text", "border"] as const)
      assert.equal(remap.color(hex, channel), hex, `${hex} as ${channel}`);
  // Colors the scan never saw are untouched too.
  for (const hex of ["#123456", "#abcdef", "#000000", "#fefefe"])
    assert.equal(remap.color(hex, "bg"), hex);
});

test("a site built from a ThemeSpace export scans back to the same roles", () => {
  const source = presets[1];
  for (const mode of ["dark", "light"] as const) {
    if (!source.modes[mode]) continue;
    const vars = semanticVariables(source, mode);
    const tokens = Object.fromEntries(
      Object.entries(vars).filter(([k]) => knownTokens.includes(k)),
    );
    const scan = themeFromScan({
      ...lightSite,
      page: "#777777",
      tokens,
    });
    const want = resolve(source, mode),
      got = resolve(scan.theme, scan.appearance);
    assert.equal(scan.appearance, mode);
    for (const role of [
      "background",
      "foreground",
      "surface",
      "muted",
      "accentFill",
      "accentForeground",
      "border",
    ])
      assert.equal(got[role], want[role], `${mode} ${role}`);
    const remap = planRemap(scan, scan.theme);
    for (const [name, value] of Object.entries(tokens))
      assert.equal(remap.tokens[name], value, `${name} is unchanged`);
  }
});

test("applying another theme lands the site's roles on the theme's colors", () => {
  const scan = themeFromScan(lightSite);
  const theme = presets[0];
  const dark = planRemap(scan, theme, "dark");
  const c = resolve(theme, "dark");
  assert.equal(dark.appearance, "dark");
  assert.equal(dark.color("#ffffff", "bg"), c.background);
  assert.equal(dark.color("#1f2328", "text"), c.foreground);
  assert.equal(dark.color("#1f6feb", "bg"), c.accentFill);
  assert.equal(dark.color("#0969da", "text"), c.accent);
  // The appearance flips, so a card darker than the light page ends up lighter than the dark one.
  const card = dark.color("#eef1f4", "bg");
  assert.ok(
    parseInt(card.slice(1, 3), 16) >= parseInt(c.background.slice(1, 3), 16),
    `${card} vs ${c.background}`,
  );
});

test("computed CSS colors parse, including alpha", () => {
  assert.deepEqual(parseColor("rgb(31, 35, 40)"), { hex: "#1f2328", alpha: 1 });
  assert.deepEqual(parseColor("rgba(0, 0, 0, 0)"), {
    hex: "#000000",
    alpha: 0,
  });
  assert.deepEqual(parseColor("rgb(255 128 0 / 50%)"), {
    hex: "#ff8000",
    alpha: 0.5,
  });
  assert.deepEqual(parseColor("#abc"), { hex: "#aabbcc", alpha: 1 });
  assert.equal(parseColor("oklch(0.5 0.1 200)"), null);
  assert.equal(
    formatColor({ hex: "#ff8000", alpha: 0.5 }),
    "rgba(255, 128, 0, 0.5)",
  );
});

test("colors far from every anchor keep their hue when the appearance flips", () => {
  const scan = themeFromScan(lightSite);
  const remap = planRemap(scan, presets[0], "dark");
  const [r, g, b] = [1, 3, 5].map((i) =>
    parseInt(remap.color("#d1242f", "bg").slice(i, i + 2), 16),
  );
  assert.ok(
    r > g + 60 && r > b + 60,
    `an alert stays red, got rgb(${r}, ${g}, ${b})`,
  );
  // Same appearance: a color no anchor explains is left as the site drew it.
  const light = presets.find((p) => p.modes.light)!;
  assert.equal(
    planRemap(scan, light, "light").color("#d1242f", "bg"),
    "#d1242f",
  );
});

test("a dark band stays dark under a dark theme instead of inverting", () => {
  const scan = themeFromScan(lightSite);
  const header = planRemap(scan, presets[0], "dark").color("#000000", "bg");
  assert.ok(parseInt(header.slice(1, 3), 16) < 60, `got ${header}`);
});

test("flipping the appearance keeps a tint's direction", () => {
  const scan = themeFromScan(lightSite);
  // A pale blue chip near the light surface becomes a dark, still-blue chip.
  const chip = planRemap(scan, presets[0], "dark").color("#ddf4ff", "bg");
  const [r, , b] = [1, 3, 5].map((i) => parseInt(chip.slice(i, i + 2), 16));
  assert.ok(b > r, `got ${chip}`);
});

test("muted never picks higher-contrast heading text over body text", () => {
  const darkSite: ScanSample = {
    url: "https://dark.example.com/",
    title: "Dark Site",
    page: "#020f1b",
    tokens: {},
    backgrounds: {
      surface: [{ hex: "#010b14", weight: 400_000 }],
      button: [{ hex: "#9fc62d", weight: 10_000 }],
      input: [],
    },
    texts: {
      body: [
        { hex: "#f3f4f5", weight: 50_000 },
        { hex: "#ffffff", weight: 15_000 },
        { hex: "#c3c6ca", weight: 8_000 },
      ],
      link: [{ hex: "#9fc62d", weight: 2_000 }],
      button: [{ hex: "#020f1b", weight: 2_000 }],
    },
    borders: [{ hex: "#2b2f35", weight: 5_000 }],
  };
  const scan = themeFromScan(darkSite);
  const c = resolve(scan.theme, "dark");
  assert.equal(c.foreground, "#f3f4f5");
  assert.equal(c.muted, "#c3c6ca");
});

test("custom :root tokens classify channels, remap accurately, and keep identity", () => {
  assert.equal(tokenChannel("--base"), "bg");
  assert.equal(tokenChannel("--raised"), "bg");
  assert.equal(tokenChannel("--btn-primary-bg"), "bg");
  assert.equal(tokenChannel("--btn-primary-fg"), "text");
  assert.equal(tokenChannel("--on-accent"), "text");
  assert.equal(tokenChannel("--accent-text"), "text");
  assert.equal(tokenChannel("--muted"), "text");
  assert.equal(tokenChannel("--muted-bg"), "bg");
  assert.equal(tokenChannel("--line"), "border");
  assert.equal(tokenChannel("--control-border"), "border");
  // GitHub Primer, Wikipedia Codex, and Bootstrap naming patterns.
  assert.equal(tokenChannel("--fgColor-default"), "text");
  assert.equal(tokenChannel("--bgColor-muted"), "bg");
  assert.equal(tokenChannel("--borderColor-default"), "border");
  assert.equal(tokenChannel("--color-base"), "text");
  assert.equal(tokenChannel("--background-color-neutral-subtle"), "bg");
  assert.equal(tokenChannel("--border-color-base"), "border");
  assert.equal(tokenChannel("--bs-body-color"), "text");
  assert.equal(tokenChannel("--bs-body-bg"), "bg");

  const customSite: ScanSample = {
    url: "https://custom.example.com/",
    title: "Custom Tokens",
    page: "#020f1b",
    tokens: { "--accent": "#9fc62d", "--muted": "#c3c6ca" },
    customTokens: {
      "--base": { hex: "#020f1b", alpha: 1, format: "color" },
      "--raised": { hex: "#010b14", alpha: 1, format: "color" },
      "--ink": { hex: "#f3f4f5", alpha: 1, format: "color" },
      "--on-accent": { hex: "#020f1b", alpha: 1, format: "color" },
      "--line": { hex: "#2b2f35", alpha: 1, format: "color" },
      "--control-border": { hex: "#2b2f35", alpha: 0.7, format: "color" },
    },
    backgrounds: {
      surface: [{ hex: "#010b14", weight: 400_000 }],
      button: [{ hex: "#9fc62d", weight: 10_000 }],
      input: [],
    },
    texts: {
      body: [
        { hex: "#f3f4f5", weight: 50_000 },
        { hex: "#c3c6ca", weight: 8_000 },
      ],
      link: [{ hex: "#9fc62d", weight: 2_000 }],
      button: [{ hex: "#020f1b", weight: 2_000 }],
    },
    borders: [{ hex: "#2b2f35", weight: 5_000 }],
  };
  const scan = themeFromScan(customSite);
  // Own theme leaves all custom tokens untouched (exact identity).
  const own = planRemap(scan, scan.theme);
  assert.deepEqual(own.customTokens, {});

  // Another theme rewrites every custom token onto the new theme's roles.
  const target = presets.find((p) => p.modes.light)!;
  const light = planRemap(scan, target, "light");
  const want = resolve(target, "light");
  assert.equal(light.customTokens["--base"].hex, want.background);
  assert.equal(light.customTokens["--raised"].hex, want.surface);
  assert.equal(light.customTokens["--ink"].hex, want.foreground);
  assert.equal(light.customTokens["--accent"].hex, want.accentFill);
  assert.equal(light.customTokens["--on-accent"].hex, want.accentForeground);
  assert.equal(light.customTokens["--line"].hex, want.border);
  assert.ok(light.customTokens["--control-border"].value.includes("0.7"));
});

test("style tokens (radius, shadows, motion) remap when changed and keep identity on own scan", () => {
  const styledSite: ScanSample = {
    ...lightSite,
    radius: 2,
    styleTokens: {
      radius: {
        "--radius-control": 2,
        "--radius-card": 4,
        "--radius-sm": 2,
      },
      shadows: ["--shadow-float"],
    },
  };
  const scan = themeFromScan(styledSite);
  const own = planRemap(scan, scan.theme);
  assert.equal(own.style.radius, null);
  assert.deepEqual(own.style.radiusTokens, {});
  assert.equal(own.style.shadow, null);

  const rounded = structuredClone(scan.theme);
  rounded.style.radius = 16;
  rounded.style.shadow = 0;
  rounded.style.motion = 0;
  const next = planRemap(scan, rounded, "light");
  assert.equal(next.style.radius, 16);
  assert.equal(next.style.radiusTokens["--radius-control"], "16px");
  assert.equal(next.style.radiusTokens["--radius-card"], "22px");
  assert.equal(next.style.radiusTokens["--radius-sm"], "10px");
  assert.equal(next.style.shadowTokens["--shadow-float"], "none");
  assert.equal(next.style.motion, 0);
});

test("buildDualModeCss emits both dark and light rules for attribute and class mechanisms", () => {
  const scan = themeFromScan({
    ...lightSite,
    tokens: { "--background": "#ffffff", "--foreground": "#1f2328" },
  });
  const theme = presets.find((p) => p.modes.dark && p.modes.light)!;
  const dark = planRemap(scan, theme, "dark");
  const light = planRemap(scan, theme, "light");
  const darkBg = resolve(theme, "dark").background;
  const lightBg = resolve(theme, "light").background;

  const attrCss = buildDualModeCss(
    {
      kind: "attr",
      target: "html",
      attr: "data-theme",
      darkValue: "dark",
      lightValue: "light",
      unsetFollowsMedia: true,
      defaultAppearance: "dark",
    },
    dark,
    light,
    { canvas: "#ffffff", textAnchor: "#1f2328" },
  );
  assert.ok(attrCss.includes(`html:root[data-theme="dark"]{`));
  assert.ok(attrCss.includes(`html:root[data-theme="light"]{`));
  assert.ok(attrCss.includes(`--background:${darkBg}!important;`));
  assert.ok(attrCss.includes(`--background:${lightBg}!important;`));
  assert.ok(attrCss.includes(`@media (prefers-color-scheme:dark){`));
  assert.ok(attrCss.includes(`@media (prefers-color-scheme:light){`));

  const classCss = buildDualModeCss(
    {
      kind: "class",
      target: "html",
      darkClass: "dark",
      lightClass: null,
      unsetFollowsMedia: false,
      defaultAppearance: "light",
    },
    dark,
    light,
    { canvas: "#ffffff" },
  );
  assert.ok(classCss.includes(`html:root.dark{`));
  assert.ok(classCss.includes(`html:root:not(.dark){`));
  assert.ok(!classCss.includes(`prefers-color-scheme`));
});

test("dark site white button text never hijacks white headings onto dark accentForeground", () => {
  const darkWithWhiteButtons: ScanSample = {
    url: "https://docs.example.com/",
    title: "Dark Docs",
    page: "#0d1117",
    tokens: {},
    customTokens: {
      "--fgColor-default": { hex: "#f0f6fc", alpha: 1, format: "color" },
      "--bgColor-default": { hex: "#0d1117", alpha: 1, format: "color" },
    },
    backgrounds: {
      surface: [{ hex: "#161b22", weight: 200_000 }],
      button: [{ hex: "#238636", weight: 8_000 }],
      input: [],
    },
    texts: {
      body: [
        { hex: "#9198a1", weight: 50_000 },
        { hex: "#f0f6fc", weight: 20_000 },
        { hex: "#ffffff", weight: 15_000 },
      ],
      link: [{ hex: "#58a6ff", weight: 3_000 }],
      button: [{ hex: "#ffffff", weight: 2_000 }],
    },
    borders: [{ hex: "#30363d", weight: 5_000 }],
  };
  const scan = themeFromScan(darkWithWhiteButtons);
  const catppuccin = presets.find((p) => p.name === "Catppuccin")!;
  const dark = planRemap(scan, catppuccin, "dark");
  const light = planRemap(scan, catppuccin, "light");
  // Catppuccin Mocha has dark accentForeground (#11111b) and light foreground (#cdd6f4).
  // White headings and --fgColor-default must stay light in dark mode, and flip dark in light mode!
  const heading = dark.color("#ffffff", "text");
  const fgDark = dark.customTokens["--fgColor-default"]?.hex ?? "#f0f6fc";
  const fgLight = light.customTokens["--fgColor-default"]?.hex ?? "#f0f6fc";
  assert.ok(parseInt(heading.slice(1, 3), 16) > 150, `heading stayed light: ${heading}`);
  assert.ok(parseInt(fgDark.slice(1, 3), 16) > 150, `--fgColor-default stayed light in dark mode: ${fgDark}`);
  assert.ok(parseInt(fgLight.slice(1, 3), 16) < 120, `--fgColor-default flipped dark in light mode: ${fgLight}`);
});

test("a scan stores the site's own font, and none when it isn't known", () => {
  assert.deepEqual(themeFromScan(lightSite).theme.fonts, { body: "Inter" });
  assert.deepEqual(themeFromScan({ ...lightSite, font: "Verdana" }).theme.fonts, {});
});

test("hover colors follow the theme: accent-colored text and state shades", () => {
  const token = (hex: string) => ({ hex, alpha: 1, format: "color" as const });
  const site = (accentText: string): ScanSample => ({
    ...lightSite,
    page: "#020f1b",
    backgrounds: {
      surface: [{ hex: "#010b14", weight: 400_000 }],
      button: [{ hex: "#9fc62d", weight: 9_000 }],
      input: [],
    },
    texts: {
      body: [{ hex: "#f3f4f5", weight: 50_000 }],
      link: [{ hex: "#9fc62d", weight: 900 }],
      button: [{ hex: "#020f1b", weight: 900 }],
    },
    borders: [{ hex: "#2b2f35", weight: 900 }],
    customTokens: {
      "--accent": token("#9fc62d"),
      "--accent-text": token(accentText),
      "--on-accent": token("#020f1b"),
      "--accent-hover": token("#b1d94e"),
      "--btn-bg": token("#061532"),
      "--btn-hover": token("#1c3570"),
    },
  });
  const theme = presets.find((p) => p.id === "synthwave-84")!;
  const c = resolve(theme, "dark");
  const lime = themeFromScan(site("#9fc62d"));
  const map = planRemap(lime, theme, "dark").customTokens;
  assert.equal(map["--accent-text"].hex, c.accent, "accent-colored text becomes the accent");
  assert.equal(map["--on-accent"].hex, c.accentForeground);
  // The same name holding the label color still means text on the accent.
  const label = planRemap(themeFromScan(site("#020f1b")), theme, "dark");
  assert.equal(label.customTokens["--accent-text"].hex, c.accentForeground);
  // State shades move with their resting color.
  const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const btn = rgbOf(map["--btn-bg"].hex), hover = rgbOf(map["--btn-hover"].hex);
  const from = rgbOf("#061532"), to = rgbOf("#1c3570");
  hover.forEach((v, i) => assert.ok(Math.abs(v - btn[i] - (to[i] - from[i])) <= 1));
  assert.deepEqual(planRemap(lime, lime.theme).customTokens, {}, "own scan changes nothing");
});

test("override rules can only style, and generate plain CSS", () => {
  const rule = { selector: ".card", state: "" as const, theme: null, values: { background: "@accent", radius: "8" } };
  const hover = { selector: "a, .b:is(i, b)", state: "hover" as const, theme: "x", values: { color: "#ff0000" } };
  assert.deepEqual(parseRules(JSON.parse(JSON.stringify([rule, hover]))), [rule, hover]);
  for (const bad of [
    { ...rule, selector: "a{}b" },
    { ...rule, selector: "a;b" },
    { ...rule, selector: "@import 'x'" },
    { ...rule, selector: "" },
    { ...rule, values: { color: "red;}*{color:blue" } },
    { ...rule, values: { color: "url(//x)" } },
    { ...rule, values: { background: "@constructor" } },
    { ...rule, values: { font: "Evil\"; } * { color: red" } },
    { ...rule, values: { radius: "8px;x" } },
    null,
  ])
    assert.deepEqual(parseRules([bad]), [], JSON.stringify(bad));
  assert.equal(parseRules([{ ...rule, state: "constructor" }])[0].state, "");
  const css = readableCss([rule, hover], presets[0], "dark");
  assert.ok(css.includes(`.card {\n  background-color: ${resolve(presets[0], "dark").accent} !important;`));
  assert.ok(css.includes("a:hover, .b:is(i, b):hover {"), css);
});
