# 08 The theme panel package

**Unlocks:** apps get a drop-in appearance panel, like T3 Code's settings,
that imports and exports ThemeSpace themes. The skill (slice 05) recommends
it whenever an app needs a theme switcher.

The React panel comes first (asked for on 2026-12-19): its spec is
[`specs/theme-panel/`](../../theme-panel/README.md). The web component and the
shadcn registry entry follow on the same core. What was agreed on 2026-12-18:

- **Three layers:** `@themespace/core` (no UI: the theme format, CSS variables,
  saving the choice, system/light/dark, import and export), a `<theme-panel>`
  web component built on it that works in any web framework, and a shadcn
  registry entry for React and Tailwind apps.
- **Sections:** colour scheme, theme grid with light and dark pairs (duplicate,
  edit, export, delete), import from ThemeSpace and open in ThemeSpace,
  contrast, glass, radius and spacing sliders, interface and code fonts with
  sizes. Each section can be turned off.
- **Accounts are a setting:** `accounts="off"` (default: links and files
  only) or on (sign in with ThemeSpace through OAuth with PKCE, using
  `@better-auth/oauth-provider@1.7.15`, which matches the installed Better
  Auth; its latest needs 1.7.30, outside AuthYard's connector range).
- **Variable mapping** presets for shadcn, Tailwind, Radix and plain `--ts-*`.
- **Web only here.** Native Rust apps get their own panels (slice 09).
- **Home:** the owner considered a GitHub org. `themespace` is taken there
  (since 2014); `themespace-app` was free. The npm names `themespace`,
  `@themespace/core` and `@themespace/panel` were unused. Recommended: one
  repo, moved into the org.
