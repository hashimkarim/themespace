import { mix, resolve, type Appearance, type Resolved, type Theme } from "../../../web/lib/theme";

/*
 * Small pictures of a theme, drawn as the Rust panels draw them. Their design
 * comes from T3 Code's theme settings (MIT, https://github.com/pingdotgg/t3code).
 */

/** The look of a round swatch: the background with the accents glowing in. */
export function circle(theme: Theme, appearance: Appearance) {
  const c = resolve(theme, appearance),
    dark = appearance === "dark";
  const [toward, main, other, middle] = dark
    ? ["#09090b", "28% 78%", "82% 18%", "62%"]
    : ["#ffffff", "72% 22%", "18% 82%", "72%"];
  const faded = (color: string, amount: string) =>
    `color-mix(in srgb, ${color} ${amount}, transparent)`;
  return {
    backgroundColor: mix(c.background, toward, 0.2),
    backgroundImage: [
      `radial-gradient(circle at ${main}, ${c.accent} 0%, ${faded(c.accent, middle)} 28%, transparent 58%)`,
      `radial-gradient(circle at ${other}, ${faded(c.accent2, "45%")} 0%, transparent 55%)`,
    ].join(", "),
    boxShadow: `inset 0 0 0 1px ${dark ? "rgb(255 255 255 / 0.14)" : "rgb(0 0 0 / 0.1)"}`,
  };
}

/** One rectangle of a picture 100 wide and 60 tall. */
export type Block = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  color: string;
  kind?: "line" | "outlined";
};
/** A picture of an app wearing the theme, back to front. */
export function wireframe(c: Resolved): Block[] {
  type Area = [x: number, y: number, width: number, height: number];
  const block = (
    [x, y, width, height]: Area,
    color: string,
    radius: number,
    kind?: Block["kind"],
  ): Block => ({
    x: x * 100,
    y: y * 60,
    width: width * 100,
    height: height * 60,
    color,
    radius: radius / 2,
    kind,
  });
  const line = (area: Area) => block(area, "#7f7f7f", 2, "line");
  return [
    block([0, 0, 1, 1], c.background, 0),
    block([0, 0, 0.22, 1], c.surface, 0),
    block([0.03, 0.08, 0.16, 0.08], c.elevated, 3),
    block([0.03, 0.22, 0.16, 0.07], c.selection, 3),
    block([0.03, 0.32, 0.16, 0.07], c.hover, 3),
    block([0.03, 0.42, 0.16, 0.07], c.hover, 3),
    block([0.48, 0.11, 0.24, 0.09], c.selection, 4),
    block([0.27, 0.28, 0.34, 0.045], c.foreground, 2),
    block([0.27, 0.38, 0.26, 0.045], c.muted, 2),
    block([0.26, 0.77, 0.68, 0.15], c.surface, 4, "outlined"),
    line([0.29, 0.825, 0.22, 0.04]),
    block([0.86, 0.8, 0.055, 0.09], c.accent, 4),
    block([0.75, 0.08, 0.2, 0.46], c.surface, 4, "outlined"),
    ...[c.success, c.warning, c.error].flatMap((color, row) => {
      const top = 0.15 + row * 0.13;
      return [block([0.775, top, 0.022, 0.04], color, 2), line([0.815, top, 0.1, 0.04])];
    }),
  ];
}
