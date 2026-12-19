import {
  hexPattern,
  parseTheme,
  type Appearance,
  type BaseRole,
  type Theme,
} from "../../../web/lib/theme";
import { choose, freeId, keep, type Settings } from "./settings";

/** One of the colours a theme chooses, for an editor to list. */
export type Role = {
  key: BaseRole;
  label: string;
  /** Colours worked out from this one unless a theme sets them itself. */
  follows: readonly string[];
};
const role = (key: BaseRole, label: string, follows: string): Role => ({
  key,
  label,
  follows: follows.split(" "),
});
/** The colours a theme chooses, in the order to show them. */
export const roles: readonly Role[] = [
  role("background", "Background", "elevated border hover selection ansi0"),
  role("surface", "Panels", "input"),
  role("foreground", "Text", "selectionForeground ansi7"),
  role("muted", "Quiet text", "syntaxComment ansi8"),
  role(
    "accent",
    "Accent",
    "accentFill accentForeground focus selection syntaxKeyword syntaxFunction chart1 ansi4 ansi12",
  ),
  role("success", "Success", "accent2 accent2Foreground chart2 ansi2 ansi10"),
  role("warning", "Warning", "accent3 accent3Foreground syntaxString chart3 ansi3 ansi11"),
  role("error", "Error", "chart4 ansi1 ansi9"),
];

/** A theme being made or edited. Nothing changes until it's saved. */
export type Draft = { name: string; theme: Theme; isEdit: boolean };

/** A theme of the person's own, crediting the one it came from. */
const own = (theme: Theme, name: string): Draft => ({
  name,
  theme: {
    ...structuredClone(theme),
    parent: { id: theme.id, name: theme.name, author: theme.author },
    author: "You",
    license: "Unspecified",
    description: "",
  },
  isEdit: false,
});
/** A new theme that starts with the colours in use. */
export function createDraft(settings: Settings): Draft {
  const { light, dark } = settings;
  return own({ ...dark, modes: { ...dark.modes, light: light.modes.light } }, "My theme");
}
/** A copy of a theme, to change. */
export const copyDraft = (theme: Theme): Draft =>
  own(theme, `${theme.name.slice(0, 75)} copy`);
/** One of the person's own themes, to change. */
export const editDraft = (theme: Theme): Draft => ({ name: theme.name, theme, isEdit: true });

/** Changes a colour, and lets the ones that go with it follow. */
export function setColor(
  draft: Draft,
  { key, follows }: Role,
  appearance: Appearance,
  color: string,
): Draft {
  const palette = draft.theme.modes[appearance];
  if (!palette || !hexPattern.test(color) || palette[key] === color.toLowerCase())
    return draft;
  const overrides = Object.fromEntries(
    Object.entries(palette.overrides).filter(([name]) => !follows.includes(name)),
  );
  const modes = {
    ...draft.theme.modes,
    [appearance]: { ...palette, [key]: color.toLowerCase(), overrides },
  };
  return { ...draft, theme: { ...draft.theme, modes } };
}

/**
 * Keeps a draft. A new theme is used at once; an edited one changes wherever
 * it's in use, and loses its code, which stands for how it was.
 */
export function saveDraft(
  settings: Settings,
  draft: Draft,
): { settings: Settings; theme: Theme } {
  if (!draft.name.trim()) throw new Error("Give the theme a name.");
  // The same rules as any theme file, so it can always be shared.
  const theme = parseTheme({
    ...draft.theme,
    name: draft.name,
    id: draft.isEdit ? draft.theme.id : freeId(settings, draft.name),
  });
  if (!draft.isEdit) return { settings: choose(keep(settings, { theme }), theme), theme };
  const old = settings.added.find((a) => a.theme.id === theme.id);
  const unchanged = JSON.stringify(old?.theme) === JSON.stringify(theme);
  return { settings: unchanged ? settings : keep(settings, { theme }), theme };
}
