import type { Appearance, Theme } from "../../../web/lib/theme";
import type { Settings } from "./settings";

/** Named as in saved settings, which every ThemeSpace library shares. */
export type ControlKey = "size" | "code_size" | "contrast" | "glass" | "radius" | "spacing";
/** What the sliders changed. Anything left alone follows the theme. */
export type Changes = Partial<Record<ControlKey, number>>;
export type Control = {
  key: ControlKey;
  label: string;
  hint: string;
  unit: string;
  min: number;
  max: number;
  step: number;
};

const control = (
  key: ControlKey,
  label: string,
  hint: string,
  unit: string,
  min: number,
  max: number,
  step: number,
): Control => ({ key, label, hint, unit, min, max, step });
/** The sliders, in the order to show them. */
export const controls: readonly Control[] = [
  control("size", "Text size", "Menus, buttons and labels", " px", 11, 22, 1),
  control("code_size", "Code size", "Code and other fixed-width text", " px", 10, 18, 1),
  control("contrast", "Contrast", "How strongly text and borders stand out", "%", 50, 200, 5),
  control("glass", "Menu opacity", "Lower lets what's behind a menu show through", "%", 40, 100, 5),
  control("radius", "Roundness", "Corners of buttons, menus and windows", " px", 0, 24, 1),
  control("spacing", "Spacing", "Room around and between things", " px", 2, 8, 1),
];

const styleKey = (key: ControlKey) => (key === "code_size" ? "codeSize" : key);

/** The theme for light or dark with the sliders' changes: what to show. */
export function worn(settings: Settings, appearance: Appearance): Theme {
  const theme = settings[appearance],
    style = { ...theme.style };
  for (const { key } of controls)
    style[styleKey(key)] = settings.changes[key] ?? style[styleKey(key)];
  return { ...theme, style };
}

/** The value in use: the person's, or else the theme's. */
export const valueOf = ({ key }: Control, settings: Settings, appearance: Appearance) =>
  settings.changes[key] ?? settings[appearance].style[styleKey(key)];

/** Moves a slider, or with `undefined` goes back to what the theme says. */
export function change(
  settings: Settings,
  { key, min, max, step }: Control,
  value: number | undefined,
): Settings {
  const changes = { ...settings.changes };
  if (value === undefined) delete changes[key];
  else changes[key] = Math.min(max, Math.max(min, Math.round(value / step) * step));
  return { ...settings, changes };
}
