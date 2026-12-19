import { extraRoles, presets, resolve, type Theme } from "../../web/lib/theme";
import { change, controls, worn } from "../src/core/controls";
import { editDraft, roles, setColor } from "../src/core/draft";
import { add, choose, defaultSettings } from "../src/core/settings";

export const fixtureFile = new URL(
  "../../rust/themespace/tests/fixtures/settings.json",
  import.meta.url,
);
export const nord = presets.find((t) => t.id === "nord")!;
export const mine = (id: string, more: Partial<Theme> = {}): Theme => ({
  ...structuredClone(nord),
  id,
  name: "Mine",
  ...more,
});
/** `nord` without its light version. */
export const darkOnly = (id: string) => mine(id, { modes: { dark: nord.modes.dark } });

/** Settings with something in every part, and what the Rust crate must make of them. */
export function fixture(): string {
  let settings = add(defaultSettings, mine("mine"), "KQMXHTZR", presets).settings;
  settings = choose(settings, presets.find((t) => t.id === "dracula")!, "light");
  settings = { ...settings, mode: "dark" };
  for (const control of controls)
    settings = change(settings, control, control.min + control.step);
  // Every colour a theme can set, so an edit shows which ones follow it.
  const full = (theme: Theme) => {
    const overrides = Object.fromEntries(
      Object.entries(resolve(theme, "dark")).filter(([name]) => extraRoles.includes(name)),
    );
    return { ...theme, modes: { dark: { ...theme.modes.dark!, overrides } } };
  };
  const theme = full(nord);
  return (
    JSON.stringify(
      {
        settings,
        colors: {
          light: resolve(worn(settings, "light"), "light"),
          dark: resolve(worn(settings, "dark"), "dark"),
        },
        controls: controls.map(({ key: _, ...control }) => control),
        edits: {
          theme,
          results: roles.map((role) => ({
            label: role.label,
            palette: setColor(editDraft(theme), role, "dark", "#123456").theme.modes.dark,
          })),
        },
      },
      null,
      1,
    ) + "\n"
  );
}
